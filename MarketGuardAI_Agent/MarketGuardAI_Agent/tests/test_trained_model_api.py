import os
import unittest
from fastapi.testclient import TestClient
from api.app import app

class TrainedModelApiTests(unittest.TestCase):
    def setUp(self):
        self.key = "test-marketguard-secret-key-32-chars-minimum"
        os.environ["MARKETGUARD_API_KEY"] = self.key
        self.client = TestClient(app)

    def test_daily_history_scores(self):
        response = self.client.post("/analyze/daily-history", headers={"x-marketguard-key": self.key}, json={"rows": [
            {"product":"Rice", "date":"2026-12-01", "n":12, "min":16710, "max":19200, "avg":17853},
            {"product":"Rice", "date":"2026-12-02", "n":12, "min":17410, "max":24160, "avg":18943}
        ]})
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(len(body["results"]), 2)
        self.assertIn(body["results"][0]["risk_signal"], ["normal", "review"])

    def test_daily_history_requires_auth(self):
        response = self.client.post("/analyze/daily-history", json={"rows": [{"product":"Rice", "date":"2026-12-01", "n":1, "min":10, "max":10, "avg":10}]})
        self.assertEqual(response.status_code, 401)

if __name__ == "__main__":
    unittest.main()
