import unittest
from datetime import date, timedelta

from models.fake_discount import analyze_discount


class FakeDiscountTests(unittest.TestCase):
    def test_suspicious_discount_is_flagged(self):
        end = date(2026, 12, 2)
        history = [
            {"date": (end - timedelta(days=i)).isoformat(), "price": 11000}
            for i in range(10)
        ]
        result = analyze_discount(
            history,
            current_price=11000,
            claimed_old_price=15000,
            as_of="2026-12-02",
        )
        self.assertEqual(result["risk_level"], "high")
        self.assertGreaterEqual(result["risk_score"], 60)

    def test_real_price_drop_is_not_high_risk(self):
        history = [
            {"date": f"2026-11-{day:02d}", "price": 15000}
            for day in range(23, 29)
        ]
        result = analyze_discount(
            history,
            current_price=11000,
            claimed_old_price=15000,
            as_of="2026-12-02",
        )
        self.assertNotEqual(result["risk_level"], "high")

    def test_insufficient_history_returns_unknown(self):
        result = analyze_discount(
            [{"date": "2026-12-01", "price": 11000}],
            current_price=10000,
            claimed_old_price=15000,
            as_of="2026-12-02",
        )
        self.assertEqual(result["risk_level"], "unknown")
        self.assertIsNone(result["risk_score"])

    def test_zero_price_is_rejected(self):
        with self.assertRaises(ValueError):
            analyze_discount([], current_price=0, claimed_old_price=10000)


if __name__ == "__main__":
    unittest.main()
