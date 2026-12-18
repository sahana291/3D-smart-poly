"""
Feature configuration and strict 4-sensor validation for the SMARTPOLY
Multi-Parameter Predictive Fan Control Random Forest model.
"""

from __future__ import annotations

import math
from typing import Any

MODEL_VERSION = "RF-FAN-1.0.0"
DATASET_TYPE = "EXPERIMENTAL_SYNTHETIC_DATA"
POLICY_BASIS = "MULTI_PARAMETER_GREENHOUSE_POLICY"
RANDOM_SEED = 42

# Mandatory raw sensor features in strict order
CORE_FEATURES = [
    "temperature",
    "humidity",
    "soil_moisture",
    "light_intensity",
]

# Engineered features passed alongside the 4 mandatory sensors to RandomForestClassifier
MODEL_FEATURES = [
    "temperature",
    "humidity",
    "soil_moisture",
    "light_intensity",
    "vpd_kpa",
    "temp_humidity_stress",
    "solar_drying_demand",
]

SENSOR_BOUNDS = {
    "temperature": (-20.0, 85.0),       # SHT31 C
    "humidity": (0.0, 100.0),           # SHT31 %
    "soil_moisture": (0.0, 100.0),      # FC-28 %
    "light_intensity": (0.0, 200000.0), # BH1750 lux
}


class SensorValidationError(ValueError):
    """Raised when one or more mandatory sensor readings are missing or invalid."""

    def __init__(self, message: str, missing_or_invalid: list[str] | None = None):
        super().__init__(message)
        self.missing_or_invalid = missing_or_invalid or []


def _parse_finite_bounded(value: Any, name: str) -> float:
    if value is None or isinstance(value, bool):
        raise ValueError(f"{name} is missing")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be numeric") from exc
    if math.isnan(num) or math.isinf(num):
        raise ValueError(f"{name} is non-finite")
    lo, hi = SENSOR_BOUNDS[name]
    if num < lo or num > hi:
        raise ValueError(f"{name} ({num}) outside valid sensor bounds [{lo}, {hi}]")
    return num


def validate_four_sensors(payload: dict[str, Any]) -> tuple[dict[str, float], dict[str, str]]:
    """
    Validates that ALL FOUR mandatory sensor readings are present, finite, and
    within physical hardware bounds. Never substitutes 0 for missing inputs.

    Returns (clean_values, per_sensor_status). Raises SensorValidationError if any invalid.
    """
    if not isinstance(payload, dict):
        raise SensorValidationError("Payload must be a JSON object.", list(CORE_FEATURES))

    clean: dict[str, float] = {}
    availability: dict[str, str] = {}
    bad: list[str] = []

    for key in CORE_FEATURES:
        if key not in payload or payload[key] is None or (isinstance(payload[key], str) and payload[key].strip() == ""):
            availability[key] = "UNAVAILABLE"
            bad.append(key)
            continue
        try:
            clean[key] = _parse_finite_bounded(payload[key], key)
            availability[key] = "OK"
        except ValueError:
            availability[key] = "INVALID"
            bad.append(key)

    if bad:
        raise SensorValidationError(
            f"Prediction withheld; missing or invalid sensor readings: {', '.join(bad)}",
            missing_or_invalid=bad,
        )
    return clean, availability


def compute_vpd_kpa(temperature_c: float, humidity_pct: float) -> float:
    """Computes Vapor Pressure Deficit (kPa) via Tetens saturation vapor pressure."""
    svp = 0.61078 * math.exp((17.27 * temperature_c) / (temperature_c + 237.3))
    return max(0.0, round(svp * (1.0 - humidity_pct / 100.0), 4))


def engineer_feature_row(
    temperature: float,
    humidity: float,
    soil_moisture: float,
    light_intensity: float,
) -> list[float]:
    """Produces the exact ordered feature vector shared by training and inference."""
    vpd = compute_vpd_kpa(temperature, humidity)
    temp_hum_stress = round(temperature * (humidity / 100.0), 4)
    solar_drying = round((light_intensity / 1000.0) * max(0.0, 1.0 - soil_moisture / 100.0), 4)
    return [
        float(temperature),
        float(humidity),
        float(soil_moisture),
        float(light_intensity),
        float(vpd),
        float(temp_hum_stress),
        float(solar_drying),
    ]
