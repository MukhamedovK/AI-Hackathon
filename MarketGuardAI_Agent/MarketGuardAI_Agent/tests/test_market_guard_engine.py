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


if __name__ == "__main__":
    unittest.main()
