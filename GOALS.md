# 🎯 CoSE ConstructForge — Goals & Planning

> **Status (3 Nov 2026):** working tool, design stage. "Done" means code runs and
> is tested — not that any construct it designed has been synthesised, assembled
> or transformed. None has.

> **Living document.** Update whenever goals are added, completed or refined.
> Status badges: 🔴 Not Started | 🟡 In Progress | 🟢 Complete | ⏸️ Blocked

## 1. Core tool

| # | Goal | Status | Notes / Links |
|---|---|---|---|
| 1.1 | Scope lock — four capabilities, no more | 🟢 | [constructforge/__init__.py](constructforge/__init__.py) |
| 1.2 | Sourced stage library with refusal semantics | 🟢 | [constructforge/stages.py](constructforge/stages.py) — 1 of 3 protocols sourced; the other 2 name their gaps |
| 1.3 | Screening funnel, or a refusal | 🟢 | [constructforge/funnel.py](constructforge/funnel.py) — reproduces RubyBarley's 90 lines to screen |
| 1.4 | Parts registry with provenance and length guard | 🟢 | [constructforge/parts.py](constructforge/parts.py) — IUPAC preserved and reported |
| 1.5 | Gap-honest assembly | 🟢 | [constructforge/assemble.py](constructforge/assemble.py) — unresolved elements become marked `assembly_gap` N-runs |
| 1.6 | Order-readiness report | 🟢 | [constructforge/report.py](constructforge/report.py) |
| 1.7 | CLI with meaningful exit codes | 🟢 | [cli.py](cli.py) — 0 ok, 1 not order-ready, 2 error, 3 refusal |
| 1.8 | JSON spec format | 🟢 | [specs/rubybarley_tdna1.json](specs/rubybarley_tdna1.json) |
| 1.9 | Test suite, stdlib only, runs offline | 🟢 | 90 tests; [tests/](tests/) |
| 1.10 | Regression pin against RubyBarley's hand-built construct | 🟢 | sha256 `81e953118feef0a4…`, byte-identical |
| 1.11 | IUPAC-aware restriction scanning, both strands | 🟢 | [constructforge/enzymes.py](constructforge/enzymes.py) — 6 Type IIS + 16 common enzymes |
| 1.12 | Declared enzymes block order-readiness | 🟢 | `"domesticate"` in the spec; report states what was checked |
| 1.13 | Interactive report + sequence viewer | 🟢 | Port 8432. Every figure injected from generated data (ABAI L007); `python3 cli.py webdata` regenerates it |

## 2. Known limitations — stated, not hidden

| # | Limitation | Status | Notes |
|---|---|---|---|
| 2.1 | Only one chassis is fully sourced | 🔴 | Barley. *Arabidopsis* and *B. rapa* refuse by design until someone sources them. |
| 2.2 | ~~No Type IIS site scanning in the Python path~~ | 🟢 | Closed 3 Nov 2026. Each RUBY CDS carries ≥1 Type IIS site, but no single enzyme is blocked by all three; BsaI needs one silent fix in cDOPA5GT. AarI and BtgZI are clean. |
| 2.6 | The MoClo enzyme pair is assumed, not sourced | 🟡 | **ABAI L001.** `CoSE_RubyBarley` doc 01 §7 says "Golden Gate / MoClo, level 2" and names no enzyme. The spec assumes BsaI + BbsI. Confirm against the actual kit and the pBRACT backbone — it is the only thing deciding which sites block the order. |
| 2.7 | ~~Enzyme site definitions are not externally verified~~ | 🟢 | Closed 3 Nov 2026. All 22 verified against REBASE version 611; snapshot vendored at `tests/fixtures/rebase_611_sites.json` and re-checked by the test suite. |
| 2.3 | No codon optimisation | 🔴 | Deliberately out of scope for v1; vendors do it. |
| 2.4 | Gaps are a fixed 100 bp | 🟡 | Length is a placeholder, not an estimate of the real element. Marked `/estimated_length="unknown"` so no one reads it as a measurement. |
| 2.5 | Never validated against a bench run | 🔴 | The barley funnel reproduces published figures. CoSE has run no transformation. |
| 2.8 | Browser and CLI differ on *possible* sites | 🟡 | The page lists certain sites only; the CLI also flags a site an ambiguous base could create. They agree on the bundled sequences — no such site exists in them — and the test suite pins that. |

## 3. Next

| # | Goal | Status | Notes |
|---|---|---|---|
| 3.1 | ~~Browser front end on the hardened `serve.py` pattern~~ | 🟢 | [ConstructForge-Interactive-Report/](ConstructForge-Interactive-Report/) on port 8432; enzyme table generated from Python, not written twice |
| 3.2 | ~~Type IIS domestication check in the CLI~~ | 🟢 | Done — see 1.11/1.12 |
| 3.7 | Suggest silent codon changes to domesticate a site | 🔴 | The scan finds sites; fixing them is still manual |
| 3.3 | Second sourced protocol | 🔴 | Closes 2.1. *B. rapa* is the one the XSeed microgreen work would use. |
| 3.4 | `Market_Research/products/constructforge.md` + §11 scorecard | 🔴 | Required before it can enter the prioritisation matrix |
| 3.5 | Licence decision | 🔴 | Code and the spec format need a position. See 4.1. |

## 4. Open decisions — Richard's call

| # | Decision | Notes |
|---|---|---|
| 4.1 | **Licence** | MIT for the code is the workspace default. The stage library is the part with value — it is curated sourced data, and giving it away is a different decision from giving away the code. |
| 4.2 | **Distribution** | Internal tool, open source, or product? Scored 3.750 (Tier 2) in the shortlist *on the assumption it reaches revenue*. As an internal-only tool that score does not hold. |
| 4.3 | **Scope of the stage library** | Curating sourced transformation efficiencies across chassis is the durable asset and the main ongoing cost. Worth committing to deliberately rather than by accumulation. |

## 5. Compliance

ConstructForge designs; it does not transform. It carries **no IBC, APHIS or FDA
exposure of its own**, which is why it was built before the biology concepts it
supports. Any construct it designs remains fully gated — see
[CoSE_RubyBarley/GOALS.md](../CoSE_RubyBarley/GOALS.md) §2.
