"""Order-readiness report: what still blocks synthesis, and why."""

from __future__ import annotations

import json
import time


def build(assembly, parts: dict, funnel_result=None) -> dict:
    from .funnel import Refusal
    rep = {
        "generated_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "tool": "constructforge",
        "construct": {
            "name": assembly.name,
            "description": assembly.description,
            "length_bp": len(assembly.sequence),
            "sha256": assembly.sha256,
            "verified_elements": assembly.verified_elements,
            "gaps": assembly.gaps,
            "order_ready": assembly.order_ready,
            "blockers": assembly.blockers(),
            "domesticate": assembly.domesticate,
            "forbidden_sites": [
                {"part": n, "enzyme": s.enzyme, "position": s.position,
                 "strand": s.strand, "codon": ((s.position - 1) // 3) + 1,
                 "certain": s.certain}
                for n, s in assembly.forbidden_sites],
        },
        "parts": {n: p.to_dict() for n, p in parts.items()},
    }
    if funnel_result is None:
        rep["funnel"] = None
    elif isinstance(funnel_result, Refusal):
        rep["funnel"] = {
            "status": "refused", "protocol": funnel_result.protocol_id,
            "missing_stages": [{"key": g.key, "label": g.label, "why": g.why}
                               for g in funnel_result.gaps],
            "note": "No funnel produced; the protocol is not fully sourced.",
        }
    else:
        f = funnel_result
        rep["funnel"] = {
            "status": "computed", "protocol": f.protocol_id,
            "target_events": f.target_events,
            "lines_to_screen": f.lines_to_screen,
            "invariant": f.invariant_note,
            "stages": [{"key": s.key, "label": s.label, "value": s.value,
                        "lo": s.lo, "hi": s.hi,
                        "source": s.source.label(), "quote": s.source.quote}
                       for s in f.stages],
            "scenarios": [{"name": s.name, "per_input": s.per_input,
                           "inputs_required": s.inputs_required,
                           "dishes": s.dishes} for s in f.scenarios],
            "sources": [{"citation": s.citation, "doi": s.doi,
                         "accession": s.accession, "verified": s.verified}
                        for s in f.sources()],
        }
    return rep


def render(rep: dict) -> str:
    c = rep["construct"]
    out = [f"ConstructForge — {c['name']}", "=" * 60,
           f"{c['description']}", "",
           f"  length      {c['length_bp']:,} bp",
           f"  elements    {c['verified_elements']} verified, {c['gaps']} gap(s)",
           f"  sha256      {c['sha256'][:32]}…", ""]
    if c["order_ready"]:
        out.append("  STATUS: ORDER-READY — no gaps, no ambiguous bases.")
    else:
        out.append("  STATUS: NOT ORDER-READY")
        for b in c["blockers"]:
            out.append(f"    - {b}")
    # State what was checked. "Order-ready" with no enzyme declared means the
    # restriction screen never ran, which is not the same as passing it.
    dom = c.get("domesticate") or []
    if dom:
        out.append(f"  checked clear of: {', '.join(sorted(dom))}")
    else:
        out.append("  no enzymes declared — restriction screen NOT run "
                   "(set \"domesticate\" in the spec)")
    out.append("")
    f = rep.get("funnel")
    if f and f["status"] == "computed":
        out += ["Screening funnel", "-" * 60,
                f"  protocol {f['protocol']}, target {f['target_events']} events"]
        for s in f["scenarios"]:
            d = f", {s['dishes']} dishes" if s.get("dishes") else ""
            out.append(f"    {s['name']:8s} {s['per_input']*100:5.2f}%/input"
                       f"  {s['inputs_required']:>5,} inputs{d}")
        out += ["", f"  {f['invariant']}", "", "  Sources:"]
        out += [f"    {s['doi'] or s['accession']} (verified {s['verified']})"
                for s in f["sources"]]
    elif f and f["status"] == "refused":
        out += ["Screening funnel", "-" * 60,
                f"  REFUSED — {f['protocol']} is not fully sourced:"]
        out += [f"    - {g['key']}: {g['why']}" for g in f["missing_stages"]]
        out.append("  No funnel produced.")
    return "\n".join(out)
