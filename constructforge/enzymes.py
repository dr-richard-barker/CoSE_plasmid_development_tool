"""Restriction site scanning, IUPAC-aware.

The case this module exists for: a construct destined for Golden Gate assembly
must carry no internal site for the enzyme that does the assembly. All three
RUBY coding sequences carry internal Type IIS sites, so this is not a
hypothetical check — it is the one that stops the order.

Two things make a naive scan wrong:

  * **Type IIS sites are not palindromic.** BsaI is GGTCTC; its reverse
    complement GAGACC is a different string. A scan that checks only the given
    strand finds roughly half the sites.
  * **An ambiguous base makes a site uncertain, not absent.** KU644144.1 carries
    a W at position 988. W is A or T, so a site overlapping it may exist in the
    synthesised molecule depending on which base the vendor builds. Reporting
    that as "no site" would be wrong, and reporting it as "site" would be wrong
    too. It is reported as POSSIBLE.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

# IUPAC code -> the set of bases it stands for.
EXPAND = {
    "A": {"A"}, "C": {"C"}, "G": {"G"}, "T": {"T"}, "U": {"T"},
    "R": {"A", "G"}, "Y": {"C", "T"}, "S": {"C", "G"}, "W": {"A", "T"},
    "K": {"G", "T"}, "M": {"A", "C"},
    "B": {"C", "G", "T"}, "D": {"A", "G", "T"},
    "H": {"A", "C", "T"}, "V": {"A", "C", "G"},
    "N": {"A", "C", "G", "T"},
}
COMPLEMENT = {"A": "T", "C": "G", "G": "C", "T": "A", "U": "A",
              "R": "Y", "Y": "R", "S": "S", "W": "W", "K": "M", "M": "K",
              "B": "V", "V": "B", "D": "H", "H": "D", "N": "N"}


def reverse_complement(seq: str) -> str:
    return "".join(COMPLEMENT[c] for c in reversed(seq.upper()))


@dataclass(frozen=True)
class Enzyme:
    name: str
    site: str
    cut_top: int = 0      # offset of the top-strand cut from the site start
    type_iis: bool = False
    note: str = ""

    @property
    def palindromic(self) -> bool:
        return self.site == reverse_complement(self.site)


# Recognition sequences AND cut positions are generated from REBASE version 611
# (bionet format, rebase.neb.com/rebase/link_bionet), retrieved 3 November 2026.
# tests/fixtures/rebase_611_sites.json holds the extracted snapshot and
# test_enzymes.py re-checks every entry against it offline, so a typo in a site
# cannot silently produce a clean scan.
#
# cut_top is the offset of the cut on the top strand measured from the start of
# the recognition sequence. For a Type IIS enzyme it exceeds the site length,
# because such enzymes cut outside what they recognise — that is what makes them
# useful for scarless assembly and why their sites must be absent from parts.

TYPE_IIS = [
    Enzyme("BsaI", "GGTCTC", cut_top=7, type_iis=True, note="MoClo / Golden Gate level 0->1"),
    Enzyme("BsmBI", "CGTCTC", cut_top=7, type_iis=True, note="Esp3I; Golden Gate level 1->2"),
    Enzyme("BbsI", "GAAGAC", cut_top=8, type_iis=True, note="BpiI"),
    Enzyme("SapI", "GCTCTTC", cut_top=8, type_iis=True, note="LguI; 3 nt overhang"),
    Enzyme("AarI", "CACCTGC", cut_top=11, type_iis=True, note=""),
    Enzyme("BtgZI", "GCGATG", cut_top=16, type_iis=True, note=""),
]
COMMON = [
    Enzyme("AgeI", "ACCGGT", cut_top=1, type_iis=False, note=""),
    Enzyme("ApaI", "GGGCCC", cut_top=5, type_iis=False, note=""),
    Enzyme("AscI", "GGCGCGCC", cut_top=2, type_iis=False, note="8-cutter"),
    Enzyme("AvrII", "CCTAGG", cut_top=1, type_iis=False, note=""),
    Enzyme("BamHI", "GGATCC", cut_top=1, type_iis=False, note=""),
    Enzyme("BglII", "AGATCT", cut_top=1, type_iis=False, note=""),
    Enzyme("ClaI", "ATCGAT", cut_top=2, type_iis=False, note=""),
    Enzyme("DraI", "TTTAAA", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("EcoRI", "GAATTC", cut_top=1, type_iis=False, note=""),
    Enzyme("EcoRV", "GATATC", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("FseI", "GGCCGGCC", cut_top=6, type_iis=False, note="8-cutter"),
    Enzyme("HindIII", "AAGCTT", cut_top=1, type_iis=False, note=""),
    Enzyme("HpaI", "GTTAAC", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("KpnI", "GGTACC", cut_top=5, type_iis=False, note=""),
    Enzyme("MluI", "ACGCGT", cut_top=1, type_iis=False, note=""),
    Enzyme("NcoI", "CCATGG", cut_top=1, type_iis=False, note=""),
    Enzyme("NdeI", "CATATG", cut_top=2, type_iis=False, note=""),
    Enzyme("NheI", "GCTAGC", cut_top=1, type_iis=False, note=""),
    Enzyme("NotI", "GCGGCCGC", cut_top=2, type_iis=False, note="8-cutter"),
    Enzyme("PacI", "TTAATTAA", cut_top=5, type_iis=False, note="8-cutter"),
    Enzyme("PstI", "CTGCAG", cut_top=5, type_iis=False, note=""),
    Enzyme("PvuII", "CAGCTG", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("SacI", "GAGCTC", cut_top=5, type_iis=False, note=""),
    Enzyme("SalI", "GTCGAC", cut_top=1, type_iis=False, note=""),
    Enzyme("SbfI", "CCTGCAGG", cut_top=6, type_iis=False, note="8-cutter"),
    Enzyme("ScaI", "AGTACT", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("SmaI", "CCCGGG", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("SpeI", "ACTAGT", cut_top=1, type_iis=False, note=""),
    Enzyme("SphI", "GCATGC", cut_top=5, type_iis=False, note=""),
    Enzyme("StuI", "AGGCCT", cut_top=3, type_iis=False, note="blunt"),
    Enzyme("XbaI", "TCTAGA", cut_top=1, type_iis=False, note=""),
    Enzyme("XhoI", "CTCGAG", cut_top=1, type_iis=False, note=""),
    Enzyme("XmaI", "CCCGGG", cut_top=1, type_iis=False, note="same site as SmaI, different cut"),
]
ALL = {e.name: e for e in TYPE_IIS + COMMON}


@dataclass(frozen=True)
class Site:
    enzyme: str
    position: int        # 1-based, start of the match on the given strand
    strand: str          # "+" or "-"
    certain: bool        # False when an ambiguous base decides it
    reason: str = ""

    def describe(self) -> str:
        tag = "" if self.certain else "  POSSIBLE (depends on an ambiguous base)"
        return f"{self.enzyme} at {self.position}{self.strand}{tag}"


def _match_at(seq: str, pos: int, site: str) -> Optional[bool]:
    """Does `site` match `seq` at `pos`?

    Returns True for a certain match, False for a match that depends on how an
    ambiguous base resolves, and None for no match under any resolution.

    N is treated as no information rather than as "any base". The distinction
    matters: a W recorded in an archive sequence is a real two-way uncertainty
    and a site overlapping it genuinely may exist, which is worth reporting. An
    N in an assembly_gap placeholder is a stand-in for sequence nobody has yet
    chosen, and calling every window across a 100 bp N-run a possible site
    produced over a thousand phantom hits that buried the three real ones. The
    N is already reported as a gap, so nothing is lost by declining to call it.
    """
    certain = True
    for i, want in enumerate(site):
        have = seq[pos + i]
        allowed = EXPAND.get(have)
        if allowed is None:
            return None
        if len(allowed) == 4:
            return None            # no information; see the docstring
        want_set = EXPAND[want]
        if not (allowed & want_set):
            return None            # cannot match however it resolves
        if not allowed <= want_set:
            certain = False        # matches only for some resolutions
    return certain


def find(seq: str, enzymes=None) -> list:
    """Every site on both strands, certain and possible."""
    seq = seq.upper()
    chosen = enzymes if enzymes is not None else list(ALL.values())
    out = []
    for e in chosen:
        for site, strand in ((e.site, "+"), (reverse_complement(e.site), "-")):
            if strand == "-" and e.palindromic:
                continue           # same match, do not double-count
            for pos in range(len(seq) - len(site) + 1):
                m = _match_at(seq, pos, site)
                if m is None:
                    continue
                out.append(Site(
                    enzyme=e.name, position=pos + 1, strand=strand, certain=m,
                    reason="" if m else "an IUPAC base in this window could "
                                        "resolve either way"))
    return sorted(out, key=lambda s: (s.position, s.enzyme, s.strand))


def by_enzyme(sites: list) -> dict:
    out = {}
    for s in sites:
        out.setdefault(s.enzyme, []).append(s)
    return out


def resolve(names) -> list:
    """Enzyme objects from names, or the Type IIS set from the token 'type_iis'."""
    chosen, unknown = [], []
    for n in names:
        if n == "type_iis":
            chosen.extend(TYPE_IIS)
        elif n in ALL:
            chosen.append(ALL[n])
        else:
            unknown.append(n)
    if unknown:
        raise KeyError(f"unknown enzyme(s) {unknown}; "
                       f"known: {sorted(ALL)} plus the token 'type_iis'")
    return list({e.name: e for e in chosen}.values())
