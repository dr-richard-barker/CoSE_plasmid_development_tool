"""Sequence handling. The ambiguity tests are the important ones."""
import pathlib
import unittest

from constructforge import parts

FIX = pathlib.Path(__file__).parent / "fixtures"


class TestGenBankParser(unittest.TestCase):

    def test_reads_a_real_record(self):
        seq = parts.sequence_from_genbank((FIX / "DODA1.gb").read_text())
        self.assertEqual(len(seq), 1161)
        self.assertTrue(set(seq) <= parts.IUPAC)

    def test_preserves_an_ambiguous_base(self):
        """KU644144.1 carries a W at position 988.

        A parser that strips unknown letters shortens the CDS by 1 bp and
        frameshifts every codon after it. The length guard catches that only
        because the base is kept and counted.
        """
        seq = parts.sequence_from_genbank((FIX / "CYP76AD1.gb").read_text())
        self.assertEqual(len(seq), 1494)
        self.assertEqual(seq[987], "W")

    def test_rejects_an_unknown_character(self):
        bad = "LOCUS x\nORIGIN\n        1 acgtzacgt\n//\n"
        with self.assertRaises(parts.FetchError) as cm:
            parts.sequence_from_genbank(bad)
        self.assertIn("Z", str(cm.exception))

    def test_rejects_a_record_with_no_origin(self):
        """A JSON error page must not be parsed as an empty sequence."""
        with self.assertRaises(parts.FetchError):
            parts.sequence_from_genbank('{"error": "not found"}')

    def test_reads_origin_at_the_start_of_the_text(self):
        seq = parts.sequence_from_genbank("ORIGIN\n        1 acgtacgt\n//\n")
        self.assertEqual(seq, "ACGTACGT")


class TestAmbiguityReport(unittest.TestCase):

    def test_reports_position_code_and_codon(self):
        a = parts.ambiguities("ACGACGWCG")     # W at 1-based position 7
        self.assertEqual(len(a), 1)
        self.assertEqual(a[0]["position"], 7)
        self.assertEqual(a[0]["code"], "W")
        self.assertEqual(a[0]["codon"], 3)
        self.assertEqual(a[0]["position_in_codon"], 1)

    def test_meaning_is_spelled_out(self):
        self.assertIn("A", parts.ambiguities("WAA")[0]["meaning"])
        self.assertIn("T", parts.ambiguities("WAA")[0]["meaning"])

    def test_clean_sequence_reports_nothing(self):
        self.assertEqual(parts.ambiguities("ACGTACGT"), [])

    def test_n_counts_as_ambiguous(self):
        self.assertEqual(len(parts.ambiguities("ACGNACG")), 1)

    def test_real_part_reports_its_one_ambiguity(self):
        seq = parts.sequence_from_genbank((FIX / "CYP76AD1.gb").read_text())
        a = parts.ambiguities(seq)
        self.assertEqual([x["position"] for x in a], [988])


class TestPart(unittest.TestCase):

    def _part(self, seq, **kw):
        return parts.Part(name="t", accession="X1", sequence=seq, role="CDS",
                          organism="o", note="n",
                          ambiguous=parts.ambiguities(seq), **kw)

    def test_gc_percent(self):
        self.assertAlmostEqual(self._part("GGCCAATT").gc_percent, 50.0)

    def test_sha256_is_stable_and_sequence_dependent(self):
        self.assertEqual(self._part("ACGT").sha256, self._part("ACGT").sha256)
        self.assertNotEqual(self._part("ACGT").sha256, self._part("ACGA").sha256)

    def test_clean_part_is_synthesis_ready(self):
        self.assertTrue(self._part("ACGTACGT").synthesis_ready)

    def test_ambiguous_part_is_not_synthesis_ready(self):
        """A vendor cannot synthesise a W. It must be resolved before ordering."""
        self.assertFalse(self._part("ACGTWCGT").synthesis_ready)


class TestFetchGuard(unittest.TestCase):

    def test_length_mismatch_raises(self):
        """The guard that caught the frameshift. Offline: feed it from cache."""
        cache = {"HQ656027.1": (FIX / "DODA1.gb").read_text()}
        with self.assertRaises(parts.FetchError) as cm:
            parts.fetch("DODA1", {"accession": "HQ656027.1",
                                  "expect_bp": 9999, "role": "CDS"}, cache)
        self.assertIn("1161", str(cm.exception))

    def test_correct_length_passes(self):
        cache = {"HQ656027.1": (FIX / "DODA1.gb").read_text()}
        p = parts.fetch("DODA1", {"accession": "HQ656027.1",
                                  "expect_bp": 1161, "role": "CDS"}, cache)
        self.assertEqual(p.length, 1161)


class TestNoContactAddress(unittest.TestCase):
    """Outbound requests must never carry a personal address."""

    def test_user_agent_is_a_generic_client(self):
        ua = parts.UA["User-Agent"]
        self.assertNotIn("@", ua)
        self.assertTrue(ua.startswith("constructforge/"))

    def test_no_email_anywhere_in_the_module(self):
        src = pathlib.Path(parts.__file__).read_text()
        for line in src.splitlines():
            if line.lstrip().startswith("#"):
                continue
            self.assertNotIn("@cosecloud", line)
            self.assertNotIn("mailto", line)


if __name__ == "__main__":
    unittest.main()
