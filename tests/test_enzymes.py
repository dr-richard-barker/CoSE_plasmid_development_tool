"""Restriction scanning. The both-strands and IUPAC cases are the ones that bite."""
import pathlib
import unittest

from constructforge import assemble, enzymes as E, parts

FIX = pathlib.Path(__file__).parent / "fixtures"
BsaI = E.ALL["BsaI"]


class TestReverseComplement(unittest.TestCase):

    def test_plain(self):
        self.assertEqual(E.reverse_complement("GGTCTC"), "GAGACC")

    def test_iupac_codes_complement_correctly(self):
        self.assertEqual(E.reverse_complement("W"), "W")   # A/T -> T/A
        self.assertEqual(E.reverse_complement("R"), "Y")   # A/G -> T/C
        self.assertEqual(E.reverse_complement("B"), "V")

    def test_is_an_involution(self):
        for s in ("ACGT", "GGTCTC", "RYSWKM", "GCTCTTC"):
            self.assertEqual(E.reverse_complement(E.reverse_complement(s)), s)


class TestBothStrands(unittest.TestCase):
    """BsaI is not palindromic. Scanning one strand finds about half the sites."""

    def test_type_iis_enzymes_are_not_palindromic(self):
        for e in E.TYPE_IIS:
            self.assertFalse(e.palindromic, f"{e.name} unexpectedly palindromic")

    def test_finds_a_plus_strand_site(self):
        hits = E.find("AAGGTCTCAA", [BsaI])
        self.assertEqual([(h.position, h.strand) for h in hits], [(3, "+")])

    def test_finds_a_minus_strand_site(self):
        hits = E.find("AAGAGACCAA", [BsaI])
        self.assertEqual([(h.position, h.strand) for h in hits], [(3, "-")])

    def test_palindromic_enzyme_is_not_double_counted(self):
        """EcoRI's site equals its own reverse complement; one site, one hit."""
        self.assertTrue(E.ALL["EcoRI"].palindromic)
        self.assertEqual(len(E.find("AAGAATTCAA", [E.ALL["EcoRI"]])), 1)


class TestAmbiguity(unittest.TestCase):

    def test_a_code_that_cannot_supply_the_base_is_not_a_site(self):
        """W is A or T; BsaI needs C there. No match under any resolution."""
        self.assertEqual(E.find("AAGGTCTWAA", [BsaI]), [])

    def test_a_code_that_could_supply_the_base_is_a_possible_site(self):
        hits = E.find("AAGGTCTSAA", [BsaI])       # S is C or G
        self.assertEqual(len(hits), 1)
        self.assertFalse(hits[0].certain)

    def test_an_unambiguous_site_is_certain(self):
        self.assertTrue(E.find("AAGGTCTCAA", [BsaI])[0].certain)

    def test_n_runs_produce_no_sites(self):
        """An N is unknown, not 'any base'.

        Treating it as 'any base' called every window across the construct's
        600 placeholder bases a possible site — over a thousand phantom hits
        that buried the three real ones. The N is reported as a gap instead.
        """
        self.assertEqual(E.find("N" * 100, E.TYPE_IIS), [])

    def test_a_real_site_next_to_an_n_run_is_still_found(self):
        self.assertEqual(len(E.find("N" * 20 + "GGTCTC" + "N" * 20, [BsaI])), 1)


class TestRealParts(unittest.TestCase):
    """The finding that decides which enzyme the assembly can use."""

    def _seq(self, name):
        return parts.sequence_from_genbank((FIX / f"{name}.gb").read_text())

    def test_each_rubybarley_cds_carries_a_type_iis_site(self):
        for name in ("CYP76AD1", "DODA1", "cDOPA5GT"):
            self.assertTrue(E.find(self._seq(name), E.TYPE_IIS),
                            f"{name} unexpectedly clean")

    def test_no_single_enzyme_is_blocked_by_all_three(self):
        """So the fix is domestication, not abandoning Golden Gate."""
        for e in E.TYPE_IIS:
            blocked = [n for n in ("CYP76AD1", "DODA1", "cDOPA5GT")
                       if E.find(self._seq(n), [e])]
            self.assertLess(len(blocked), 3, f"{e.name} blocked by all three")

    def test_bsai_needs_exactly_one_fix(self):
        """BsaI is the MoClo standard; only cDOPA5GT carries a site."""
        blocked = {n: E.find(self._seq(n), [BsaI])
                   for n in ("CYP76AD1", "DODA1", "cDOPA5GT")}
        self.assertEqual([n for n, v in blocked.items() if v], ["cDOPA5GT"])
        self.assertEqual(len(blocked["cDOPA5GT"]), 1)

    def test_aari_and_btgzi_are_clean_across_all_three(self):
        for ename in ("AarI", "BtgZI"):
            for n in ("CYP76AD1", "DODA1", "cDOPA5GT"):
                self.assertEqual(E.find(self._seq(n), [E.ALL[ename]]), [],
                                 f"{ename} unexpectedly cuts {n}")

    def test_the_known_ambiguity_changes_no_site(self):
        """The W at 988 of KU644144.1 creates no possible site for any enzyme."""
        poss = [s for s in E.find(self._seq("CYP76AD1")) if not s.certain]
        self.assertEqual(poss, [])


