#!/usr/bin/env python3
"""ConstructForge command line.

    python3 cli.py protocols
    python3 cli.py funnel --chassis arabidopsis_thaliana --method agrobacterium_floral_dip
    python3 cli.py build specs/rubybarley_tdna1.json --outdir out
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from constructforge import assemble, enzymes, funnel, parts, report, stages


def cmd_protocols(args) -> int:
    rows = stages.summary()
    print(f"{'protocol':52s} {'sourced':>7} {'gaps':>5}  usable")
    for r in rows:
        print(f"{r['id']:52s} {r['stages_sourced']:>7} {r['gaps']:>5}  "
              f"{'yes' if r['usable'] else 'NO'}")
    print(f"\n{sum(1 for r in rows if r['usable'])} of {len(rows)} protocols are "
          f"fully sourced and usable. The rest name what is missing.")
    return 0


def cmd_funnel(args) -> int:
    try:
        result = funnel.compute(args.chassis, args.method, args.target)
    except KeyError as exc:
        print(str(exc).strip('"').replace("\\n", "\n"), file=sys.stderr)
        return 2
    if isinstance(result, funnel.Refusal):
        print(result.render())
        return 3          # distinct exit code: refusal is not success
    print(f"{result.protocol_id} — target {result.target_events} events\n")
    for s in result.scenarios:
        d = f"  {s.dishes} dishes" if s.dishes else ""
        print(f"  {s.name:8s} {s.per_input*100:5.2f}%/input  "
              f"{s.inputs_required:>5,} inputs{d}")
    print(f"\n  {result.invariant_note}\n\n  Sources:")
    for s in result.sources():
        print(f"    {s.label()}  (verified {s.verified})")
    return 0


def cmd_build(args) -> int:
    spec = assemble.load_spec(args.spec)
    outdir = Path(args.outdir); outdir.mkdir(parents=True, exist_ok=True)

    cache = {}
    if args.cache:
        for gb in Path(args.cache).glob("*.gb"):
            text = gb.read_text()
            import re
            m = re.search(r"^VERSION\s+(\S+)", text, re.M)
            if m:
                cache[m.group(1)] = text
        print(f"cache: {len(cache)} record(s) from {args.cache}")

    def progress(name, acc, i, n):
        print(f"  [{i+1}/{n}] {name} ({acc})", flush=True)

    print(f"fetching {len(spec.get('parts', {}))} part(s)...")
    try:
        fetched = parts.fetch_all(spec.get("parts", {}), progress) if not cache \
            else {n: parts.fetch(n, s, cache) for n, s in spec.get("parts", {}).items()}
    except parts.FetchError as exc:
        print(f"FATAL: {exc}", file=sys.stderr)
        return 2

    a = assemble.build(spec, fetched)
    (outdir / f"{a.name}.gb").write_text(assemble.to_genbank(a))
    (outdir / f"{a.name}.fasta").write_text(assemble.to_fasta(a))

    f_result = None
    proto = spec.get("protocol")
    if proto:
        f_result = funnel.compute(proto["chassis"], proto["method"],
                                  proto.get("target_events", 15))

    rep = report.build(a, fetched, f_result)
    (outdir / f"{a.name}.report.json").write_text(json.dumps(rep, indent=2) + "\n")
    print()
    print(report.render(rep))
    print(f"\nwrote {outdir}/{a.name}.{{gb,fasta,report.json}}")
    return 0 if a.order_ready else 1      # non-zero when not order-ready


def cmd_sites(args) -> int:
    """Scan a GenBank/FASTA file for restriction sites."""
    text = Path(args.path).read_text()
    if ">" in text.splitlines()[0]:
        seq = "".join(l.strip() for l in text.splitlines()[1:]).upper()
    else:
        seq = parts.sequence_from_genbank(text)

    chosen = enzymes.resolve(args.enzymes) if args.enzymes else None
    found = enzymes.find(seq, chosen)
    grouped = enzymes.by_enzyme(found)

    print(f"{Path(args.path).name}: {len(seq):,} bp\n")
    pool = chosen if chosen is not None else list(enzymes.ALL.values())
    for e in sorted(pool, key=lambda x: x.name):
        hits = grouped.get(e.name, [])
        if not hits and not args.all:
            continue
        if not hits:
            print(f"  {e.name:7s} absent")
            continue
        where = ", ".join(
            f"{s.position}{s.strand}{'' if s.certain else '?'}" for s in hits)
        print(f"  {e.name:7s} {len(hits)}x  {where}")
    if any(not s.certain for s in found):
        print("\n  ? = possible only; an IUPAC base decides it. Resolve the "
              "ambiguity before relying on either answer.")
    if not found:
        print("  no sites for the selected enzymes")
    return 0


REPORT_DIR = Path(__file__).parent / "ConstructForge-Interactive-Report"


def cmd_webdata(args) -> int:
    """Generate the report's data files from the Python modules.

    The enzyme table in particular is generated rather than written twice.
    A second hand-maintained copy in JavaScript is how the browser and the
    command line come to disagree about whether a construct carries a site.
    """
    data = REPORT_DIR / "data"
    data.mkdir(parents=True, exist_ok=True)
    stamp = f"// GENERATED by `python3 cli.py webdata`. Do not edit by hand.\n"

    enz = [{"name": e.name, "site": e.site, "cut_top": e.cut_top,
            "type_iis": e.type_iis, "note": e.note}
           for e in sorted(enzymes.ALL.values(), key=lambda x: (not x.type_iis,
                                                               x.name))]
    (data / "enzymes.js").write_text(
        stamp + "// Source: constructforge/enzymes.py, itself from REBASE 611.\n"
        + "window.CF_ENZYMES = " + json.dumps(enz, indent=1) + ";\n")

    payload = {"protocols": stages.summary(), "constructs": []}
    records = []
    for spec_path in sorted((Path(__file__).parent / "specs").glob("*.json")):
        spec = assemble.load_spec(spec_path)
        cache_dir = Path(args.cache) if args.cache else None
        cache = {}
        if cache_dir:
            import re as _re
            for gb in cache_dir.glob("*.gb"):
                txt = gb.read_text()
                m = _re.search(r"^VERSION\s+(\S+)", txt, _re.M)
                if m:
                    cache[m.group(1)] = txt
        try:
            fetched = {n: parts.fetch(n, s, cache or None)
                       for n, s in spec.get("parts", {}).items()}
        except parts.FetchError as exc:
            print(f"SKIP {spec_path.name}: {exc}", file=sys.stderr)
            continue
        a = assemble.build(spec, fetched)
        proto = spec.get("protocol")
        f_res = funnel.compute(proto["chassis"], proto["method"],
                               proto.get("target_events", 15)) if proto else None
        rep = report.build(a, fetched, f_res)
        rep["construct"]["sequence"] = a.sequence
        rep["construct"]["features"] = [
            {"start": s, "end": e, "kind": k, "quals": dict(q)}
            for s, e, k, q in a.features]
        payload["constructs"].append(rep)
        for n, part in sorted(fetched.items()):
            records.append({
                "id": n, "kind": "part",
                "label": f"{n} ({part.accession})",
                "accession": part.accession, "organism": part.organism,
                "role": part.role, "note": part.note,
                "ambiguous": part.ambiguous,
                "synthesis_ready": part.synthesis_ready,
                "genbank": part.genbank,
            })
        records.append({
            "id": a.name, "kind": "construct",
            "label": f"{a.name} ({len(a.sequence):,} bp)",
            "description": a.description,
            "order_ready": a.order_ready,
            "verified_elements": a.verified_elements,
            "unresolved_gaps": a.gaps,
            "genbank": assemble.to_genbank(a),
        })
        print(f"  {a.name}: {len(a.sequence):,} bp, "
              f"{'order-ready' if a.order_ready else 'blocked'}")

    (data / "constructs.js").write_text(
        stamp + "window.CF_DATA = " + json.dumps(payload, indent=1) + ";\n")
    # De-duplicate parts shared between specs, keeping first occurrence.
    seen, uniq = set(), []
    for r in records:
        if r["id"] in seen:
            continue
        seen.add(r["id"]); uniq.append(r)
    (data / "sequences.js").write_text(
        stamp + "window.CF_SEQUENCES = " + json.dumps(uniq, indent=1) + ";\n")
    print(f"wrote {data}/ — enzymes.js ({len(enz)}), "
          f"constructs.js ({len(payload['constructs'])}), "
          f"sequences.js ({len(uniq)} records)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(prog="constructforge", description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("protocols", help="list the stage library").set_defaults(fn=cmd_protocols)

    f = sub.add_parser("funnel", help="compute a screening funnel")
    f.add_argument("--chassis", required=True)
    f.add_argument("--method", required=True)
    f.add_argument("--target", type=int, default=15)
    f.set_defaults(fn=cmd_funnel)

    b = sub.add_parser("build", help="assemble a construct from a spec")
    b.add_argument("spec")
    b.add_argument("--outdir", default="out")
    b.add_argument("--cache", help="directory of .gb files to use instead of fetching")
    b.set_defaults(fn=cmd_build)

    s = sub.add_parser("sites", help="scan a sequence for restriction sites")
    s.add_argument("path", help="a GenBank or FASTA file")
    s.add_argument("--enzymes", nargs="*", default=None,
                   help="enzyme names, or the token 'type_iis'; default: all")
    s.add_argument("--all", action="store_true",
                   help="also list enzymes with no site")
    s.set_defaults(fn=cmd_sites)

    w = sub.add_parser("webdata", help="generate the report's data files")
    w.add_argument("--cache", help="directory of .gb files to use instead of fetching")
    w.set_defaults(fn=cmd_webdata)

    args = ap.parse_args()
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
