# Test fixtures

Three GenBank records fetched from NCBI by `constructforge.parts.fetch`, vendored
so the test suite runs offline and so the regression test below has a fixed input.

| File | Accession | bp |
|---|---|---:|
| `CYP76AD1.gb` | KU644144.1 | 1494 |
| `DODA1.gb` | HQ656027.1 | 1161 |
| `cDOPA5GT.gb` | AB182643.1 | 1663 |

`CYP76AD1.gb` is the one that matters most: it carries an IUPAC `W` at position
988, which is what `test_parts.py` uses to prove the parser neither drops nor
silently resolves an ambiguous base. A parser that strips it shortens the CDS by
1 bp and frameshifts everything downstream.

These are public sequence database records, not CoSE data. Re-fetch with
`python3 cli.py build specs/rubybarley_tdna1.json` (no `--cache`) to confirm they
still match the archive.
