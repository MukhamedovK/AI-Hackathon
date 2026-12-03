import unittest

from engine.coordination_detector import detect_coordination


class CoordinationDetectorTests(unittest.TestCase):
    def setUp(self):
        self.events = [
            {"seller_id": "s1", "item_id": "milk_1l", "date": "2026-11-10",
             "previous_price": 10000, "current_price": 11000},
            {"seller_id": "s2", "item_id": "milk_1l", "date": "2026-11-11",
             "previous_price": 10000, "current_price": 10800},
            {"seller_id": "s3", "item_id": "milk_1l", "date": "2026-11-12",
             "previous_price": 10000, "current_price": 10700},
        ]

    def test_three_sellers_increase_close_together(self):
        result = detect_coordination(self.events)
        self.assertEqual(result["signal_count"], 1)
        self.assertEqual(result["signals"][0]["seller_count"], 3)

    def test_two_sellers_are_not_enough(self):
        result = detect_coordination(self.events[:2])
        self.assertEqual(result["signal_count"], 0)

    def test_changes_too_far_apart_are_not_grouped(self):
        events = [
            self.events[0],
            self.events[1],
            {**self.events[2], "date": "2026-11-15"},
        ]
        result = detect_coordination(events)
        self.assertEqual(result["signal_count"], 0)

    def test_different_items_are_not_compared(self):
        events = [
            self.events[0],
            {**self.events[1], "item_id": "different_milk"},
            self.events[2],
        ]
        result = detect_coordination(events)
        self.assertEqual(result["signal_count"], 0)

    def test_small_increases_are_ignored(self):
        events = [
            {**event, "current_price": 10400}
            for event in self.events
        ]
        result = detect_coordination(events)
        self.assertEqual(result["signal_count"], 0)

    def test_invalid_events_are_counted_as_skipped(self):
        result = detect_coordination([{"seller_id": "s1"}])
        self.assertEqual(result["skipped_events"], 1)
        self.assertEqual(result["signal_count"], 0)


if __name__ == "__main__":
    unittest.main()
