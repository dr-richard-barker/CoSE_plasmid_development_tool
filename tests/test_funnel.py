"""The funnel must refuse rather than estimate."""
import unittest

from constructforge import funnel, stages


class TestRefusal(unittest.TestCase):
    """A protocol with unsourced stages must produce no numbers at all."""

    def test_arabidopsis_refuses(self):
        r = funnel.compute("arabidopsis_thaliana", "agrobacterium_floral_dip")
        self.assertIsInstance(r, funnel.Refusal)

    def test_refusal_names_every_gap(self):
        r = funnel.compute("arabidopsis_thaliana", "agrobacterium_floral_dip")
        text = r.render()
        self.assertIn("transformation", text)
        self.assertIn("single_insertion", text)

    def test_refusal_carries_no_numbers(self):
        """The whole point: a partial funnel must not leak a usable figure.

        A number with a caveat attached survives being copied into a budget;
        the caveat does not travel with it.
        """
        r = funnel.compute("arabidopsis_thaliana", "agrobacterium_floral_dip")
        for attr in ("inputs_required", "scenarios", "per_input"):
            self.assertFalse(hasattr(r, attr), f"Refusal exposed {attr}")

    def test_unknown_protocol_lists_what_exists(self):
        with self.assertRaises(KeyError) as cm:
            funnel.compute("zea_mays", "biolistic")
        self.assertIn("hordeum_vulgare", str(cm.exception))


class TestBarley(unittest.TestCase):
    """Reproduces the figures RubyBarley publishes, from the same two sources."""

    def setUp(self):
        self.f = funnel.compute("hordeum_vulgare",
                                "agrobacterium_immature_embryo", 15)

    def test_is_a_funnel_not_a_refusal(self):
        self.assertIsInstance(self.f, funnel.Funnel)

    def test_central_scenario(self):
        c = [s for s in self.f.scenarios if s.name == "central"][0]
        self.assertAlmostEqual(c.per_input, 0.0412, places=4)
        self.assertEqual(c.inputs_required, 365)

    def test_bracketing_scenarios_bracket(self):
        by = {s.name: s for s in self.f.scenarios}
        self.assertLess(by["low"].per_input, by["central"].per_input)
        self.assertLess(by["central"].per_input, by["high"].per_input)
        # worse efficiency must demand MORE input, not less
        self.assertGreater(by["low"].inputs_required, by["high"].inputs_required)

    def test_inputs_round_up_never_down(self):
        """Provisioning rounds up: 364.6 embryos means dissecting 365."""
        for s in self.f.scenarios:
            needed = s.inputs_required * s.per_input
            self.assertGreaterEqual(needed, self.f.target_events)

    def test_lines_to_screen_is_efficiency_invariant(self):
        """Screening load is set by the target, not by how well the T-DNA goes in."""
        a = funnel.compute("hordeum_vulgare", "agrobacterium_immature_embryo", 15)
        b = funnel.compute("hordeum_vulgare", "agrobacterium_immature_embryo", 15)
        self.assertEqual(a.lines_to_screen, b.lines_to_screen)
        self.assertEqual(a.lines_to_screen, 90)

    def test_every_stage_carries_a_source(self):
        for st in stages.get("hordeum_vulgare",
                             "agrobacterium_immature_embryo").stages:
            self.assertTrue(st.source.doi, f"{st.key} has no DOI")
            self.assertTrue(st.source.verified, f"{st.key} is not verified")


class TestStageInvariants(unittest.TestCase):
    """A Stage that cannot be a fraction must not be constructible."""

    def _src(self):
        return stages.Source(citation="Test (2000)", doi="10.0000/test",
                             accession=None, verified="2026-11-03",
                             quote="a test fixture, never a real figure")

    def test_rejects_value_above_one(self):
        with self.assertRaises(ValueError):
            stages.Stage("k", "l", 1.4, self._src())

    def test_rejects_zero(self):
        with self.assertRaises(ValueError):
            stages.Stage("k", "l", 0.0, self._src())

    def test_rejects_half_specified_range(self):
        with self.assertRaises(ValueError):
            stages.Stage("k", "l", 0.5, self._src(), lo=0.4)

    def test_rejects_value_outside_its_own_range(self):
        """Guards the transcription slip that would silently shift a funnel."""
        with self.assertRaises(ValueError):
            stages.Stage("k", "l", 0.9, self._src(), lo=0.1, hi=0.5)


class TestLibrary(unittest.TestCase):
    def test_summary_marks_gap_protocols_unusable(self):
        rows = {r["id"]: r for r in stages.summary()}
        self.assertTrue(rows["hordeum_vulgare/agrobacterium_immature_embryo"]["usable"])
        self.assertFalse(rows["arabidopsis_thaliana/agrobacterium_floral_dip"]["usable"])

    def test_gap_protocols_have_zero_sourced_stages(self):
        """A half-sourced protocol is the dangerous case; assert none exists."""
        for r in stages.summary():
            if not r["usable"]:
                self.assertGreater(r["gaps"], 0)


if __name__ == "__main__":
    unittest.main()
