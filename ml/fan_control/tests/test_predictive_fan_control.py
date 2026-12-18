"""
Comprehensive tests for the SMARTPOLY Multi-Parameter Predictive Fan Control
system (dataset, 4-feature RF, missing/invalid sensors, safety hysteresis, API,
history deduplication, and hardware endpoint auth).
Runs cleanly inside .venv (as well as Python 3.14 with sklearn).
"""

import csv
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[3]
FAN_ML_DIR = REPO_ROOT / "ml" / "fan_control"
TESTS_DIR = REPO_ROOT / "tests"
BACKEND_DIR = REPO_ROOT / "backend"
for p in (str(REPO_ROOT), str(FAN_ML_DIR), str(TESTS_DIR), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from ml.fan_control.feature_config import CORE_FEATURES, DATASET_TYPE, MODEL_VERSION  # noqa: E402
from ml.fan_control.predict import deterministic_fan_safety_fallback, predict_fan_state  # noqa: E402


class TestPredictiveFanControl(unittest.TestCase):
    def test_1_dataset_and_artifacts_exist_and_valid(self):
        csv_path = FAN_ML_DIR / "dataset" / "synthetic_fan_dataset.csv"
        self.assertTrue(csv_path.exists())
        self.assertTrue((FAN_ML_DIR / "models" / "random_forest_fan_model.joblib").exists())
        self.assertTrue((FAN_ML_DIR / "models" / "random_forest_fan_trees.json").exists())
        self.assertTrue((FAN_ML_DIR / "evaluation_report.md").exists())
        self.assertTrue((FAN_ML_DIR / "feature_importance_report.md").exists())

        with csv_path.open("r", encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))

        self.assertGreaterEqual(len(rows), 1000)
        for col in CORE_FEATURES + ["fan_status", "dataset_type"]:
            self.assertTrue(all(str(r.get(col, "")).strip() != "" for r in rows), f"Missing {col}")
        self.assertTrue(all(r["dataset_type"] == DATASET_TYPE for r in rows))
        labels = {r["fan_status"] for r in rows}
        self.assertEqual(labels, {"ON", "OFF"})

    def test_2_four_features_jointly_drive_predictions_not_temp_alone(self):
        # Same temperature (29.8 C inside deadband), varying humidity + soil + light
        humid_bright = predict_fan_state(
            {"temperature": 29.8, "humidity": 82.0, "soil_moisture": 55.0, "light_intensity": 19500.0},
            prev_fan_status="OFF",
        )
        cool_dry_shade = predict_fan_state(
            {"temperature": 29.8, "humidity": 52.0, "soil_moisture": 60.0, "light_intensity": 4200.0},
            prev_fan_status="OFF",
        )
        self.assertEqual(humid_bright["status"], "success")
        self.assertEqual(cool_dry_shade["status"], "success")
        self.assertEqual(humid_bright["features_used"], CORE_FEATURES)
        self.assertEqual(humid_bright["prediction"], "ON")
        self.assertEqual(cool_dry_shade["prediction"], "OFF")

    def test_3_and_4_missing_or_invalid_sensors_withhold_prediction(self):
        base = {"temperature": 30.0, "humidity": 65.0, "soil_moisture": 50.0, "light_intensity": 8000.0}
        for missing_key in CORE_FEATURES:
            bad = dict(base, **{missing_key: None})
            out = predict_fan_state(bad)
            self.assertEqual(out["status"], "unavailable")
            self.assertEqual(out["prediction"], "UNAVAILABLE")
            self.assertIsNone(out["confidence"])
            self.assertEqual(out["sensor_availability"][missing_key], "UNAVAILABLE")

        invalid_hum = predict_fan_state(dict(base, humidity=145.0))
        self.assertEqual(invalid_hum["status"], "unavailable")
        self.assertEqual(invalid_hum["sensor_availability"]["humidity"], "INVALID")

        invalid_light = predict_fan_state(dict(base, light_intensity=-50.0))
        self.assertEqual(invalid_light["status"], "unavailable")
        self.assertEqual(invalid_light["sensor_availability"]["light_intensity"], "INVALID")

    def test_5_deterministic_fan_safety_preserved(self):
        self.assertEqual(deterministic_fan_safety_fallback(32.0, "OFF")["fan_status"], "ON")
        self.assertEqual(deterministic_fan_safety_fallback(28.0, "ON")["fan_status"], "OFF")
        self.assertEqual(deterministic_fan_safety_fallback(30.0, "ON")["fan_status"], "ON")
        self.assertEqual(deterministic_fan_safety_fallback(30.0, "OFF")["fan_status"], "OFF")

    def test_6_fastapi_predict_latest_hardware_and_db_dedup(self):
        from security_test import _PureASGIAppClient  # noqa: E402

        orig = {k: os.environ.get(k) for k in (
            "SMARTPOLY_DB_PATH", "SMARTPOLY_ENV", "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR",
            "DATABASE_URL", "SMARTPOLY_DEVICE_TOKEN", "SMARTPOLY_WRITE_RATE_LIMIT"
        )}
        with tempfile.TemporaryDirectory() as tmpdir:
            os.environ["SMARTPOLY_DB_PATH"] = str(Path(tmpdir) / "test_fan_api.db")
            os.environ["SMARTPOLY_ENV"] = "development"
            os.environ["SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR"] = "false"
            os.environ["SMARTPOLY_DEVICE_TOKEN"] = "test-device-secret-token-123456"
            os.environ["SMARTPOLY_WRITE_RATE_LIMIT"] = "30"
            os.environ.pop("DATABASE_URL", None)

            try:
                import database as db_mod  # noqa: E402
                import api as api_mod  # noqa: E402

                importlib.reload(db_mod)
                db_mod.create_table()
                db_mod.insert_sensor_data(
                    {"node_id": "ZONE_01", "temperature": 30.2, "humidity": 78.0, "light": 18500, "soil_moisture": 55.0, "fan_status": "OFF"}
                )
                importlib.reload(api_mod)

                with _PureASGIAppClient(api_mod.app) as client:
                    # 1. POST /api/fan-control/predict distinguishes prediction ("ON") vs actual ("OFF")
                    r1 = client.post(
                        "/api/fan-control/predict",
                        json={"temperature": 30.2, "humidity": 78.0, "soil_moisture": 55.0, "light_intensity": 18500.0},
                    )
                    self.assertEqual(r1.status_code, 200)
                    d1 = r1.json()
                    self.assertEqual(d1["status"], "success")
                    self.assertEqual(d1["model"], "Random Forest")
                    self.assertEqual(d1["model_type"], "EXPERIMENTAL_SYNTHETIC_DATA")
                    self.assertEqual(d1["prediction"], "ON")
                    self.assertEqual(d1["actual_fan_status"], "OFF")
                    self.assertTrue(d1["pending_command"])
                    self.assertFalse(d1["relay_confirmed"])
                    self.assertEqual(d1["features_used"], CORE_FEATURES)
                    self.assertNotIn("\\", json.dumps(d1))

                    # 2. Deduplication check: identical consecutive POST must not duplicate DB history row
                    r2 = client.post(
                        "/api/fan-control/predict",
                        json={"temperature": 30.2, "humidity": 78.0, "soil_moisture": 55.0, "light_intensity": 18500.0},
                    )
                    self.assertEqual(r2.status_code, 200)
                    hist = db_mod.get_recent_fan_predictions(limit=10)
                    self.assertEqual(len(hist), 1)
                    self.assertEqual(hist[0]["model_version"], MODEL_VERSION)

                    # 3. Security checks: reject out-of-range (422) and unexpected extra keys (422)
                    bad_range = client.post(
                        "/api/fan-control/predict",
                        json={"temperature": 30.0, "humidity": 150.0, "soil_moisture": 50.0, "light_intensity": 5000.0},
                    )
                    self.assertEqual(bad_range.status_code, 422)

                    bad_extra = client.post(
                        "/api/fan-control/predict",
                        json={"temperature": 30.0, "humidity": 65.0, "soil_moisture": 50.0, "light_intensity": 5000.0, "admin": True},
                    )
                    self.assertEqual(bad_extra.status_code, 422)

                    # 4. Missing sensor in JSON returns unavailable without crash
                    miss_res = client.post(
                        "/api/fan-control/predict",
                        json={"temperature": 30.0, "humidity": 65.0, "soil_moisture": 50.0, "light_intensity": None},
                    )
                    self.assertEqual(miss_res.status_code, 200)
                    self.assertEqual(miss_res.json()["status"], "unavailable")
                    self.assertEqual(miss_res.json()["prediction"], "UNAVAILABLE")

                    # 5. GET /api/fan-control/latest returns latest + history
                    latest_res = client.get("/api/fan-control/latest")
                    self.assertEqual(latest_res.status_code, 200)
                    self.assertEqual(latest_res.json()["prediction"], "ON")
                    self.assertEqual(len(latest_res.json()["history"]), 1)

                    # 6. Hardware ingest requires valid X-Device-Token
                    unauth_hw = client.post(
                        "/api/fan-control/hardware",
                        json={"node_id": "ESP8266_01", "temperature": 33.1, "humidity": 68.0, "soil_moisture": 44.0, "light_intensity": 12000.0, "actual_fan_status": "ON"},
                    )
                    self.assertEqual(unauth_hw.status_code, 401)

                    auth_hw = client.post(
                        "/api/fan-control/hardware",
                        headers={"X-Device-Token": "test-device-secret-token-123456"},
                        json={"node_id": "ESP8266_01", "temperature": 33.1, "humidity": 68.0, "soil_moisture": 44.0, "light_intensity": 12000.0, "actual_fan_status": "ON"},
                    )
                    self.assertEqual(auth_hw.status_code, 200)
                    hw_json = auth_hw.json()
                    self.assertEqual(hw_json["actual_fan_status"], "ON")
                    self.assertEqual(hw_json["recommended_relay_status"], "ON")
                    self.assertTrue(hw_json["relay_confirmed"])
            finally:
                for k, v in orig.items():
                    if v is None:
                        os.environ.pop(k, None)
                    else:
                        os.environ[k] = v


if __name__ == "__main__":
    unittest.main(verbosity=2)
