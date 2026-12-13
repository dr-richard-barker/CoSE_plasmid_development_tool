"""Construct assembly that leaves gaps visible.

A construct spec lists elements in order. An element either names a fetched part
(real sequence, with its accession in /db_xref) or names an entry in the spec's
`unresolved` map, which becomes an `assembly_gap` feature filled with N and a
note saying what is missing and why.

No filler bases are used anywhere. A gap is visibly a gap, the GenBank header
says the record is not order-ready, and `order_ready` is only true when there
are no gaps AND no part carries an ambiguous base.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import textwrap
import time
from dataclasses import dataclass, field

from . import enzymes

GAP_BP = 100


@dataclass
class Assembly:
    name: str
    description: str
    sequence: str
    features: list = field(default_factory=list)
    verified_elements: int = 0
    gaps: int = 0
    ambiguous_parts: list = field(default_factory=list)
    domesticate: list = field(default_factory=list)   # enzyme names required absent
    forbidden_sites: list = field(default_factory=list)  # (part, Site) that violate it

    @property
    def order_ready(self) -> bool:
        return (self.gaps == 0 and not self.ambiguous_parts
                and not self.forbidden_sites)

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.sequence.encode()).hexdigest()

    def blockers(self) -> list:
        out = []
        if self.gaps:
            out.append(f"{self.gaps} unresolved element(s) "
                       f"({self.gaps * GAP_BP} placeholder bases)")
        for name, amb in self.ambiguous_parts:
            where = "; ".join(f"pos {a['position']} {a['code']}" for a in amb)
            out.append(f"{name}: ambiguous base(s) — {where}")
        for name, site in self.forbidden_sites:
            qual = "" if site.certain else " (possible; depends on an ambiguous base)"
            out.append(f"{name}: internal {site.enzyme} site at {site.position}"
                       f"{site.strand}, codon {((site.position - 1) // 3) + 1}"
                       f"{qual} — domesticate before assembly")
        return out


def build(spec: dict, parts: dict) -> Assembly:
    """Assemble from a spec and a dict of fetched Parts."""
    unresolved = spec.get("unresolved", {})
    # The spec declares which enzymes must NOT cut inside the construct. Absent
    # a declaration nothing is forbidden: which enzyme matters depends on the
    # assembly method, and guessing it would block orders for no stated reason.
    domesticate = spec.get("domesticate", [])
    forbid = enzymes.resolve(domesticate) if domesticate else []
    seq, features, pos = [], [], 1
    verified = gaps = 0
    ambiguous_parts, forbidden_sites = [], []

    for element in spec["elements"]:
        key, label = (element if isinstance(element, (list, tuple))
                      else (element["part"], element.get("label", element["part"])))
        part = parts.get(key)
        if part is None:
            if key not in unresolved:
                raise KeyError(
                    f"element '{key}' is neither a fetched part nor listed in "
                    f"'unresolved'. Every element must be one or the other — "
                    f"an unexplained element would become a silent gap."
                )
            body = "N" * GAP_BP
            features.append((pos, pos + GAP_BP - 1, "assembly_gap", [
                ("estimated_length", "unknown"),
                ("note", f"UNRESOLVED: {label}. {unresolved[key]}"),
                ("note", "Placeholder N-run. NOT a sequence. Do not synthesise."),
            ]))
            gaps += 1
        else:
            body = part.sequence
            # /gene carries the registry name so a feature is traceable back to
            # the parts table even when the spec gave it a prose label.
            quals = [("label", label), ("gene", part.name),
                     ("db_xref", f"NCBI:{part.accession}")]
            if part.organism:
                quals.append(("organism", part.organism))
            if part.note:
                quals.append(("note", part.note))
            if part.ambiguous:
                ambiguous_parts.append((key, part.ambiguous))
                quals.append(("note", "CONTAINS AMBIGUOUS BASE(S); resolve "
                              "before synthesis: " + "; ".join(
                                  f"pos {a['position']} {a['code']}"
                                  for a in part.ambiguous)))
            for site in enzymes.find(part.sequence, forbid):
                forbidden_sites.append((key, site))
                quals.append(("note", f"INTERNAL {site.enzyme} SITE at "
                              f"{site.position}{site.strand}"
                              f"{'' if site.certain else ' (possible)'}; "
                              f"domesticate before assembly"))
            kind = "CDS" if part.role == "CDS" else part.role
            features.append((pos, pos + len(body) - 1, kind, quals))
            verified += 1
        seq.append(body)
        pos += len(body)

    return Assembly(
        name=spec["name"], description=spec.get("description", ""),
        sequence="".join(seq), features=features,
        verified_elements=verified, gaps=gaps,
        ambiguous_parts=ambiguous_parts,
        domesticate=[e.name for e in forbid], forbidden_sites=forbidden_sites,
    )


def to_genbank(a: Assembly) -> str:
    out = [
        f"LOCUS       {a.name:<20} {len(a.sequence)} bp    DNA     linear   SYN "
        f"{time.strftime('%d-%b-%Y').upper()}",
        f"DEFINITION  {a.description}.",
        "ACCESSION   .",
        "VERSION     .",
        f"KEYWORDS    {'order-ready' if a.order_ready else 'scaffold; not-for-synthesis'}.",
        "SOURCE      synthetic construct",
        "  ORGANISM  synthetic construct",
    ]
    if not a.order_ready:
        out += ["COMMENT     NOT ORDER-READY. Blocking:"]
        for b in a.blockers():
            for line in textwrap.wrap(b, 58):
                out.append(f"COMMENT       {line}")
        out.append("COMMENT     Verified parts carry an NCBI accession in /db_xref.")
        out.append("COMMENT     assembly_gap features are placeholders, not sequence.")
    out += [
        f"COMMENT     Verified elements: {a.verified_elements}. Gaps: {a.gaps}.",
        f"COMMENT     sha256 {a.sha256}",
        "FEATURES             Location/Qualifiers",
        f"     source          1..{len(a.sequence)}",
        '                     /organism="synthetic construct"',
        '                     /mol_type="other DNA"',
    ]
    for start, end, kind, quals in a.features:
        out.append(f"     {kind:<15} {start}..{end}")
        for key, val in quals:
            for line in textwrap.wrap(f'/{key}="{val}"', 58):
                out.append(" " * 21 + line)
    out.append("ORIGIN")
    for i in range(0, len(a.sequence), 60):
        chunk = a.sequence[i:i + 60].lower()
        groups = " ".join(chunk[j:j + 10] for j in range(0, len(chunk), 10))
        out.append(f"{i + 1:>9} {groups}")
    out.append("//")
    return "\n".join(out) + "\n"


def to_fasta(a: Assembly) -> str:
    tag = "order-ready" if a.order_ready else "SCAFFOLD, not order-ready"
    return (f">{a.name} {a.description} | {tag}\n" +
            "\n".join(a.sequence[i:i + 70]
                      for i in range(0, len(a.sequence), 70)) + "\n")


def load_spec(path) -> dict:
    spec = json.loads(Path(path).read_text())
    for required in ("name", "elements"):
        if required not in spec:
            raise KeyError(f"spec is missing required key '{required}'")
    return spec
