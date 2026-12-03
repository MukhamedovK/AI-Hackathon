import unittest

from engine.market_guard_engine import MarketGuardEngine


class MarketGuardEngineTests(unittest.TestCase):
    def offer(self, seller, category_id, price, item_name="Milk 1L"):
        return {
            "seller_id": seller,
            "item_id": f"listing-{seller}",
            "item_name": item_name,
            "category": "Dairy",
            "comparison_level": "A",
            "attributes": {"marketwatch_category_id": category_id},
            "price": price,
            "currency": "UZS",
            "unit": "l",
            "quantity": 1,
            "history": [],
        }

    def test_same_name_and_category_can_form_comparison_group(self):
        result = MarketGuardEngine().analyze([
            self.offer("seller-1", "category-a", 12000),
            self.offer("seller-2", "category-a", 12500),
        ])
        self.assertEqual(result["summary"]["comparison_groups_count"], 1)
        self.assertEqual(result["comparison_groups"][0]["seller_count"], 2)

    def test_same_name_in_different_categories_is_not_grouped(self):
        result = MarketGuardEngine().analyze([
            self.offer("seller-1", "category-a", 12000),
            self.offer("seller-2", "category-b", 12500),
        ])
        self.assertEqual(result["summary"]["comparison_groups_count"], 2)

    def test_branch_baseline_enables_request_local_anomaly_model(self):
        engine = MarketGuardEngine()
        offer = self.offer("seller-1", "category-a", 18000)
        offer["anomaly_features"] = {
            "price": 18000, "price_change_pct": 50,
            "regional_deviation_pct": 30, "price_volatility_pct": 1,
        }
        offer["anomaly_baseline_rows"] = [
            {"price": 12000 + i * 10, "price_change_pct": i % 3,
             "regional_deviation_pct": i % 4, "price_volatility_pct": 1}
            for i in range(15)
        ]
        prediction = engine.analyze([offer])["offers"][0]["analyses"]["anomaly"]
        self.assertTrue(prediction["is_anomaly"])
        self.assertFalse(engine.anomaly_detector)


if __name__ == "__main__":
    unittest.main()
