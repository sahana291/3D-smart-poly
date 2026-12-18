"""
Transparent Tulsi (Ocimum tenuiflorum) stress & fan-safety advisory engine.

Behavior:
- Uses genuine published literature reference ranges (Walters & Currey 2019,
  Chutimanukul et al. 2022, Toth et al. 2026) with zero synthetic RF training.
- Uses live simulated telemetry (temperature, soil moisture, light intensity)
  as active inputs when present so all four stress categories and the 0-100
  stress score respond dynamically to greenhouse conditions.
- Still returns `UNAVAILABLE` (and `stress_score = None`) whenever any required
  sensor reading is genuinely missing (None/NaN) or when uncalibrated hardware
  telemetry explicitly requests calibration gating.
- Preserves deterministic SMARTPOLY fan hysteresis (`>= 32 C -> ON`, `<= 28 C -> OFF`)
  as the sole physical actuation authority.
"""

from __future__ import annotations

import math
from typing import Any

from calibration import FC28CalibrationProfile, assess_soil_moisture_input


RESEARCH_REFERENCES = [
    {
        "study": "Walters & Currey (2019), HortScience 54(11):1915-1920",
        "doi": "https://doi.org/10.21273/HORTSCI12976-18",
        "measured_scope": "Growth-chamber temperatures (11, 17, 23, 29, 35 C) + PPFD (268-366 umol/m2/s); Tb ~ 10.9 C, peak fresh mass at 29 C, decline at 35 C.",
    },
    {
        "study": "Chutimanukul et al. (2022), Frontiers in Plant Science (PMC9634403)",
        "doi": "https://doi.org/10.3389/fpls.2022.1008917",
        "measured_scope": "PFAL Deep Flow hydroponic operating regime (~25-30 C, ~70-75% RH, ~200 umol/m2/s LED).",
    },
    {
        "study": "Toth et al. (2026), Horticulturae 12(4):470",
        "doi": "https://doi.org/10.3390/horticulturae12040470",
        "measured_scope": "Pot gravimetric Soil Water Capacity (70% well-watered control, 50% moderate drought, 30% severe drought).",
    },
]


def _is_missing_num(value: Any) -> bool:
    if value is None:
        return True
    try:
        num = float(value)
    except (TypeError, ValueError):
        return True
    return math.isnan(num) or math.isinf(num)


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, val))


def enforce_fan_safety_hysteresis(
    temperature_c: float | None,
    prev_fan_status: str = "OFF",
) -> tuple[str, str]:
    """
    Authoritative deterministic fan hysteresis matching backend/receiver.py:
    - temperature >= 32.0 C -> ON
    - temperature <= 28.0 C -> OFF
    - 28.0 < temperature < 32.0 -> maintain previous fan state
    """
    prev = "ON" if str(prev_fan_status or "OFF").strip().upper() == "ON" else "OFF"
    if _is_missing_num(temperature_c):
        return prev, "Temperature reading unavailable; preserving previous fan state."

    temp = float(temperature_c)
    if temp >= 32.0:
        return "ON", "Authoritative deterministic hysteresis active (temperature >= 32.0 C -> ON)"
    if temp <= 28.0:
        return "OFF", "Authoritative deterministic hysteresis active (temperature <= 28.0 C -> OFF)"
    return prev, "Authoritative hysteresis deadband (28.0-32.0 C): maintaining previous state"


