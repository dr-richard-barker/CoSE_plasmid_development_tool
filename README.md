# ConstructForge

Design tooling for plant transformation constructs: fetch parts by accession,
assemble them with every unresolved element left visible as a gap, compute a
screening funnel only from sourced efficiency figures, and report what still
blocks a synthesis order.

It is the generalisation of the one-off scripts written for
[CoSE_RubyBarley](../CoSE_RubyBarley), turned into a tool that works for any
construct and any chassis.

## What it is not

Not a sequence editor, not an alignment tool, not a LIMS. Those are solved
elsewhere and solved better. ConstructForge does four things:

1. **Parts registry** — fetch by accession, verify length, record provenance
2. **Gap-honest assembly** — an element nobody has sourced becomes an `N`-run
   marked `assembly_gap`, never silent sequence
3. **Sourced screening funnel** — or a refusal, if the protocol is not sourced
4. **Order-readiness report** — what blocks synthesis, including internal
   restriction sites, in writing

## Why the refusals matter

Two behaviours look like bugs and are the point of the tool.

**An unsourced protocol produces no funnel at all.** Ask for *Arabidopsis*
floral dip and ConstructForge refuses rather than estimating:

```
$ python3 cli.py funnel --chassis arabidopsis_thaliana --method agrobacterium_floral_dip
REFUSED: arabidopsis_thaliana/agrobacterium_floral_dip is not fully sourced.

Missing stages:
  - transformation (Independent transformants per dipped plant...)
  - single_insertion (Fraction of primary transformants carrying a single T-DNA locus)
```

A partial funnel would understate how much input material is needed by exactly
the factor nobody can quantify. And a number with a caveat attached survives
being copied into a budget — the caveat does not travel with it. Exit code `3`
distinguishes a refusal from both success and an error.

**An incomplete construct exits non-zero.** `build` returns `1` while any gap
or ambiguous base remains, so no pipeline can green-light ordering a construct
that is not ready to order.

## Worked example

`specs/rubybarley_tdna1.json` rebuilds RubyBarley's betalain T-DNA from three
NCBI accessions and four declared gaps:

```bash
python3 cli.py build specs/rubybarley_tdna1.json --outdir out
```

```
  length      4,918 bp
  elements    3 verified, 6 gap(s)
  STATUS: NOT ORDER-READY
    - 6 unresolved element(s) (600 placeholder bases)
    - CYP76AD1: ambiguous base(s) — pos 988 W
    - DODA1: internal BbsI site at 147+, codon 49 — domesticate before assembly
    - cDOPA5GT: internal BbsI site at 275-, codon 92 — domesticate before assembly
    - cDOPA5GT: internal BsaI site at 1032-, codon 344 — domesticate before assembly
  checked clear of: BbsI, BsaI
```

The output is byte-identical to the construct RubyBarley assembled by hand,
which is what makes this a generalisation rather than a rewrite. The test suite
pins the sha256 so the sequence cannot change unnoticed.

That `W` at position 988 of KU644144.1 is a real IUPAC ambiguity in the archive
record, not a parsing artefact. A parser that strips unknown letters shortens
the CDS by 1 bp and frameshifts everything downstream; ConstructForge keeps it,
reports its codon position, and refuses to call the part synthesis-ready.

## Restriction sites

A construct for Golden Gate must carry no internal site for the enzyme doing the
assembly. The spec declares which enzymes must be absent; anything found blocks
order-readiness:

```json
"domesticate": ["BsaI", "BbsI"]
```

Declare nothing and the screen does not run — the report says so rather than
reporting a clean result. Which enzyme matters depends on the assembly method,
so guessing one would block orders for no stated reason.

Scanning the three RubyBarley coding sequences gives a usable answer:

| Enzyme | Blocked by |
|---|---|
| AarI | — nothing, usable as-is |
| BtgZI | — nothing, usable as-is |
| BsaI | cDOPA5GT only (1 site, codon 344) |
| BsmBI | cDOPA5GT only |
| SapI | CYP76AD1 only |
| BbsI | DODA1, cDOPA5GT |

Each part carries at least one Type IIS site, but **no single enzyme is blocked
by all three**, so the fix is domestication rather than abandoning Golden Gate.
BsaI — the MoClo standard — needs exactly one silent change, in cDOPA5GT.

Scan any file directly:

```bash
python3 cli.py sites tests/fixtures/cDOPA5GT.gb --enzymes type_iis --all
```

