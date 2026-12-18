"""
Phase 4 future genuine field data collection schema and validator for SMARTPOLY.

Maintains strict isolation between:
- Real physical ESP8266 sensor telemetry paired with independent plant observations
- Published literature treatment records (11 rows in tulsi_environmental_dataset.csv)
- Website simulation telemetry (explicitly rejected from field training logs)
"""

from __future__ import annotations

import csv
from datetime import datetime
import json
from pathlib import Path
from typing import Any

FIELD_TEMPLATE_CSV = Path(__file__).resolve().parent / "data" / "tulsi_field_observations_template.csv"
FIELD_SCHEMA_JSON = Path(__file__).resolve().parent / "data" / "tulsi_field_observations_schema.json"

ALLOWED_DATA_ORIGINS = {"ESP8266_HARDWARE_VERIFIED", "ESP32_HARDWARE_VERIFIED"}
ALLOWED_FAN_STATUS = {"ON", "OFF"}
ALLOWED_STRESS_LABELS = {"Normal", "Moderate", "High"}

FIELD_SCHEMA_SPEC: dict[str, dict[str, Any]] = {
    "observation_id": {"type": "string", "required": True, "description": "Unique identifier for paired hardware + plant check."},
    "plant_id": {"type": "string", "required": True, "description": "Physical Tulsi plant ID inside SMARTPOLY tray."},
    "recorded_at_utc": {"type": "iso8601_utc", "required": True, "description": "UTC timestamp of observation."},
    "data_origin": {
        "type": "enum",
        "allowed": sorted(ALLOWED_DATA_ORIGINS),
        "required": True,
        "description": "Must be physical hardware telemetry; SIMULATION is strictly rejected.",
    },
    "temperature_c": {"type": "float", "min": -10.0, "max": 60.0, "required": True, "unit": "C"},
    "humidity_pct": {"type": "float", "min": 0.0, "max": 100.0, "required": True, "unit": "%"},
    "soil_moisture_adc": {"type": "int", "min": 0, "max": 1023, "required": True, "unit": "10-bit ADC"},
    "soil_moisture_calibrated_swc_pct": {
        "type": "float_nullable",
        "min": 0.0,
        "max": 120.0,
        "required": False,
        "unit": "% SWC/FC",
    },
    "calibration_profile_id": {"type": "string_nullable", "required": False},
    "light_intensity_lux": {"type": "float_nullable", "min": 0.0, "max": 200000.0, "required": False, "unit": "lux"},
    "bh1750_attached": {"type": "bool", "required": True},
    "fan_status": {"type": "enum", "allowed": sorted(ALLOWED_FAN_STATUS), "required": True},
    "plant_height_cm": {"type": "float", "min": 0.5, "max": 150.0, "required": True, "unit": "cm"},
    "leaf_count": {"type": "int", "min": 0, "max": 5000, "required": True},
    "growth_stage": {"type": "int", "min": 1, "max": 5, "required": True},
    "wilting_score_0_3": {"type": "int", "min": 0, "max": 3, "required": True},
    "leaf_chlorosis_score_0_3": {"type": "int", "min": 0, "max": 3, "required": True},
    "stem_turgor_status": {"type": "string", "required": True},
    "observed_stress_label": {
        "type": "enum",
        "allowed": sorted(ALLOWED_STRESS_LABELS),
        "required": True,
        "description": "Independent biological stress rating (must not be computed from sensor formulas).",
    },
    "stress_notes": {"type": "string_nullable", "required": False},
    "observer_id": {"type": "string", "required": True},
}

FIELD_COLUMNS = list(FIELD_SCHEMA_SPEC.keys())


