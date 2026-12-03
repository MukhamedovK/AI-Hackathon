import unittest

from engine.data_normalizer import normalize_offer, normalized_price_per_unit, can_compare


class NormalizerTests(unittest.TestCase):
    def test_kg_is_converted_to_grams(self):
        offer = normalize_offer({
            "seller_id": "shop-1",
            "item_name": "Sugar",
            "category": "Food",
            "comparison_level": "A",
            "price": 12000,
            "unit": "kg",
            "quantity": 1,
        })
        self.assertEqual(offer.normalized_unit, "g")
        self.assertAlmostEqual(normalized_price_per_unit(offer), 12)

    def test_same_level_a_item_can_be_compared(self):
        data = {
            "item_name": "Milk 1L", "category": "Food",
            "comparison_level": "A", "unit": "l",
            "quantity": 1, "attributes": {"brand": "Example"},
        }
        a = normalize_offer({"seller_id": "s1", "price": 11000, **data})
        b = normalize_offer({"seller_id": "s2", "price": 11500, **data})
        self.assertTrue(can_compare(a, b))

    def test_level_d_is_not_automatically_comparable(self):
        data = {
            "item_name": "Apartment repair", "category": "Repair",
            "comparison_level": "D", "unit": "m2", "quantity": 50,
        }
        a = normalize_offer({"seller_id": "s1", "price": 1000000, **data})
        b = normalize_offer({"seller_id": "s2", "price": 1200000, **data})
        self.assertFalse(can_compare(a, b))


if __name__ == "__main__":
    unittest.main()
