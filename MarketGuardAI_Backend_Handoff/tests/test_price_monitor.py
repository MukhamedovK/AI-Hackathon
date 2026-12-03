import unittest

from engine.price_monitor import monitor_price


class PriceMonitorTests(unittest.TestCase):
    def setUp(self):
        self.history = [
            {"date": f"2026-11-{day:02d}", "price": 10000}
            for day in range(1, 11)
        ]

    def test_large_single_seller_increase_is_flagged_high(self):
        result = monitor_price(
            self.history, current_price=12500, as_of="2026-11-11"
        )
        self.assertEqual(result["risk_level"], "high")
        self.assertEqual(result["increase_pct"], 25.0)

    def test_moderate_increase_is_medium(self):
        result = monitor_price(
            self.history, current_price=11500, as_of="2026-11-11"
        )
        self.assertEqual(result["risk_level"], "medium")
        self.assertEqual(result["increase_pct"], 15.0)

    def test_small_increase_is_low(self):
        result = monitor_price(
            self.history, current_price=10500, as_of="2026-11-11"
        )
        self.assertEqual(result["risk_level"], "low")

    def test_insufficient_history_returns_unknown(self):
        result = monitor_price(
            self.history[:2], current_price=15000, as_of="2026-11-11"
        )
        self.assertEqual(result["risk_level"], "unknown")
        self.assertIsNone(result["risk_score"])

    def test_current_day_is_not_used_in_baseline(self):
        history = self.history + [
            {"date": "2026-11-11", "price": 50000}
        ]
        result = monitor_price(
            history, current_price=12000, as_of="2026-11-11"
        )
        self.assertEqual(result["baseline_price"], 10000)
        self.assertEqual(result["increase_pct"], 20.0)

    def test_invalid_current_price_is_rejected(self):
        with self.assertRaises(ValueError):
            monitor_price(self.history, current_price=0, as_of="2026-11-11")


if __name__ == "__main__":
    unittest.main()