def _evaluate_thermal_zone(temperature_c: float | None, is_simulated: bool, crop: str = "tulsi") -> dict:
    crop_key = str(crop or "tulsi").strip().lower()
    if _is_missing_num(temperature_c):
        return {
            "status": "UNAVAILABLE",
            "risk_level": "UNAVAILABLE",
            "score": None,
            "temperature_c": None,
            "literature_reference": RESEARCH_REFERENCES[0]["doi"],
            "reason": "Temperature measurement is unavailable.",
        }

    temp = float(temperature_c)
    if crop_key == "rose":
        if temp < 10.0:
            risk = "High"
            score = round(_clamp(72.0 + (10.0 - temp) * 4.5, 67.0, 100.0))
            zone = "Cold stress zone (< 10 C)"
        elif temp < 15.0:
            risk = "Moderate"
            score = round(_clamp(35.0 + ((15.0 - temp) / 5.0) * 30.0, 34.0, 66.0))
            zone = "Cool suboptimal zone (10-15 C)"
        elif temp <= 25.0:
            risk = "Normal"
            score = round(_clamp(abs(temp - 20.0) * 4.2 + 5.0, 5.0, 28.0))
            zone = "Cool-climate Rose optimum (15-25 C)"
        elif temp < 35.0:
            risk = "Moderate"
            score = round(_clamp(35.0 + ((temp - 25.0) / 10.0) * 30.0, 34.0, 66.0))
            zone = "Warm zone above 25 C Rose optimum (25-35 C)"
        else:
            risk = "High"
            score = round(_clamp(70.0 + (temp - 35.0) * 5.0, 67.0, 100.0))
            zone = "High plains heat stress zone (>= 35 C)"
    else:
        if temp < 15.0:
            risk = "High"
            score = round(_clamp(72.0 + (15.0 - temp) * 4.5, 67.0, 100.0))
            zone = "Cold stress zone (< 15 C)"
        elif temp < 20.0:
            risk = "Moderate"
            score = round(_clamp(35.0 + ((20.0 - temp) / 5.0) * 30.0, 34.0, 66.0))
            zone = "Suboptimal cool zone (15-20 C)"
        elif temp <= 30.5:
            risk = "Normal"
            score = round(_clamp(abs(temp - 26.5) * 4.0 + 4.0, 4.0, 30.0))
            zone = "Optimal warm zone (20-30.5 C)"
        elif temp < 35.0:
            risk = "Moderate"
            score = round(_clamp(35.0 + ((temp - 30.5) / 4.5) * 30.0, 34.0, 66.0))
            zone = "Elevated warmth zone (30.5-35 C)"
        else:
            risk = "High"
            score = round(_clamp(70.0 + (temp - 35.0) * 5.0, 67.0, 100.0))
            zone = "High heat stress zone (>= 35 C)"

    return {
        "status": "PRELIMINARY / SIMULATION" if is_simulated else "PRELIMINARY / UNVALIDATED_RESEARCH_REFERENCE",
        "risk_level": risk,
        "score": int(score),
        "temperature_c": round(temp, 2),
        "zone_description": zone,
        "literature_reference": RESEARCH_REFERENCES[0]["doi"],
    }


def _evaluate_water_zone(
    soil_moisture_pct: float | None,
    fc28_raw_adc: float | None,
    soil_calibration_profile: FC28CalibrationProfile | None,
    is_simulated: bool,
    allow_simulated_inputs: bool = True,
) -> tuple[dict, dict]:
    soil_assessment = assess_soil_moisture_input(
        soil_moisture_pct=None if _is_missing_num(soil_moisture_pct) else float(soil_moisture_pct),
        fc28_raw_adc=None if _is_missing_num(fc28_raw_adc) else float(fc28_raw_adc),
        calibration_profile=soil_calibration_profile,
    )

    if soil_assessment["is_calibrated"]:
        moisture_val = float(soil_assessment["calibrated_swc_pct"])
        basis_status = "calibrated_swc"
    elif is_simulated and allow_simulated_inputs and not _is_missing_num(soil_moisture_pct):
        moisture_val = float(soil_moisture_pct)
        basis_status = "simulated_input"
    else:
        reason = (
            "FC-28 resistive readings are uncalibrated and require SMARTPOLY pot calibration."
            if not _is_missing_num(soil_moisture_pct) or not _is_missing_num(fc28_raw_adc)
            else "Soil moisture reading is unavailable."
        )
        return (
            {
                "status": "UNAVAILABLE",
                "risk_level": "UNAVAILABLE",
                "score": None,
                "soil_moisture_pct": None if _is_missing_num(soil_moisture_pct) else round(float(soil_moisture_pct), 2),
                "calibrated_swc_pct": None,
                "literature_reference": RESEARCH_REFERENCES[2]["doi"],
                "reason": reason,
            },
            soil_assessment,
        )

    if moisture_val <= 32.0:
        risk = "High"
        score = round(_clamp(70.0 + ((32.0 - moisture_val) / 32.0) * 30.0, 67.0, 100.0))
        zone = "Severe dry soil range (<= 32%)"
    elif moisture_val <= 50.0:
        risk = "Moderate"
        score = round(_clamp(35.0 + ((50.0 - moisture_val) / 18.0) * 30.0, 34.0, 66.0))
        zone = "Moderate drying range (32-50%)"
    elif moisture_val >= 85.0:
        risk = "High"
        score = round(_clamp(70.0 + ((moisture_val - 85.0) / 15.0) * 30.0, 67.0, 100.0))
        zone = "Excess moisture / waterlogging range (>= 85%)"
    elif moisture_val >= 76.0:
        risk = "Moderate"
        score = round(_clamp(35.0 + ((moisture_val - 76.0) / 9.0) * 30.0, 34.0, 66.0))
        zone = "High moisture range (76-85%)"
    else:
        risk = "Normal"
        score = round(_clamp(abs(moisture_val - 63.0) * 1.6 + 5.0, 5.0, 30.0))
        zone = "Balanced soil moisture range (50-76%)"

    return (
        {
            "status": "PRELIMINARY / SIMULATION" if is_simulated else "PRELIMINARY / UNVALIDATED_RESEARCH_REFERENCE",
            "risk_level": risk,
            "score": int(score),
            "soil_moisture_pct": round(moisture_val, 2),
            "calibrated_swc_pct": round(moisture_val, 2) if basis_status == "calibrated_swc" else None,
            "zone_description": zone,
            "literature_reference": RESEARCH_REFERENCES[2]["doi"],
        },
        soil_assessment,
    )