class TestAgainstREBASE(unittest.TestCase):
    """Every recognition sequence must match REBASE.

    A single mistyped site would produce a confidently clean scan, which is the
    worst failure this tool can have: it would green-light a synthesis order on
    a construct that cannot be assembled.
    """

    @classmethod
    def setUpClass(cls):
        import json
        cls.rebase = json.loads(
            (FIX / "rebase_611_sites.json").read_text())

    def test_every_enzyme_matches_rebase(self):
        for name, e in sorted(E.ALL.items()):
            with self.subTest(enzyme=name):
                listed = self.rebase.get(name)
                self.assertIsNotNone(listed, f"{name} absent from the snapshot")
                self.assertEqual(e.site, listed["site"],
                                 f"{name}: {e.site} != REBASE {listed['site']}")

    def test_every_cut_position_matches_rebase(self):
        for name, e in sorted(E.ALL.items()):
            with self.subTest(enzyme=name):
                self.assertEqual(e.cut_top, self.rebase[name]["cut_top"],
                                 f"{name}: cut_top {e.cut_top} != REBASE "
                                 f"{self.rebase[name]['cut_top']}")

    def test_type_iis_enzymes_cut_outside_their_site(self):
        """That property is what the whole domestication check rests on."""
        for e in E.TYPE_IIS:
            self.assertGreater(e.cut_top, len(e.site),
                               f"{e.name} cuts inside its own site")

    def test_non_type_iis_enzymes_cut_within_their_site(self):
        for e in E.COMMON:
            self.assertLessEqual(e.cut_top, len(e.site), e.name)

    def test_the_snapshot_covers_the_whole_library(self):
        self.assertTrue(set(self.rebase) >= set(E.ALL))

    def test_isoschizomers_share_a_site_but_differ_in_cut(self):
        """XmaI and SmaI recognise CCCGGG; only the cut differs."""
        self.assertEqual(E.ALL["XmaI"].site, E.ALL["SmaI"].site)
        self.assertNotEqual(E.ALL["XmaI"].cut_top, E.ALL["SmaI"].cut_top)


class TestResolve(unittest.TestCase):

    def test_token_expands_to_the_type_iis_set(self):
        self.assertEqual({e.name for e in E.resolve(["type_iis"])},
                         {e.name for e in E.TYPE_IIS})

    def test_unknown_name_raises_and_lists_what_is_known(self):
        with self.assertRaises(KeyError) as cm:
            E.resolve(["NotAnEnzyme"])
        self.assertIn("BsaI", str(cm.exception))

    def test_duplicates_collapse(self):
        self.assertEqual(len(E.resolve(["BsaI", "BsaI", "type_iis"])),
                         len(E.TYPE_IIS))


class TestBlocksOrdering(unittest.TestCase):
    """A declared enzyme must make the construct not order-ready."""

    def _build(self, domesticate):
        spec = assemble.load_spec(
            pathlib.Path(__file__).parent.parent / "specs" / "rubybarley_tdna1.json")
        spec = dict(spec)
        spec["domesticate"] = domesticate
        cache = {"KU644144.1": (FIX / "CYP76AD1.gb").read_text(),
                 "HQ656027.1": (FIX / "DODA1.gb").read_text(),
                 "AB182643.1": (FIX / "cDOPA5GT.gb").read_text()}
        p = {n: parts.fetch(n, s, cache) for n, s in spec["parts"].items()}
        return assemble.build(spec, p)

    def test_declaring_bsai_reports_the_one_site(self):
        a = self._build(["BsaI"])
        self.assertEqual(len(a.forbidden_sites), 1)
        self.assertEqual(a.forbidden_sites[0][0], "cDOPA5GT")

    def test_declaring_both_moclo_enzymes_reports_three(self):
        self.assertEqual(len(self._build(["BsaI", "BbsI"]).forbidden_sites), 3)

    def test_declaring_a_clean_enzyme_reports_none(self):
        self.assertEqual(self._build(["AarI"]).forbidden_sites, [])

    def test_declaring_nothing_forbids_nothing(self):
        """Which enzyme matters depends on the method; guessing would block orders."""
        spec_default = self._build([])
        self.assertEqual(spec_default.forbidden_sites, [])

    def test_sites_appear_in_the_blocker_list(self):
        text = " ".join(self._build(["BsaI"]).blockers())
        self.assertIn("BsaI", text)
        self.assertIn("domesticate", text)


if __name__ == "__main__":
    unittest.main()
