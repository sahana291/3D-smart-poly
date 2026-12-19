"""Tests for Open-Meteo primary, MET Norway fallback, error logging, and honest unavailable handling."""

from io import BytesIO
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from tests.security_test import _PureASGIAppClient


SAMPLE_OPEN_METEO = {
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

SAMPLE_MET_NORWAY = {
    "properties": {
        "timeseries": [
            {
                "time": "2026-12-19T14:00:00Z",
                "data": {
                    "instant": {
                        "details": {
                            "air_temperature": 26.2,
                            "relative_humidity": 58.0,
                        }
                    },
                    "next_1_hours": {
                        "summary": {"symbol_code": "partlycloudy_day"},
                        "details": {"precipitation_amount": 0.2},
                    },
                },
            },
            {
                "time": "2026-12-19T15:00:00Z",
                "data": {
                    "instant": {
                        "details": {
                            "air_temperature": 25.6,
                            "relative_humidity": 61.0,
                        }
                    },
                    "next_1_hours": {
                        "summary": {"symbol_code": "cloudy"},
                        "details": {"precipitation_amount": 0.0},
                    },
                },
            },
        ]
    }
}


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

    def test_01_honest_application_user_agent(self):
        ua = self.api._EXTERNAL_JSON_HEADERS.get("User-Agent", "")
        self.assertIn("SMARTPOLY-Greenhouse", ua)
        self.assertNotIn("Mozilla/5.0", ua)
        self.assertNotIn("Chrome/", ua)

    def test_02_open_meteo_success_and_10min_cache(self):
        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", return_value=SAMPLE_OPEN_METEO) as mock_net:
                r1 = client.get("/api/weather/current?lat=11.0168&lon=76.9558&location=Coimbatore")
                self.assertEqual(r1.status_code, 200)
                d1 = r1.json()
                self.assertEqual(d1["status"], "OK")
                self.assertEqual(d1["provider"], "Open-Meteo")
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
                self.assertEqual(d2["provider"], "Open-Meteo")
                self.assertEqual(d2["current"]["location"], "Chennai")
                self.assertEqual(mock_net.call_count, 1)

    def test_03_open_meteo_failure_falls_back_to_met_norway(self):
        def _fake_urlopen(url: str, timeout: float = 10.0):
            if "api.open-meteo.com" in url:
                raise HTTPError(url, 429, "Too Many Requests", {}, BytesIO(b""))
            if "api.met.no" in url:
                return SAMPLE_MET_NORWAY
            raise AssertionError(f"Unexpected URL: {url}")

        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", side_effect=_fake_urlopen):
                with self.assertLogs("smartpoly.api", level="WARNING") as logs:
                    r = client.get("/api/weather/current?lat=11.0168&lon=76.9558&location=Coimbatore")
                self.assertEqual(r.status_code, 200)
                d = r.json()
                self.assertEqual(d["status"], "OK")
                self.assertEqual(d["provider"], "MET Norway")
                self.assertEqual(d["current"]["temperature_c"], 26.2)
                self.assertEqual(d["current"]["humidity_pct"], 58.0)
                self.assertEqual(d["current"]["rain_mm"], 0.2)
                self.assertIsNone(d["current"]["rain_probability_pct"])
                self.assertEqual(d["current"]["condition"], "Partly cloudy")
                self.assertEqual(len(d["forecast"]), 1)
                self.assertEqual(d["forecast"][0]["temp_c"], 25.6)
                joined_logs = "\n".join(logs.output)
                self.assertIn("HTTPError(status=429)", joined_logs)
                self.assertNotIn("appid=", joined_logs)

    def test_04_both_providers_fail_returns_unavailable_never_fabricates(self):
        def _both_fail(url: str, timeout: float = 10.0):
            if "api.open-meteo.com" in url:
                raise URLError("DNS temporary failure")
            raise HTTPError(url, 503, "Service Unavailable", {}, BytesIO(b""))

        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", side_effect=_both_fail):
                with self.assertLogs("smartpoly.api", level="WARNING") as logs:
                    r = client.get("/api/weather/current?lat=11.4102&lon=76.6950&location=Nilgiris")
                self.assertEqual(r.status_code, 200)
                d = r.json()
                self.assertEqual(d["status"], "UNAVAILABLE")
                self.assertIsNone(d["current"])
                self.assertEqual(d["forecast"], [])
                self.assertIn("unavailable", d["message"].lower())
                joined_logs = "\n".join(logs.output)
                self.assertIn("URLError(DNS temporary failure)", joined_logs)
                self.assertIn("HTTPError(status=503)", joined_logs)

    def test_05_incomplete_or_invalid_provider_responses_handled_safely(self):
        # 5a: Invalid/incomplete Open-Meteo falls through to valid MET Norway
        def _incomplete_om_then_met(url: str, timeout: float = 10.0):
            if "api.open-meteo.com" in url:
                return {"current": {"temperature_2m": None}}
            return SAMPLE_MET_NORWAY

        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", side_effect=_incomplete_om_then_met):
                r1 = client.get("/api/weather/current?lat=11.0168&lon=76.9558&location=Coimbatore")
                self.assertEqual(r1.status_code, 200)
                self.assertEqual(r1.json()["provider"], "MET Norway")

        self.api._WEATHER_CACHE.clear()

        # 5b: Both return malformed / empty payloads -> UNAVAILABLE, never fabricated values
        def _both_invalid(url: str, timeout: float = 10.0):
            if "api.open-meteo.com" in url:
                return {"unexpected": "shape"}
            return {"properties": {"timeseries": [{"time": "2026-12-19T14:00:00Z", "data": {}}]}}

        with _PureASGIAppClient(self.api.app) as client:
            with patch.object(self.api, "_urlopen_json", side_effect=_both_invalid):
                r2 = client.get("/api/weather/current?lat=13.0827&lon=80.2707&location=Chennai")
                self.assertEqual(r2.status_code, 200)
                d2 = r2.json()
                self.assertEqual(d2["status"], "UNAVAILABLE")
                self.assertIsNone(d2["current"])
                self.assertEqual(d2["forecast"], [])


if __name__ == "__main__":
    unittest.main()