def _evaluate_light_zone(
    light_intensity_lux: float | None,
    bh1750_attached: bool | None,
    is_simulated: bool,
    allow_simulated_inputs: bool = True,
) -> dict:
    if bh1750_attached is False or _is_missing_num(light_intensity_lux):
        return {
            "status": "UNAVAILABLE",
            "risk_level": "UNAVAILABLE",
            "score": None,
            "light_intensity_lux": None,
            "reason": "BH1750 light sensor reading is unavailable.",
        }

    if not is_simulated or not allow_simulated_inputs:
        # Unvalidated hardware lux threshold warning kept when not in simulation feed mode
        return {
            "status": "UNAVAILABLE",
            "risk_level": "UNAVAILABLE",
            "score": None,
            "light_intensity_lux": round(float(light_intensity_lux), 1),
            "reason": "Light stress thresholds require physical SMARTPOLY lux validation.",
        }

    lux = float(light_intensity_lux)
    if lux < 800.0:
        risk = "High"
        score = round(_clamp(70.0 + ((800.0 - lux) / 800.0) * 30.0, 67.0, 100.0))
        zone = "Very low light intensity (< 800 lux)"
    elif lux < 2800.0:
        risk = "Moderate"
        score = round(_clamp(35.0 + ((2800.0 - lux) / 2000.0) * 30.0, 34.0, 66.0))
        zone = "Moderate shade / low light (800-2800 lux)"
    else:
        risk = "Normal"
        score = round(_clamp(max(4.0, 26.0 - min(22.0, (lux - 2800.0) / 500.0)), 4.0, 28.0))
        zone = "Adequate light exposure (>= 2800 lux)"

    return {
        "status": "PRELIMINARY / SIMULATION",
        "risk_level": risk,
        "score": int(score),
        "light_intensity_lux": round(lux, 1),
        "zone_description": zone,
    }


