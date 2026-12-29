import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory


class CategoryScoreTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.notebook = root / "notebook.csv"
        self.modal = root / "modal.csv"
        self.categories = root / "categories.json"
        self.categories.write_text('[{"name":"Housing"},{"name":"Transit"}]')

    def run_comparison(self, left, right):
        for path, score in [(self.notebook, left), (self.modal, right)]:
            path.write_text(
                "subject_term,Housing,Transit,max_val,max_cat\n"
                f"bus,{score},0.9,0.9,Transit\n"
            )
        script = Path(__file__).with_name("compare_outputs.py")
        result = subprocess.run(
            [sys.executable, script, self.notebook, self.modal, self.categories, "--tol", "0.01"],
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.stderr, "")
        return result

    def test_invalid_scores_on_either_side(self):
        for left, right in [
            ("", "0.1"), ("", "nan"), ("", ""), ("  ", "0"),
            ("NaN", "0.3"), ("inf", "0.3"), ("-inf", "0.3"),
            ("inf", "inf"), ("-inf", "-inf"),
        ]:
            for a, b in {(left, right), (right, left)}:
                with self.subTest(notebook=a, modal=b):
                    result = self.run_comparison(a, b)
                    self.assertEqual(result.returncode, 1, result.stdout)
                    self.assertRegex(result.stdout, r"Category violations:\s+1\b")
                    self.assertNotIn("All checks passed", result.stdout)
                    scores = [f"{float(s):.6f}" if s.strip() else "missing" for s in (a, b)]
                    self.assertIn(["bus", "Housing", *scores, "N/A"],
                                  [line.split() for line in result.stdout.splitlines()])

    def test_finite_scores_within_or_at_tolerance(self):
        for a, b in [("0.30", "0.30"), ("0.30", "0.305"), ("0", "0.01")]:
            with self.subTest(notebook=a, modal=b):
                result = self.run_comparison(a, b)
                self.assertEqual(result.returncode, 0, result.stdout)
                self.assertIn("All checks passed", result.stdout)

    def test_finite_scores_outside_tolerance(self):
        for a, b in [("0.30", "0.35"), ("0.35", "0.30")]:
            with self.subTest(notebook=a, modal=b):
                result = self.run_comparison(a, b)
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertRegex(result.stdout, r"Category violations:\s+1\b")
                self.assertIn("0.050000", result.stdout)
