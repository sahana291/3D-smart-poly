"""
Verification tests for SMARTPOLY Research-Only Baseline, Advisory Endpoint,
Calibration Boundaries, Fan Hysteresis Safety, and Future Real Data Schema.
Runs natively inside the project's .venv (no scikit-learn/pandas/joblib needed).
"""

import csv
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[2]
ML_DIR = REPO_ROOT / "ml"
TESTS_DIR = REPO_ROOT / "tests"
for p in (str(ML_DIR), str(TESTS_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from calibration import (  # noqa: E402
    CalibrationNotAvailableError,
    CalibrationPoint,
    FC28CalibrationProfile,
    assess_soil_moisture_input,
    build_calibration_template_json,
    fc28_adc_to_swc_pct,
)
from field_schema import (  # noqa: E402
    FIELD_COLUMNS,
    FIELD_SCHEMA_JSON,
    FIELD_TEMPLATE_CSV,
    validate_field_observation_row,
)
from predict import predict_tulsi_state  # noqa: E402
from preprocess import assess_training_feasibility, load_research_records  # noqa: E402
from research_advisory import (  # noqa: E402
    enforce_fan_safety_hysteresis,
    evaluate_tulsi_research_advisory,
)


class TestSmartpolyResearchOnlyBaseline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = load_research_records()
        cls.feasibility = assess_training_feasibility(cls.records)
        cls.report_text = (ML_DIR / "evaluation_report.md").read_text(encoding="utf-8")

    # --- 1. Research-only dataset & removal of synthetic RF pkls ---
    def test_dataset_retains_only_11_genuine_published_records(self):
        csv_path = ML_DIR / "data" / "tulsi_environmental_dataset.csv"
        with csv_path.open("r", encoding="utf-8", newline="") as handle:
            all_rows = list(csv.DictReader(handle))

        self.assertEqual(len(all_rows), 11)
        self.assertTrue(all(r["record_source"] == "published_literature_anchor" for r in all_rows))
        self.assertFalse(any("SYN_" in r["episode_id"] or "TNAU" in r["episode_id"] for r in all_rows))

        walters = [r for r in self.records if r["episode_id"].startswith("LIT_WALTERS_")]
        pfal = [r for r in self.records if r["episode_id"].startswith("LIT_CHUTIMANUKUL_")]
        toth = [r for r in self.records if r["episode_id"].startswith("LIT_TOTH_")]
        self.assertEqual(len(walters), 5)
        self.assertEqual(len(pfal), 3)
        self.assertEqual(len(toth), 3)

        # Unmeasured targets remain None and PPFD stays separate from lux
        for r in walters + pfal:
            self.assertIsNone(r["water_stress_risk"] or None)
            self.assertIsNone(r["light_stress_risk"] or None)
            self.assertIsNone(r["overall_plant_stress"] or None)
            self.assertIsNotNone(r["light_ppfd_umol_m2_s"])
            self.assertIsNone(r["light_intensity_lux"])

        # Gravimetric % SWC/FC stays separate from FC-28 soil_moisture_pct
        for r in toth:
            self.assertIsNone(r["soil_moisture_pct"])
            self.assertIn(r["gravimetric_swc_pct"], (70.0, 50.0, 30.0))
            self.assertEqual(r["soil_measurement_basis"], "gravimetric_SWC_FC_pct")

    def test_synthetic_pkl_models_removed_and_training_refused(self):
        self.assertFalse((ML_DIR / "models" / "tulsi_stress_model.pkl").exists())
        self.assertFalse((ML_DIR / "models" / "fan_automation_model.pkl").exists())
        self.assertFalse(self.feasibility["ml_training_feasible"])
        self.assertEqual(self.feasibility["complete_4_modality_rows"], 0)
        self.assertIn("TRAINING STATUS: DISABLED", self.report_text)

    # --- 2. Research advisory tagging & UNAVAILABLE enforcement ---
    def test_simulation_tagging_and_unavailable_sensors(self):
        out = evaluate_tulsi_research_advisory(
            temperature_c=29.5,
            humidity_pct=68.0,
            soil_moisture_pct=55.0,
            light_intensity_lux=1800.0,
            mode="SIMULATION",
            fan_status="OFF",
        )
        self.assertEqual(out["advisory_status"], "PRELIMINARY / SIMULATION")
        self.assertEqual(out["biological_validation_status"], "NOT_BIOLOGICALLY_VALIDATED")
        self.assertTrue(out["is_simulated_telemetry"])
        self.assertEqual(out["assessments"]["heat_stress"]["status"], "PRELIMINARY / SIMULATION")
        self.assertEqual(out["assessments"]["heat_stress"]["risk_level"], "Normal")
        self.assertEqual(out["assessments"]["water_stress"]["risk_level"], "Normal")
        self.assertEqual(out["assessments"]["light_stress"]["risk_level"], "Moderate")
        self.assertEqual(out["assessments"]["overall_plant_stress"]["risk_level"], "Moderate")
        self.assertIsNotNone(out["stress_score"])
        self.assertGreaterEqual(out["stress_score"], 34)
        self.assertLessEqual(out["stress_score"], 66)

        # Missing simulated sensor input still enforces UNAVAILABLE and None score
        sim_missing_lux = evaluate_tulsi_research_advisory(
            temperature_c=29.5,
            soil_moisture_pct=55.0,
            light_intensity_lux=None,
            mode="SIMULATION",
        )
        self.assertEqual(sim_missing_lux["assessments"]["light_stress"]["risk_level"], "UNAVAILABLE")
        self.assertEqual(sim_missing_lux["assessments"]["overall_plant_stress"]["risk_level"], "UNAVAILABLE")
        self.assertIsNone(sim_missing_lux["stress_score"])

        # Detached BH1750 in HARDWARE mode still returns UNAVAILABLE
        hw_missing_bh = predict_tulsi_state(
            temperature_c=35.5,
            humidity_pct=45.0,
            soil_moisture_pct=40.0,
            light_intensity_lux=None,
            bh1750_attached=False,
            mode="HARDWARE",
        )
        self.assertEqual(hw_missing_bh["advisory_status"], "PRELIMINARY / UNVALIDATED_RESEARCH_REFERENCE")
        self.assertEqual(hw_missing_bh["assessments"]["heat_stress"]["risk_level"], "High")
        self.assertEqual(hw_missing_bh["assessments"]["light_stress"]["risk_level"], "UNAVAILABLE")
        self.assertEqual(hw_missing_bh["assessments"]["water_stress"]["risk_level"], "UNAVAILABLE")

    # --- 3. Calibration boundaries ---
    def test_fc28_calibration_boundary_and_protocol(self):
        tmpl = json.loads(build_calibration_template_json())
        self.assertFalse(tmpl["is_calibrated"])

        with self.assertRaises(CalibrationNotAvailableError):
            fc28_adc_to_swc_pct(500.0, FC28CalibrationProfile(is_calibrated=False))

        uncal = assess_soil_moisture_input(soil_moisture_pct=50.0)
        self.assertFalse(uncal["is_calibrated"])
        self.assertFalse(uncal["equivalent_to_gravimetric_swc"])

        cal_profile = FC28CalibrationProfile(
            substrate_description="Test SMARTPOLY pot mix",
            is_calibrated=True,
            points=[
                CalibrationPoint(fc28_adc=820.0, gravimetric_swc_pct=30.0),
                CalibrationPoint(fc28_adc=600.0, gravimetric_swc_pct=50.0),
                CalibrationPoint(fc28_adc=380.0, gravimetric_swc_pct=70.0),
            ],
        )
        res = evaluate_tulsi_research_advisory(
            temperature_c=27.0,
            fc28_raw_adc=820.0,
            soil_calibration_profile=cal_profile,
            mode="HARDWARE",
        )
        self.assertEqual(res["assessments"]["water_stress"]["risk_level"], "High")
        self.assertEqual(res["assessments"]["water_stress"]["calibrated_swc_pct"], 30.0)

    # --- 4. Fan safety hysteresis ---
    def test_fan_safety_hysteresis(self):
        self.assertEqual(enforce_fan_safety_hysteresis(32.0, "OFF")[0], "ON")
        self.assertEqual(enforce_fan_safety_hysteresis(28.0, "ON")[0], "OFF")
        self.assertEqual(enforce_fan_safety_hysteresis(30.0, "ON")[0], "ON")
        self.assertEqual(enforce_fan_safety_hysteresis(30.0, "OFF")[0], "OFF")

    # --- 5. Future genuine data schema & empty CSV ---
    def test_future_field_observation_schema_and_template(self):
        self.assertTrue(FIELD_TEMPLATE_CSV.exists())
        self.assertTrue(FIELD_SCHEMA_JSON.exists())
        with FIELD_TEMPLATE_CSV.open("r", encoding="utf-8", newline="") as handle:
            rows = list(csv.reader(handle))
        self.assertEqual(len(rows), 1, "Template CSV must be header-only (empty)")
        self.assertEqual(rows[0], FIELD_COLUMNS)

        valid_row = {
            "observation_id": "OBS-001",
            "plant_id": "TULSI-1",
            "recorded_at_utc": "2026-12-17T10:00:00+00:00",
            "data_origin": "ESP8266_HARDWARE_VERIFIED",
            "temperature_c": 29.2,
            "humidity_pct": 64.5,
            "soil_moisture_adc": 520,
            "soil_moisture_calibrated_swc_pct": "",
            "calibration_profile_id": "",
            "light_intensity_lux": "",
            "bh1750_attached": False,
            "fan_status": "OFF",
            "plant_height_cm": 14.5,
            "leaf_count": 28,
            "growth_stage": 2,
            "wilting_score_0_3": 0,
            "leaf_chlorosis_score_0_3": 0,
            "stem_turgor_status": "firm",
            "observed_stress_label": "Normal",
            "stress_notes": "Healthy leaves",
            "observer_id": "researcher_1",
        }
        self.assertEqual(validate_field_observation_row(valid_row), [])

        # Simulation rows and inconsistent sensor claims must fail validation
        sim_bad = dict(valid_row, data_origin="SIMULATION")
        self.assertTrue(len(validate_field_observation_row(sim_bad)) > 0)

        bh_bad = dict(valid_row, bh1750_attached=False, light_intensity_lux=1200.0)
        self.assertTrue(len(validate_field_observation_row(bh_bad)) > 0)

        swc_bad = dict(valid_row, soil_moisture_calibrated_swc_pct=62.0, calibration_profile_id="")
        self.assertTrue(len(validate_field_observation_row(swc_bad)) > 0)

    # --- 6. Optional FastAPI GET /api/advisory/tulsi endpoint ---
    def test_fastapi_advisory_endpoint_preserves_security_and_tags(self):
        from security_test import _PureASGIAppClient  # noqa: E402

        orig_db = os.environ.get("SMARTPOLY_DB_PATH")
        orig_env = os.environ.get("SMARTPOLY_ENV")
        orig_sim = os.environ.get("SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR")
        orig_url = os.environ.get("DATABASE_URL")

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_db = str(Path(tmpdir) / "test_advisory.db")
            os.environ["SMARTPOLY_DB_PATH"] = tmp_db
            os.environ["SMARTPOLY_ENV"] = "development"
            os.environ["SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR"] = "false"
            os.environ.pop("DATABASE_URL", None)

            try:
                import database as db_mod  # noqa: E402
                import api as api_mod  # noqa: E402

                importlib.reload(db_mod)
                db_mod.create_table()
                db_mod.insert_sensor_data(
                    {
                        "node_id": "ZONE_01",
                        "temperature": 32.5,
                        "humidity": 62.0,
                        "light": None,
                        "soil_moisture": 48.0,
                        "fan_status": "ON",
                    }
                )
                db_mod.set_system_metadata("SIMULATION", "sensor_simulator.py")
                importlib.reload(api_mod)

                with _PureASGIAppClient(api_mod.app) as client:
                    res = client.get("/api/advisory/tulsi")
                    self.assertEqual(res.status_code, 200)
                    data = res.json()
                    self.assertEqual(data["advisory_status"], "PRELIMINARY / SIMULATION")
                    self.assertEqual(data["assessments"]["heat_stress"]["risk_level"], "Moderate")
                    self.assertEqual(data["assessments"]["water_stress"]["risk_level"], "Moderate")
                    self.assertEqual(data["assessments"]["light_stress"]["risk_level"], "UNAVAILABLE")
                    self.assertEqual(data["assessments"]["overall_plant_stress"]["risk_level"], "UNAVAILABLE")
                    self.assertIsNone(data["stress_score"])
                    self.assertEqual(data["fan_control"]["recommended_fan_status"], "ON")
                    self.assertEqual(data["fan_control"]["authority"], "AUTHORITATIVE_DETERMINISTIC_HYSTERESIS")
                    self.assertEqual(res.headers.get("x-content-type-options"), "nosniff")

                    res_rose = client.get("/api/advisory/rose")
                    self.assertEqual(res_rose.status_code, 200)
                    rose_data = res_rose.json()
                    self.assertIn("Rose", rose_data["crop"])
                    self.assertEqual(rose_data["assessments"]["heat_stress"]["risk_level"], "Moderate")
                    self.assertEqual(rose_data["assessments"]["water_stress"]["risk_level"], "Moderate")
                    self.assertEqual(rose_data["assessments"]["light_stress"]["risk_level"], "UNAVAILABLE")
                    self.assertEqual(rose_data["fan_control"]["recommended_fan_status"], "ON")

                    rose_28 = evaluate_tulsi_research_advisory.__globals__["evaluate_rose_research_advisory"](
                        temperature_c=28.0, soil_moisture_pct=60.0, light_intensity_lux=4000.0, mode="SIMULATION"
                    )
                    tulsi_28 = evaluate_tulsi_research_advisory(
                        temperature_c=28.0, soil_moisture_pct=60.0, light_intensity_lux=4000.0, mode="SIMULATION"
                    )
                    self.assertEqual(rose_28["assessments"]["heat_stress"]["risk_level"], "Moderate")
                    self.assertEqual(tulsi_28["assessments"]["heat_stress"]["risk_level"], "Normal")
            finally:
                for key, val in (
                    ("SMARTPOLY_DB_PATH", orig_db),
                    ("SMARTPOLY_ENV", orig_env),
                    ("SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR", orig_sim),
                    ("DATABASE_URL", orig_url),
                ):
                    if val is None:
                        os.environ.pop(key, None)
                    else:
                        os.environ[key] = val


if __name__ == "__main__":
    unittest.main(verbosity=2)