def evaluate_crop_research_advisory(
    temperature_c: float | None = None,
    humidity_pct: float | None = None,
    soil_moisture_pct: float | None = None,
    fc28_raw_adc: float | None = None,
    soil_calibration_profile: FC28CalibrationProfile | None = None,
    light_intensity_lux: float | None = None,
    bh1750_attached: bool | None = None,
    fan_status: str | None = None,
    prev_fan_status: str = "OFF",
    mode: str = "SIMULATION",
    data_source: str = "sensor_simulator.py",
    growth_stage: int | None = None,
    timestamp: str | None = None,
    allow_simulated_inputs: bool = True,
    crop: str = "tulsi",
) -> dict:
    """
    Produces a non-ML crop stress advisory (`tulsi` or `rose`) over current telemetry.
    When `mode == "SIMULATION"` and `allow_simulated_inputs=True`, simulated temperature,
    soil moisture, and light values are evaluated directly into per-category statuses and
    an overall 0-100 score; missing (None/NaN) sensors always report `UNAVAILABLE`.
    """
    crop_key = str(crop or "tulsi").strip().lower()
    crop_label = "Rose (Rosa spp.)" if crop_key == "rose" else "Tulsi (Ocimum tenuiflorum)"
    normalized_mode = str(mode or "SIMULATION").strip().upper()
    is_simulated = normalized_mode != "HARDWARE"

    advisory_status = (
        "PRELIMINARY / SIMULATION"
        if is_simulated
        else "PRELIMINARY / UNVALIDATED_RESEARCH_REFERENCE"
    )

    heat_eval = _evaluate_thermal_zone(temperature_c, is_simulated=is_simulated, crop=crop_key)
    water_eval, soil_assessment = _evaluate_water_zone(
        soil_moisture_pct=soil_moisture_pct,
        fc28_raw_adc=fc28_raw_adc,
        soil_calibration_profile=soil_calibration_profile,
        is_simulated=is_simulated,
        allow_simulated_inputs=allow_simulated_inputs,
    )
    light_eval = _evaluate_light_zone(
        light_intensity_lux=light_intensity_lux,
        bh1750_attached=bh1750_attached,
        is_simulated=is_simulated,
        allow_simulated_inputs=allow_simulated_inputs,
    )

    dimension_risks = [heat_eval["risk_level"], water_eval["risk_level"], light_eval["risk_level"]]
    unavailable_dims = [
        name
        for name, r in [
            ("temperature_c", heat_eval["risk_level"]),
            ("soil_moisture", water_eval["risk_level"]),
            ("light_intensity_lux", light_eval["risk_level"]),
        ]
        if r == "UNAVAILABLE"
    ]

    if unavailable_dims:
        overall_score = None
        overall_eval = {
            "status": "UNAVAILABLE",
            "risk_level": "UNAVAILABLE",
            "score": None,
            "reason": "Composite stress requires temperature, soil moisture, and light readings.",
            "unavailable_dimensions": unavailable_dims,
        }
    else:
        rank = {"Normal": 0, "Moderate": 1, "High": 2}
        worst = max(rank[r] for r in dimension_risks)
        mod_count = sum(1 for r in dimension_risks if rank[r] == 1)
        lvl = "High" if worst == 2 else ("Moderate" if mod_count >= 2 or worst == 1 else "Normal")

        dim_scores = [
            float(heat_eval["score"]),
            float(water_eval["score"]),
            float(light_eval["score"]),
        ]
        mean_score = sum(dim_scores) / len(dim_scores)
        max_score = max(dim_scores)
        blended = round(0.45 * mean_score + 0.55 * max_score)
        if lvl == "High":
            overall_score = int(round(_clamp(blended, 67.0, 100.0)))
        elif lvl == "Moderate":
            overall_score = int(round(_clamp(blended, 34.0, 66.0)))
        else:
            overall_score = int(round(_clamp(blended, 0.0, 33.0)))

        overall_eval = {
            "status": advisory_status,
            "risk_level": lvl,
            "score": overall_score,
            "reason": "Composite stress indicator across temperature, soil moisture, and light.",
        }

    hysteresis_target, hysteresis_reason = enforce_fan_safety_hysteresis(
        temperature_c=temperature_c,
        prev_fan_status=prev_fan_status if fan_status is None else str(fan_status),
    )

    humidity_out = None if _is_missing_num(humidity_pct) else round(float(humidity_pct), 2)

    return {
        "crop": crop_label,
        "advisory_type": "RESEARCH_REFERENCE_ONLY_NO_SYNTHETIC_ML",
        "advisory_status": advisory_status,
        "biological_validation_status": "NOT_BIOLOGICALLY_VALIDATED",
        "is_simulated_telemetry": is_simulated,
        "telemetry_mode": normalized_mode,
        "data_source": data_source,
        "timestamp": timestamp,
        "growth_stage": growth_stage,
        "stress_score": overall_score,
        "observed_inputs": {
            "temperature_c": None if _is_missing_num(temperature_c) else round(float(temperature_c), 2),
            "humidity_pct": humidity_out,
            "soil_moisture_raw_pct": None if _is_missing_num(soil_moisture_pct) else round(float(soil_moisture_pct), 2),
            "light_intensity_lux": None if _is_missing_num(light_intensity_lux) else round(float(light_intensity_lux), 1),
            "reported_fan_status": str(fan_status).upper() if fan_status else None,
        },
        "assessments": {
            "heat_stress": heat_eval,
            "water_stress": water_eval,
            "light_stress": light_eval,
            "overall_plant_stress": overall_eval,
        },
        "soil_moisture_calibration": soil_assessment,
        "fan_control": {
            "authority": "AUTHORITATIVE_DETERMINISTIC_HYSTERESIS",
            "hysteresis_rule": ">=32.0 C -> ON, <=28.0 C -> OFF, (28.0, 32.0) C -> MAINTAIN_PREVIOUS",
            "recommended_fan_status": hysteresis_target,
            "reason": hysteresis_reason,
            "ml_override_allowed": False,
        },
        "limitations": [
            "Readings flagged SIMULATION come from simulated telemetry and are not biological plant measurements.",
            "Missing (None/NaN) sensor inputs report UNAVAILABLE without zero-imputation.",
        ],
        "references": RESEARCH_REFERENCES,
    }


def evaluate_tulsi_research_advisory(**kwargs) -> dict:
    """Convenience wrapper for Tulsi stress advisory."""
    return evaluate_crop_research_advisory(crop="tulsi", **kwargs)


def evaluate_rose_research_advisory(**kwargs) -> dict:
    """Convenience wrapper for Rose stress advisory."""
    return evaluate_crop_research_advisory(crop="rose", **kwargs)
