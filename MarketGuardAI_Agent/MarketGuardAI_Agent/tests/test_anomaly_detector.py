import unittest

from models.anomaly_detector import MarketAnomalyDetector


class AnomalyDetectorTests(unittest.TestCase):
    def setUp(self):
        self.baseline = [
            {
                "price": 10000 + (i % 7) * 40,
                "price_change_pct": (i % 5) * 0.3,
                "regional_deviation_pct": (i % 4) * 0.4,
                "price_volatility_pct": (i % 3) * 0.2,
            }
            for i in range(100)
        ]

    def test_model_can_be_trained(self):
        model = MarketAnomalyDetector().fit(self.baseline)
        self.assertTrue(model.is_fitted)

    def test_extreme_observation_is_flagged(self):
        model = MarketAnomalyDetector(contamination=0.05).fit(self.baseline)
        result = model.predict([{
            "price": 100000,
            "price_change_pct": 120,
            "regional_deviation_pct": 90,
            "price_volatility_pct": 60,
        }])
        self.assertTrue(result[0]["is_anomaly"])
        self.assertEqual(result[0]["risk_level"], "review")

    def test_typical_observation_is_not_flagged(self):
        model = MarketAnomalyDetector().fit(self.baseline)
        result = model.predict([{
            "price": 10120,
            "price_change_pct": 0.6,
            "regional_deviation_pct": 0.8,
            "price_volatility_pct": 0.2,
        }])
        self.assertFalse(result[0]["is_anomaly"])

    def test_prediction_before_training_is_rejected(self):
        model = MarketAnomalyDetector()
        with self.assertRaises(RuntimeError):
            model.predict([self.baseline[0]])

    def test_too_few_training_rows_are_rejected(self):
        model = MarketAnomalyDetector()
        with self.assertRaises(ValueError):
            model.fit(self.baseline[:5])

    def test_missing_feature_is_rejected(self):
        model = MarketAnomalyDetector().fit(self.baseline)
        with self.assertRaises(ValueError):
            model.predict([{"price": 10000}])


if __name__ == "__main__":
    unittest.main()
