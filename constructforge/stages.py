"""The sourced stage library — the part of this tool that refuses.

A screening funnel is only as good as the efficiency figures underneath it, and
those figures are other people's published results. This module holds them, with
the citation attached to each one, and makes an unsourced stage impossible to use
rather than merely discouraged.

Design rule, which the rest of the package depends on:

    A stage with no source is NOT in the library. It is in `KNOWN_GAPS`, which
    names what is missing and why. Asking for a protocol that has gaps returns a
    refusal naming them -- it does not return a number with a caveat attached.

That is the difference between this and a spreadsheet. A caveat can be ignored by
whoever copies the number into a grant; a refusal cannot.

Adding a protocol is literature work, not coding: find the figures, verify the DOI
against CrossRef, and add a `Protocol` whose every `Stage` carries a `source`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


@dataclass(frozen=True)
class Source:
    """Where a number came from. Every field is required."""
    citation: str
    doi: Optional[str]          # None only for an archive/database record
    accession: Optional[str]    # e.g. an OSDR or NCBI identifier
    verified: str               # ISO date the DOI/record was checked
    quote: str                  # what the source actually says

    def label(self) -> str:
        return self.doi or self.accession or self.citation


@dataclass(frozen=True)
class Stage:
    """One multiplicative step in a screening funnel."""
    key: str
    label: str
    value: float
    source: Source
    lo: Optional[float] = None   # None when the source reports no range
    hi: Optional[float] = None
    range_note: str = "point value: the source reports no variance"

    def __post_init__(self) -> None:
        if not 0.0 < self.value <= 1.0:
            raise ValueError(f"stage {self.key}: value {self.value} not in (0, 1]")
        if (self.lo is None) != (self.hi is None):
            raise ValueError(f"stage {self.key}: half-specified range")
        if self.lo is not None and not (self.lo <= self.value <= self.hi):
            raise ValueError(f"stage {self.key}: value outside its own range")


@dataclass(frozen=True)
class Gap:
    """A step that is known to exist but has no sourced figure."""
    key: str
    label: str
    why: str


@dataclass(frozen=True)
class Protocol:
    chassis: str
    method: str
    stages: list = field(default_factory=list)
    gaps: list = field(default_factory=list)
    constants: dict = field(default_factory=dict)
    note: str = ""

    @property
    def id(self) -> str:
        return f"{self.chassis}/{self.method}"

    @property
    def complete(self) -> bool:
        return bool(self.stages) and not self.gaps


# --------------------------------------------------------------------------
# Sourced protocols
# --------------------------------------------------------------------------

_BARTLETT = Source(
    citation="Bartlett JG, Alves SC, Smedley M, Snape JW, Harwood WA (2008). "
             "High-throughput Agrobacterium-mediated barley transformation. "
             "Plant Methods 4:22.",
    doi="10.1186/1746-4811-4-22",
    accession="PMC2562381",
    verified="2026-10-13",
    quote="432 independent hygromycin-resistant plants from 1,750 immature "
          "embryos, cv. Golden Promise, strain AGL1, hpt marker.",
)

_MATTHEWS = Source(
    citation="Matthews PR, Wang M-B, Waterhouse PM, Thornton S, Fieg SJ, "
             "Gubler F, Jacobsen JV (2001). Marker gene elimination from "
             "transgenic barley, using co-transformation with adjacent 'twin "
             "T-DNAs'. Molecular Breeding 7:195-202.",
    doi="10.1023/a:1011333321893",
    accession=None,
    verified="2026-10-13",
    quote="Co-insertion observed in two thirds of transformants; approximately "
          "one quarter segregated in the next generation to yield "
          "selectable-marker-free transgenic plants.",
)

BARLEY_IMMATURE_EMBRYO = Protocol(
    chassis="hordeum_vulgare",
    method="agrobacterium_immature_embryo",
    note="cv. Golden Promise, strain AGL1, hpt selection. Figures are other "
         "people's published results used to size a plan; no stage has been "
         "measured locally.",
    constants={"embryos_per_dish": 25},
    stages=[
        Stage("transformation",
              "Independent hyg-resistant T0 lines per immature embryo",
              0.247, _BARTLETT, 0.215, 0.273,
              "range is the source's own per-construct spread (21.5/25.4/27.3%)"),
        Stage("co_insertion",
              "Fraction of transformants carrying both T-DNAs",
              0.667, _MATTHEWS),
        Stage("segregable",
              "Fraction of co-insertion events segregating marker-free",
              0.25, _MATTHEWS),
    ],
)

# --------------------------------------------------------------------------
# Known-incomplete protocols. Present so the tool can name what is missing
# rather than silently not knowing the protocol exists.
# --------------------------------------------------------------------------

ARABIDOPSIS_FLORAL_DIP = Protocol(
    chassis="arabidopsis_thaliana",
    method="agrobacterium_floral_dip",
    note="Universally used and well published, but this library carries no "
         "verified figure for any stage of it yet. That is literature work, "
         "not a limitation of the method.",
    gaps=[
        Gap("transformation",
            "Independent transformants per dipped plant (or per seed screened)",
            "Published rates vary widely with ecotype, Agrobacterium strain, "
            "surfactant and dip number. A single figure cannot be taken from "
            "one paper without stating which conditions it describes."),
        Gap("single_insertion",
            "Fraction of primary transformants carrying a single T-DNA locus",
            "Reported across a wide band and strongly protocol-dependent; needs "
            "a source chosen to match the intended conditions."),
    ],
)

BRASSICA_RAPA = Protocol(
    chassis="brassica_rapa",
    method="agrobacterium_hypocotyl",
    note="Named because it is a plausible chassis for a Brassicaceae trait, not "
         "because it is ready. No figure here is sourced.",
    gaps=[
        Gap("transformation", "Transformants per explant",
            "Brassica rapa transformation is reported as low-efficiency and "
            "highly genotype-dependent. No figure should be used until one is "
            "taken from a protocol matching the intended cultivar."),
    ],
)

LIBRARY = {p.id: p for p in (
    BARLEY_IMMATURE_EMBRYO,
    ARABIDOPSIS_FLORAL_DIP,
    BRASSICA_RAPA,
)}


def get(chassis: str, method: str) -> Protocol:
    """Return a protocol, or raise with the available ids listed."""
    key = f"{chassis}/{method}"
    if key not in LIBRARY:
        available = "\n  ".join(sorted(LIBRARY))
        raise KeyError(
            f"no protocol '{key}' in the stage library.\n"
            f"Available:\n  {available}\n"
            "Adding one is literature work: every stage needs a source whose "
            "DOI has been verified. See constructforge/stages.py."
        )
    return LIBRARY[key]


def summary() -> list:
    """One row per protocol, for `constructforge protocols`."""
    rows = []
    for key in sorted(LIBRARY):
        p = LIBRARY[key]
        rows.append({
            "id": key,
            "stages_sourced": len(p.stages),
            "gaps": len(p.gaps),
            "usable": p.complete,
            "sources": sorted({s.source.label() for s in p.stages}),
        })
    return rows
