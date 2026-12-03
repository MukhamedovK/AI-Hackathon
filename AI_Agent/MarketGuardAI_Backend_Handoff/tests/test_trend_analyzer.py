import unittest
from datetime import date, timedelta
from engine.trend_analyzer import analyze_trend


def history(prices):
    start = date(2026, 1, 1)
    return [{"date": (start + timedelta(days=i)).isoformat(), "price": p}
            for i, p in enumerate(prices)]


class TrendAnalyzerTests(unittest.TestCase):
    def test_rising_trend(self):
        self.assertEqual(analyze_trend(history([100, 102, 104, 106, 110]))["overall_trend"], "rising")

    def test_falling_trend(self):
        self.assertEqual(analyze_trend(history([110, 108, 106, 103, 100]))["overall_trend"], "falling")

    def test_abrupt_change_point(self):
        result = analyze_trend(history([100, 101, 100, 125, 126]), change_threshold_pct=10)
        self.assertEqual(len(result["change_points"]), 1)
        self.assertEqual(result["change_points"][0]["direction"], "increase")

    def test_insufficient_history(self):
        self.assertEqual(analyze_trend(history([100, 101, 102]))["status"], "unknown")

    def test_invalid_rows_skipped(self):
        rows = history([100, 101, 102, 103, 104])
        rows += [{"date": "bad-date", "price": 10}, {"date": "2026-01-10", "price": -5}]
        self.assertEqual(analyze_trend(rows)["metrics"]["skipped_observations"], 2)

    def test_future_rows_excluded(self):
        result = analyze_trend(history([100, 101, 102, 103, 104, 500]), as_of="2026-01-05")
        self.assertEqual(result["metrics"]["valid_observations"], 5)
        self.assertEqual(result["metrics"]["last_price"], 104)

    def test_stable_prices(self):
        result = analyze_trend(history([100, 100.2, 100.1, 100, 100.1]))
        self.assertEqual(result["price_stability"], "unusually_stable")

    def test_invalid_window_rejected(self):
        with self.assertRaises(ValueError):
            analyze_trend(history([100, 101, 102, 103, 104]), windows=(7, 0))


if __name__ == "__main__":
    unittest.main()
