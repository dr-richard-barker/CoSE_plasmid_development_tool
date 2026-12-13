"""Assembly must be gap-honest: a placeholder can never read as sequence."""
import json
import pathlib
import unittest

from constructforge import assemble, parts, report

FIX = pathlib.Path(__file__).parent / "fixtures"
SPEC = pathlib.Path(__file__).parent.parent / "specs" / "rubybarley_tdna1.json"

CACHE = {
    "KU644144.1": (FIX / "CYP76AD1.gb").read_text(),
    "HQ656027.1": (FIX / "DODA1.gb").read_text(),
    "AB182643.1": (FIX / "cDOPA5GT.gb").read_text(),
}


def _fetched(spec):
    return {n: parts.fetch(n, s, CACHE) for n, s in spec["parts"].items()}


class TestBuild(unittest.TestCase):

    def setUp(self):
        self.spec = assemble.load_spec(SPEC)
        self.parts = _fetched(self.spec)
        self.a = assemble.build(self.spec, self.parts)

    def test_unknown_element_is_an_error_not_a_gap(self):
        """Silently gapping a typo would hide a missing part."""
        spec = dict(self.spec)
        spec["elements"] = list(spec["elements"]) + [["TYPO_PART", "oops"]]
        with self.assertRaises(KeyError):
            assemble.build(spec, self.parts)

    def test_declared_gaps_become_placeholders(self):
        self.assertEqual(self.a.gaps, 6)
        self.assertEqual(self.a.verified_elements, 3)

    def test_placeholder_bases_are_not_real_bases(self):
        """Every placeholder base must be N, so nothing can be ordered by mistake."""
        n_runs = self.a.sequence.count("N" * assemble.GAP_BP)
        self.assertEqual(n_runs, 6)

    def test_length_is_the_sum_of_its_elements(self):
        real = sum(self.parts[n].length for n in ("CYP76AD1", "DODA1", "cDOPA5GT"))
        self.assertEqual(len(self.a.sequence), real + 6 * assemble.GAP_BP)

    def test_not_order_ready_while_gaps_remain(self):
        self.assertFalse(self.a.order_ready)

    def test_blockers_name_the_gaps_and_the_ambiguity(self):
        text = " ".join(self.a.blockers())
        self.assertIn("unresolved", text)
        self.assertIn("CYP76AD1", text)


class TestRegression(unittest.TestCase):
    """The spec must reproduce the construct RubyBarley published by hand.

    This is the proof that ConstructForge is general rather than a rewrite:
    same two source papers, same three accessions, same assembled molecule.
    If this hash moves, something changed the sequence that is about to be
    sent to a synthesis vendor.
    """

    SHA = "81e953118feef0a4a006853751d22239"   # first 32 chars

    def setUp(self):
        spec = assemble.load_spec(SPEC)
        self.a = assemble.build(spec, _fetched(spec))

    def test_length(self):
        self.assertEqual(len(self.a.sequence), 4918)

    def test_sha256_prefix(self):
        self.assertTrue(self.a.sha256.startswith(self.SHA),
                        f"sequence changed: {self.a.sha256[:32]}")

    def test_fasta_round_trips_to_the_same_sequence(self):
        body = "".join(l for l in assemble.to_fasta(self.a).splitlines()
                       if not l.startswith(">"))
        self.assertEqual(body, self.a.sequence)

    def test_genbank_declares_every_feature(self):
        gb = assemble.to_genbank(self.a)
        for name in ("CYP76AD1", "DODA1", "cDOPA5GT"):
            self.assertIn(f'/gene="{name}"', gb)
        self.assertIn("4918 bp", gb)

    def test_locus_line_separates_name_from_length(self):
        """A LOCUS line reading `NAME4918 bp` breaks strict GenBank parsers."""
        locus = assemble.to_genbank(self.a).splitlines()[0]
        self.assertIn("constructC_TDNA1_RUBY 4918 bp", locus)

    def test_genbank_marks_gaps_as_gaps(self):
        """A reader opening this file must see the placeholders as placeholders."""
        self.assertIn("assembly_gap", assemble.to_genbank(self.a))


class TestReport(unittest.TestCase):

    def setUp(self):
        spec = assemble.load_spec(SPEC)
        p = _fetched(spec)
        self.rep = report.build(assemble.build(spec, p), p, None)

    def test_reports_not_order_ready(self):
        self.assertFalse(self.rep["construct"]["order_ready"])

    def test_counts_verified_and_gap_elements(self):
        self.assertEqual(self.rep["construct"]["verified_elements"], 3)
        self.assertEqual(self.rep["construct"]["gaps"], 6)

    def test_every_part_is_recorded_with_its_checksum(self):
        for name in ("CYP76AD1", "DODA1", "cDOPA5GT"):
            self.assertIn(name, self.rep["parts"])
            self.assertEqual(len(self.rep["parts"][name]["sha256"]), 64)

    def test_is_json_serialisable(self):
        json.dumps(self.rep)

    def test_renders_without_a_funnel(self):
        text = report.render(self.rep)
        self.assertIn("NOT ORDER-READY", text)


if __name__ == "__main__":
    unittest.main()
