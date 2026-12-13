"""Exit codes carry meaning, so a pipeline can gate on them."""
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).parent.parent
FIX = pathlib.Path(__file__).parent / "fixtures"


def run(*args):
    return subprocess.run([sys.executable, "cli.py", *args], cwd=ROOT,
                          capture_output=True, text=True)


class TestExitCodes(unittest.TestCase):

    def test_protocols_succeeds(self):
        r = run("protocols")
        self.assertEqual(r.returncode, 0)
        self.assertIn("hordeum_vulgare", r.stdout)

    def test_sourced_funnel_exits_zero(self):
        r = run("funnel", "--chassis", "hordeum_vulgare",
                "--method", "agrobacterium_immature_embryo")
        self.assertEqual(r.returncode, 0)
        self.assertIn("365", r.stdout)

    def test_refusal_exits_three(self):
        """Distinct from success AND from an error: a refusal is a real answer."""
        r = run("funnel", "--chassis", "arabidopsis_thaliana",
                "--method", "agrobacterium_floral_dip")
        self.assertEqual(r.returncode, 3)
        self.assertIn("REFUSED", r.stdout)

    def test_unknown_protocol_exits_two(self):
        r = run("funnel", "--chassis", "zea_mays", "--method", "biolistic")
        self.assertEqual(r.returncode, 2)

    def test_build_of_a_gapped_construct_exits_one(self):
        """Non-zero so CI cannot green-light ordering an incomplete construct."""
        with tempfile.TemporaryDirectory() as td:
            r = run("build", "specs/rubybarley_tdna1.json",
                    "--outdir", td, "--cache", str(FIX))
            self.assertEqual(r.returncode, 1)
            self.assertIn("NOT ORDER-READY", r.stdout)
            self.assertTrue(pathlib.Path(td, "constructC_TDNA1_RUBY.gb").exists())


if __name__ == "__main__":
    unittest.main()
