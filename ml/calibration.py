"""
Soil moisture calibration workflow for SMARTPOLY FC-28 resistive sensors.

Crucial distinction enforced across the SMARTPOLY ML pipeline:
- Published studies such as Toth et al. (2026) measure Soil Water Capacity
  (% SWC / Field Capacity) gravimetrically on specific potting substrates.
- The physical NodeMCU ESP8266 hardware reads a resistive FC-28 probe
  (10-bit ADC 0-1023 or linear percent mapping).
- Uncalibrated FC-28 percentages are NOT numerically equivalent to % SWC/FC.
  Real empirical calibration measurements on the exact SMARTPOLY potting mix
  (60 x 40 cm tray) are required before equating them. No calibration constants
  are invented in this module.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass, field
import json
from pathlib import Path


class CalibrationNotAvailableError(ValueError):
    """Raised when calibrated SWC conversion is requested without measured calibration points."""


@dataclass(frozen=True)
class CalibrationPoint:
    """One paired experimental measurement from gravimetric pot calibration."""

    fc28_adc: float
    gravimetric_swc_pct: float
    soil_mass_g: float | None = None
    notes: str = ""


@dataclass
class FC28CalibrationProfile:
    """
    Stores experimental FC-28 ADC -> gravimetric % SWC/FC calibration data
    for a specific SMARTPOLY potting substrate batch.
    """

    substrate_description: str = "SMARTPOLY 60x40cm Tulsi potting mix (uncalibrated)"
    sensor_model: str = "FC-28 resistive soil moisture probe (ESP8266 10-bit ADC)"
    is_calibrated: bool = False
    dry_soil_mass_g: float | None = None
    field_capacity_mass_g: float | None = None
    points: list[CalibrationPoint] = field(default_factory=list)

    def validate(self) -> None:
        """Validates that calibration points are empirically usable and non-degenerate."""
        if not self.is_calibrated:
            raise CalibrationNotAvailableError(
                "FC-28 calibration profile is marked uncalibrated (is_calibrated=False). "
                "Complete gravimetric pot calibration on the SMARTPOLY soil mix first."
            )
        if len(self.points) < 3:
            raise CalibrationNotAvailableError(
                f"At least 3 gravimetric calibration points are required; got {len(self.points)}."
            )
        adcs = [p.fc28_adc for p in self.points]
        swcs = [p.gravimetric_swc_pct for p in self.points]
        if len(set(adcs)) < len(adcs):
            raise ValueError("Calibration points must have distinct fc28_adc values.")
        if min(swcs) < 0.0 or max(swcs) > 120.0:
            raise ValueError("gravimetric_swc_pct points must lie within [0, 120].")
        if min(adcs) < 0.0 or max(adcs) > 1023.0:
            raise ValueError("fc28_adc points must lie within [0, 1023].")

    @classmethod
    def from_json(cls, json_path: Path | str) -> "FC28CalibrationProfile":
        payload = json.loads(Path(json_path).read_text(encoding="utf-8"))
        pts = [
            CalibrationPoint(
                fc28_adc=float(p["fc28_adc"]),
                gravimetric_swc_pct=float(p["gravimetric_swc_pct"]),
                soil_mass_g=None if p.get("soil_mass_g") is None else float(p["soil_mass_g"]),
                notes=str(p.get("notes", "")),
            )
            for p in payload.get("points", [])
            if p.get("fc28_adc") is not None and p.get("gravimetric_swc_pct") is not None
        ]
        profile = cls(
            substrate_description=str(payload.get("substrate_description", "")),
            sensor_model=str(payload.get("sensor_model", "FC-28")),
            is_calibrated=bool(payload.get("is_calibrated", False)),
            dry_soil_mass_g=(
                None if payload.get("dry_soil_mass_g") is None else float(payload["dry_soil_mass_g"])
            ),
            field_capacity_mass_g=(
                None
                if payload.get("field_capacity_mass_g") is None
                else float(payload["field_capacity_mass_g"])
            ),
            points=pts,
        )
        return profile

    def to_dict(self) -> dict:
        return {
            "substrate_description": self.substrate_description,
            "sensor_model": self.sensor_model,
            "is_calibrated": self.is_calibrated,
            "dry_soil_mass_g": self.dry_soil_mass_g,
            "field_capacity_mass_g": self.field_capacity_mass_g,
            "points": [asdict(p) for p in self.points],
        }


def fc28_adc_to_swc_pct(
    fc28_adc: float,
    profile: FC28CalibrationProfile,
) -> tuple[float, bool]:
    """
    Converts a raw FC-28 ADC reading to estimated gravimetric % SWC/FC using
    measured piecewise-linear calibration points.

    Returns (estimated_swc_pct, was_clamped_to_measured_bounds).
    Raises CalibrationNotAvailableError if no verified calibration exists.
    """
    profile.validate()
    sorted_pts = sorted(profile.points, key=lambda p: p.fc28_adc)
    xp = [float(p.fc28_adc) for p in sorted_pts]
    fp = [float(p.gravimetric_swc_pct) for p in sorted_pts]

    val = float(fc28_adc)
    clamped = bool(val < xp[0] or val > xp[-1])
    if val <= xp[0]:
        swc_est = fp[0]
    elif val >= xp[-1]:
        swc_est = fp[-1]
    else:
        swc_est = fp[-1]
        for idx in range(len(xp) - 1):
            x0, x1 = xp[idx], xp[idx + 1]
            if x0 <= val <= x1:
                y0, y1 = fp[idx], fp[idx + 1]
                ratio = (val - x0) / (x1 - x0) if x1 != x0 else 0.0
                swc_est = y0 + ratio * (y1 - y0)
                break
    return round(swc_est, 2), clamped


def assess_soil_moisture_input(
    soil_moisture_pct: float | None = None,
    fc28_raw_adc: float | None = None,
    calibration_profile: FC28CalibrationProfile | None = None,
) -> dict:
    """
    Produces transparent provenance metadata for soil moisture readings without
    fabricating equivalence between uncalibrated FC-28 readings and % SWC/FC.
    """
    if fc28_raw_adc is not None and calibration_profile is not None and calibration_profile.is_calibrated:
        swc_est, clamped = fc28_adc_to_swc_pct(float(fc28_raw_adc), calibration_profile)
        return {
            "measurement_basis": "calibrated_fc28_to_swc_pct",
            "fc28_raw_adc": float(fc28_raw_adc),
            "raw_fc28_pct": None if soil_moisture_pct is None else float(soil_moisture_pct),
            "calibrated_swc_pct": swc_est,
            "clamped_to_calibration_range": clamped,
            "is_calibrated": True,
            "equivalent_to_gravimetric_swc": True,
            "note": (
                "Converted from FC-28 ADC using supplied potting-soil gravimetric calibration curve."
            ),
        }

    if soil_moisture_pct is None and fc28_raw_adc is None:
        return {
            "measurement_basis": "unavailable",
            "fc28_raw_adc": None,
            "raw_fc28_pct": None,
            "calibrated_swc_pct": None,
            "clamped_to_calibration_range": False,
            "is_calibrated": False,
            "equivalent_to_gravimetric_swc": False,
            "note": "No soil moisture measurement supplied.",
        }

    return {
        "measurement_basis": (
            "fc28_raw_adc_uncalibrated" if fc28_raw_adc is not None else "uncalibrated_fc28_pct"
        ),
        "fc28_raw_adc": None if fc28_raw_adc is None else float(fc28_raw_adc),
        "raw_fc28_pct": None if soil_moisture_pct is None else float(soil_moisture_pct),
        "calibrated_swc_pct": None,
        "clamped_to_calibration_range": False,
        "is_calibrated": False,
        "equivalent_to_gravimetric_swc": False,
        "note": (
            "Uncalibrated FC-28 resistive readings are NOT equivalent to gravimetric soil water "
            "capacity (% SWC/FC, e.g., Toth et al. 2026). Complete SMARTPOLY pot calibration "
            "before comparing sensor readings directly against SWC drought thresholds."
        ),
    }


def get_gravimetric_calibration_protocol() -> str:
    """Returns the experimental protocol for calibrating FC-28 on SMARTPOLY potting soil."""
    return """SMARTPOLY FC-28 Potting Soil Gravimetric Calibration Protocol (No Fabricated Values)