Two details the scan gets right and a naive one does not. **Type IIS sites are
not palindromic** — BsaI is `GGTCTC`, whose reverse complement `GAGACC` is a
different string, so a single-strand scan misses roughly half the sites; three
of the five sites above are on the minus strand. And **an ambiguous base makes a
site uncertain rather than absent**: a site overlapping an IUPAC code that could
supply the needed base is reported as possible, marked `?`. An `N` is treated as
no information instead, because calling every window across a placeholder run a
possible site produced over a thousand phantom hits that buried the real ones.

All 39 recognition sequences are verified against REBASE version 611 and pinned
by the test suite, because a single mistyped site would produce a confidently
clean scan — the worst failure this tool could have.

## Commands

```bash
python3 cli.py protocols                       # what the stage library holds
python3 cli.py funnel --chassis X --method Y    # funnel, or a refusal
python3 cli.py build spec.json --outdir out     # assemble + report
python3 cli.py sites seq.gb --enzymes type_iis  # restriction scan
```

`--cache DIR` uses local `.gb` files instead of fetching, for offline work.

## Spec format

```json
{
  "name": "...", "description": "...",
  "protocol": {"chassis": "...", "method": "...", "target_events": 15},
  "domesticate": ["BsaI", "BbsI"],
  "parts":      {"NAME": {"accession": "X1.1", "expect_bp": 1494,
                          "role": "CDS", "organism": "...", "note": "..."}},
  "unresolved": {"NAME": "why this is not sourced yet"},
  "elements":   [["NAME", "label shown in the feature table"]]
}
```

`expect_bp` is required and checked against what the archive returns. An element
naming neither a fetched part nor an `unresolved` entry is an error, not a gap —
otherwise a typo would silently become a 100 bp hole.

## Stage library

| Protocol | Status |
|---|---|
| `hordeum_vulgare/agrobacterium_immature_embryo` | 3 sourced stages |
| `arabidopsis_thaliana/agrobacterium_floral_dip` | 2 gaps — refuses |
| `brassica_rapa/agrobacterium_hypocotyl` | 1 gap — refuses |

The barley figures come from two papers, verified against CrossRef:
transformation efficiency 24.7% (range 21.5–27.3%) from
[10.1186/1746-4811-4-22](https://doi.org/10.1186/1746-4811-4-22), and
co-insertion 66.7% with a 25% segregable fraction from
[10.1023/a:1011333321893](https://doi.org/10.1023/a:1011333321893).

Adding a protocol means adding sourced stages to `constructforge/stages.py`.
A `Stage` refuses construction if its value is not a fraction, if its range is
half-specified, or if the value falls outside its own range.

## Tests

```bash
python3 -m unittest discover -s tests -t .
```

90 tests, no dependencies beyond the standard library. They run offline against
vendored fixtures in `tests/fixtures/`.

## Interactive report

```bash
python3 cli.py webdata              # regenerate the report's data
python3 ConstructForge-Interactive-Report/serve.py   # port 8432
```

Two pages: an overview of the design, the restriction verdict and the funnel,
and a sequence viewer with a feature map, ORF finder, restriction site finder
and in-silico PCR. Everything runs in the browser; nothing is uploaded.

The enzyme table and every figure on the pages are **generated from the Python
modules**, not written a second time in JavaScript. Maintaining two copies is
how a browser and a command line come to disagree about whether a construct
carries a site, and only one of them would be right. The two implementations
are independent and agree: both find BbsI at 1941 and 3330, BsaI at 4087,
BsmBI at 4599 and SapI at 1034.

One deliberate difference: the page lists **certain sites only**, while the CLI
additionally flags a site that an ambiguous base could create. For the bundled
sequences they agree, because no such site exists in them.

## Scope and status

Design-stage tooling. It has never been used to order a construct, and no
construct it has produced has been synthesised or transformed. The barley funnel
reproduces published figures; it has not been validated against a bench run at
CoSE.

ConstructForge carries no regulatory exposure of its own — it designs, it does
not transform — which is why it is the first of the biology-adjacent concepts to
be built. Any construct it designs is still gated behind IBC, APHIS and FDA
review before bench work.

## Shape

Biology tooling, so it follows the `CoSE_RubyBarley` layout rather than the 13
canonical hardware dossiers, as `CoSE_RubyBarley/README.md` sets out.
