"""Tests for Open-Meteo /api/weather/current parsing, caching, and honest unavailable fallback."""

import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import URLError

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from tests.security_test import _PureASGIAppClient


class TestWeatherEndpoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        cls._tmp_db.close()
        os.environ["SMARTPOLY_DB_PATH"] = cls._tmp_db.name
        os.environ["SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR"] = "false"

        import database
        import api

        database.create_table()
        cls.api = api

    @classmethod
    def tearDownClass(cls):
        try:
            os.unlink(cls._tmp_db.name)
        except OSError:
            pass

    def setUp(self):
        self.api._WEATHER_CACHE.clear()
        os.environ.pop("SMARTPOLY_WEATHER_API_KEY", None)

    def test_01_open_meteo_success_and_10min_cache(self):
        sample_om = {
            "current": {
                "time": "2026-12-19T14:15",
                "temperature_2m": 29.4,
                "relative_humidity_2m": 64,
                "rain": 0.4,
                "precipitation": 0.4,
                "weather_code": 61,
            },
            "hourly": {
                "time": ["2026-12-19T13:00", "2026-12-19T14:00", "2026-12-19T15:00"],
                "temperature_2m": [28.9, 29.4, 29.0],
                "relative_humidity_2m": [62, 64, 66],
                "precipitation_probability": [20, 75, 50],
            },
        }
        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", return_value=sample_om) as mock_net:
                r1 = client.get("/api/weather/current?lat=11.0168&lon=76.9558&location=Coimbatore")
                self.assertEqual(r1.status_code, 200)
                d1 = r1.json()
                self.assertEqual(d1["status"], "OK")
                self.assertEqual(d1["current"]["temperature_c"], 29.4)
                self.assertEqual(d1["current"]["humidity_pct"], 64)
                self.assertEqual(d1["current"]["rain_mm"], 0.4)
                self.assertEqual(d1["current"]["rain_probability_pct"], 75)
                self.assertEqual(d1["current"]["condition"], "Slight rain")
                self.assertFalse(d1["cached"])

                # Second call inside TTL must use cache without hitting Open-Meteo again
                r2 = client.get("/api/weather/current?lat=11.0168&lon=76.9558&location=Chennai")
                self.assertEqual(r2.status_code, 200)
                d2 = r2.json()
                self.assertTrue(d2["cached"])
                self.assertEqual(d2["current"]["location"], "Chennai")
                self.assertEqual(mock_net.call_count, 1)

    def test_02_open_meteo_unavailable_never_fabricates(self):
        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", side_effect=URLError("timeout")):
                r = client.get("/api/weather/current?lat=11.4102&lon=76.6950&location=Nilgiris")
                self.assertEqual(r.status_code, 200)
                d = r.json()
                self.assertEqual(d["status"], "UNAVAILABLE")
                self.assertIsNone(d["current"])
                self.assertIn("unavailable", d["message"].lower())


if __name__ == "__main__":
    unittest.main()