1. Prepare >= 3 replicate containers filled with the exact SMARTPOLY 60x40 cm Tulsi potting mix
   at identical bulk density; record oven-dry soil mass M_dry (105 C to constant weight).
2. Saturate thoroughly and allow free gravitational drainage for 24 h (covered to stop evaporation)
   to record Field Capacity / 100% SWC container mass M_fc. Water at 100% SWC = M_fc - M_dry.
3. For target levels (e.g., 100%, 70%, 50%, 30%, and air-dry SWC), adjust or dry soil to mass:
     M_target = M_dry + (target_swc_pct / 100.0) * (M_fc - M_dry)
4. Insert the ESP8266 FC-28 probe at fixed depth, wait 2 minutes for settling, and log median
   10-bit ADC (0-1023) without altering potentiometer trim between measurements.
5. Save the empirical (fc28_adc, gravimetric_swc_pct) pairs into a calibration JSON file with
   `is_calibrated: true` and pass it to `assess_soil_moisture_input()`.
"""


def build_calibration_template_json() -> str:
    """Returns an empty JSON template with null placeholders (zero invented measurements)."""
    template = {
        "substrate_description": "Fill exact soil/coco-peat/compost ratio used in SMARTPOLY 60x40cm base",
        "sensor_model": "FC-28 resistive soil moisture probe (ESP8266 10-bit ADC)",
        "is_calibrated": False,
        "dry_soil_mass_g": None,
        "field_capacity_mass_g": None,
        "points": [
            {"fc28_adc": None, "gravimetric_swc_pct": 100.0, "soil_mass_g": None, "notes": "Drained FC (100% SWC)"},
            {"fc28_adc": None, "gravimetric_swc_pct": 70.0, "soil_mass_g": None, "notes": "70% SWC target"},
            {"fc28_adc": None, "gravimetric_swc_pct": 50.0, "soil_mass_g": None, "notes": "50% SWC target"},
            {"fc28_adc": None, "gravimetric_swc_pct": 30.0, "soil_mass_g": None, "notes": "30% SWC target"},
        ],
    }
    return json.dumps(template, indent=2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SMARTPOLY FC-28 Soil Calibration Workflow")
    parser.add_argument("--template", action="store_true", help="Print empty calibration JSON template")
    args = parser.parse_args()
    print(get_gravimetric_calibration_protocol())
    if args.template:
        print(build_calibration_template_json())