def validate_field_observation_row(row: dict[str, Any]) -> list[str]:
    """
    Validates one future genuine ESP8266 + biological observation row.
    Returns a list of human-readable validation errors (empty list = valid).
    """
    errors: list[str] = []
    if not isinstance(row, dict):
        return ["Observation row must be a dictionary."]

    extra_keys = set(row.keys()) - set(FIELD_COLUMNS)
    if extra_keys:
        errors.append(f"Unexpected fields present: {sorted(extra_keys)}")

    origin = str(row.get("data_origin") or "").strip().upper()
    if origin == "SIMULATION" or "SIM" in origin:
        errors.append("Simulation telemetry cannot be stored in real biological field observations.")
    elif origin not in ALLOWED_DATA_ORIGINS:
        errors.append(f"data_origin must be one of {sorted(ALLOWED_DATA_ORIGINS)}; got {origin!r}.")

    for col, spec in FIELD_SCHEMA_SPEC.items():
        val = row.get(col)
        is_empty = val is None or (isinstance(val, str) and val.strip() == "")
        if spec.get("required") and is_empty:
            errors.append(f"Missing required field '{col}'.")
            continue
        if is_empty:
            continue

        typ = spec["type"]
        if typ == "iso8601_utc":
            try:
                datetime.fromisoformat(str(val).strip().replace("Z", "+00:00"))
            except ValueError:
                errors.append(f"Field '{col}' must be a valid ISO-8601 UTC timestamp.")
        elif typ in ("float", "float_nullable"):
            try:
                num = float(val)
                if "min" in spec and num < spec["min"]:
                    errors.append(f"Field '{col}' ({num}) below minimum {spec['min']}.")
                if "max" in spec and num > spec["max"]:
                    errors.append(f"Field '{col}' ({num}) above maximum {spec['max']}.")
            except (TypeError, ValueError):
                errors.append(f"Field '{col}' must be numeric.")
        elif typ == "int":
            try:
                num = int(val)
                if isinstance(val, bool) or (isinstance(val, float) and not val.is_integer()):
                    raise ValueError()
                if "min" in spec and num < spec["min"]:
                    errors.append(f"Field '{col}' ({num}) below minimum {spec['min']}.")
                if "max" in spec and num > spec["max"]:
                    errors.append(f"Field '{col}' ({num}) above maximum {spec['max']}.")
            except (TypeError, ValueError):
                errors.append(f"Field '{col}' must be an integer.")
        elif typ == "bool":
            if isinstance(val, str):
                if val.strip().lower() not in ("true", "false", "1", "0"):
                    errors.append(f"Field '{col}' must be boolean.")
            elif not isinstance(val, bool):
                errors.append(f"Field '{col}' must be boolean.")
        elif typ == "enum":
            sval = str(val).strip()
            allowed = spec["allowed"]
            if col == "fan_status":
                sval = sval.upper()
            if sval not in allowed:
                errors.append(f"Field '{col}' must be one of {allowed}; got {val!r}.")

    # Cross-field consistency rules
    bh_val = row.get("bh1750_attached")
    bh_attached = (
        bh_val if isinstance(bh_val, bool) else str(bh_val).strip().lower() in ("true", "1")
    )
    lux_val = row.get("light_intensity_lux")
    lux_present = lux_val is not None and not (isinstance(lux_val, str) and lux_val.strip() == "")
    if not bh_attached and lux_present:
        errors.append("light_intensity_lux must be empty/null when bh1750_attached is false.")

    swc_val = row.get("soil_moisture_calibrated_swc_pct")
    swc_present = swc_val is not None and not (isinstance(swc_val, str) and swc_val.strip() == "")
    cal_id = row.get("calibration_profile_id")
    cal_present = cal_id is not None and not (isinstance(cal_id, str) and cal_id.strip() == "")
    if swc_present and not cal_present:
        errors.append("calibration_profile_id is required whenever soil_moisture_calibrated_swc_pct is recorded.")

    return errors


def write_field_template_and_schema(
    csv_path: Path = FIELD_TEMPLATE_CSV,
    schema_path: Path = FIELD_SCHEMA_JSON,
) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(FIELD_COLUMNS)

    schema_doc = {
        "schema_name": "SMARTPOLY Future ESP8266 & Tulsi Field Observation Schema",
        "version": "1.0.0",
        "isolation_policy": "Strictly separated from published_literature_anchor (11 rows) and SIMULATION telemetry.",
        "columns": FIELD_SCHEMA_SPEC,
    }
    schema_path.write_text(json.dumps(schema_doc, indent=2), encoding="utf-8")


if __name__ == "__main__":
    write_field_template_and_schema()
    print(f"Wrote empty template: {FIELD_TEMPLATE_CSV}")
    print(f"Wrote validation schema: {FIELD_SCHEMA_JSON}")
