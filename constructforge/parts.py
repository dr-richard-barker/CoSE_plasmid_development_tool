"""Parts registry: fetch DNA by accession, verify it, record provenance.

Nothing here writes a base. Every part names an accession, the record is
downloaded, its length is checked against what the spec expects, and its
checksum and ambiguity profile are recorded. A part the spec cannot name an
accession for is not given a sequence -- it stays in `unresolved`.

The ambiguity handling is the hard-won part. An earlier version of this code in
another repository stripped anything outside ACGTN while parsing GenBank, which
silently deleted an IUPAC code and shortened a CDS by one base -- a frameshift
of everything downstream. The length check caught it. Ambiguity codes are
information: they are preserved, counted, and reported against the reading frame
so they can be resolved deliberately before an order is placed.
"""

from __future__ import annotations

import hashlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Optional

EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
UA = {"User-Agent": "constructforge/0.1"}    # generic client; never a contact address
THROTTLE_S = 1.5
TIMEOUT_S = 90

IUPAC = set("ACGTURYSWKMBDHVN")
AMBIGUITY_MEANING = {
    "R": "A or G", "Y": "C or T", "S": "G or C", "W": "A or T",
    "K": "G or T", "M": "A or C", "B": "C/G/T", "D": "A/G/T",
    "H": "A/C/T", "V": "A/C/G", "N": "any base", "U": "uracil",
}


class FetchError(RuntimeError):
    """Raised rather than returning a plausible-looking fallback."""


@dataclass
class Part:
    name: str
    accession: str
    sequence: str
    role: str = "misc_feature"
    organism: str = ""
    note: str = ""
    genbank: str = ""
    ambiguous: list = field(default_factory=list)

    @property
    def length(self) -> int:
        return len(self.sequence)

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.sequence.encode()).hexdigest()

    @property
    def gc_percent(self) -> float:
        if not self.sequence:
            return 0.0
        gc = sum(1 for c in self.sequence if c in "GC")
        return round(100.0 * gc / len(self.sequence), 2)

    @property
    def synthesis_ready(self) -> bool:
        return not self.ambiguous

    def to_dict(self) -> dict:
        return {
            "accession": self.accession, "role": self.role,
            "organism": self.organism, "note": self.note,
            "length_bp": self.length, "sha256": self.sha256,
            "gc_percent": self.gc_percent,
            "ambiguous_bases": self.ambiguous,
            "synthesis_ready": self.synthesis_ready,
        }


def sequence_from_genbank(text: str) -> str:
    """Extract ORIGIN, preserving IUPAC ambiguity codes."""
    m = re.search(r"(?:^|\n)ORIGIN\s*\n(.*?)\n//", text, re.S)
    if not m:
        raise FetchError("no ORIGIN block; not a GenBank record")
    seq = re.sub(r"[^A-Za-z]", "", m.group(1)).upper()
    unknown = set(seq) - IUPAC
    if unknown:
        raise FetchError(f"unrecognised sequence characters {sorted(unknown)}")
    return seq


def ambiguities(seq: str, frame_start: int = 1) -> list:
    """Every base that is not an unambiguous A/C/G/T, with codon position."""
    out = []
    for i, c in enumerate(seq):
        if c in "ACGT":
            continue
        offset = i - (frame_start - 1)
        out.append({
            "position": i + 1, "code": c,
            "meaning": AMBIGUITY_MEANING.get(c, "?"),
            "codon": (offset // 3) + 1 if offset >= 0 else None,
            "position_in_codon": (offset % 3) + 1 if offset >= 0 else None,
        })
    return out


def _efetch(accession: str) -> str:
    url = (f"{EUTILS}?db=nuccore&id={urllib.parse.quote(accession)}"
           f"&rettype=gb&retmode=text")
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
            if r.status != 200:
                raise FetchError(f"{accession}: HTTP {r.status}")
            return r.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, OSError) as exc:
        raise FetchError(f"{accession}: {type(exc).__name__} {exc}") from exc


def fetch(name: str, spec: dict, cache: Optional[dict] = None) -> Part:
    """Fetch and verify one part. Raises rather than guessing.

    `spec` needs `accession`; `expect_bp` is optional but strongly advised --
    it is what catches a changed record or a wrong accession before the
    sequence reaches a construct.
    """
    accession = spec.get("accession")
    if not accession:
        raise FetchError(f"{name}: no accession; cannot fetch")

    gb = (cache or {}).get(accession) or _efetch(accession)
    seq = sequence_from_genbank(gb)

    expect = spec.get("expect_bp")
    if expect and len(seq) != expect:
        raise FetchError(
            f"{name} ({accession}): expected {expect} bp, got {len(seq)}. "
            "The record changed or the accession is wrong; refusing to continue."
        )

    return Part(
        name=name, accession=accession, sequence=seq,
        role=spec.get("role", "misc_feature"),
        organism=spec.get("organism", ""), note=spec.get("note", ""),
        genbank=gb, ambiguous=ambiguities(seq),
    )


def fetch_all(parts_spec: dict, progress=None) -> dict:
    """Fetch every part in a spec, throttled. Any failure aborts."""
    out = {}
    for i, (name, spec) in enumerate(parts_spec.items()):
        if progress:
            progress(name, spec.get("accession", "?"), i, len(parts_spec))
        out[name] = fetch(name, spec)
        time.sleep(THROTTLE_S)
    return out
