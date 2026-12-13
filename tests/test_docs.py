"""The docs must not state a number the code contradicts.

This repo refuses to let a construct carry an unsourced figure; it would be
incoherent to let its own README carry one. Both literals below have already
gone stale once: the README said 22 enzymes after the library grew to 39, and
83 tests after the suite reached 87.
"""
import pathlib
import re
import unittest

from constructforge import enzymes

ROOT = pathlib.Path(__file__).parent.parent
DOCS = [ROOT / "README.md", ROOT / "GOALS.md"]


def _count_tests() -> int:
    import unittest as ut
    loader = ut.TestLoader()
    suite = loader.discover(str(ROOT / "tests"), top_level_dir=str(ROOT))
    def walk(s):
        for x in s:
            if isinstance(x, ut.TestSuite):
                yield from walk(x)
            else:
                yield x
    return sum(1 for _ in walk(suite))


class TestDocumentedCounts(unittest.TestCase):

    def test_enzyme_count_claims_are_current(self):
        n = len(enzymes.ALL)
        for doc in DOCS:
            for m in re.finditer(r"All (\d+) recognition sequences", doc.read_text()):
                self.assertEqual(int(m.group(1)), n,
                                 f"{doc.name} claims {m.group(1)} enzymes, library has {n}")

    def test_test_count_claims_are_current(self):
        n = _count_tests()
        for doc in DOCS:
            for m in re.finditer(r"(\d+) tests", doc.read_text()):
                self.assertEqual(int(m.group(1)), n,
                                 f"{doc.name} claims {m.group(1)} tests, suite has {n}")

    def test_the_regression_hash_in_the_docs_matches_the_pinned_one(self):
        from tests.test_assemble import TestRegression
        for doc in DOCS:
            for m in re.finditer(r"`?(81e95[0-9a-f]{6,})", doc.read_text()):
                self.assertTrue(TestRegression.SHA.startswith(m.group(1)),
                                f"{doc.name} quotes a hash the suite does not pin")


if __name__ == "__main__":
    unittest.main()
