"""
CLI entrypoint for SMARTPOLY Tulsi Research-Reference Advisory (no ML .pkl models).
"""

import argparse
import json

from calibration import FC28CalibrationProfile
from research_advisory import (
    enforce_fan_safety_hysteresis,
    evaluate_tulsi_research_advisory,
)


def predict_tulsi_state(
    temperature_c: float | None = None,
    humidity_pct: float | None = None,
    soil_moisture_pct: float | None = None,
    fc28_raw_adc: float | None = None,
    soil_calibration_profile: FC28CalibrationProfile | None = None,
    light_intensity_lux: float | None = None,
    bh1750_attached: bool | None = None,
    prev_fan_status: str = "OFF",
    mode: str = "SIMULATION",
    data_source: str = "cli",
    growth_stage: int | None = None,
) -> dict:
    """Delegates strictly to the research-only reference advisory (no synthetic RF models)."""
    return evaluate_tulsi_research_advisory(
        temperature_c=temperature_c,
        humidity_pct=humidity_pct,
        soil_moisture_pct=soil_moisture_pct,
        fc28_raw_adc=fc28_raw_adc,
        soil_calibration_profile=soil_calibration_profile,
        light_intensity_lux=light_intensity_lux,
        bh1750_attached=bh1750_attached,
        fan_status=prev_fan_status,
        prev_fan_status=prev_fan_status,
        mode=mode,
        data_source=data_source,
        growth_stage=growth_stage,
    )


def main():
    parser = argparse.ArgumentParser(description="Run SMARTPOLY Tulsi research-reference advisory.")
    parser.add_argument("--temp", type=float, default=None, help="Temperature in Celsius")
    parser.add_argument("--humidity", type=float, default=None, help="Relative humidity percent")
    parser.add_argument("--soil", type=float, default=None, help="Uncalibrated FC-28 percent")
    parser.add_argument("--fc28-adc", type=float, default=None, help="Raw FC-28 10-bit ADC")
    parser.add_argument("--calibration-json", type=str, default=None, help="Verified calibration JSON path")
    parser.add_argument("--light", type=float, default=None, help="BH1750 light intensity (lux)")
    parser.add_argument("--mode", default="SIMULATION", choices=["SIMULATION", "HARDWARE"], help="Telemetry mode")
    parser.add_argument("--stage", type=int, default=3, help="Growth stage (1..5)")
    parser.add_argument("--prev-fan", default="OFF", choices=["ON", "OFF"], help="Previous fan state")
    args = parser.parse_args()

    profile = FC28CalibrationProfile.from_json(args.calibration_json) if args.calibration_json else None

    out = predict_tulsi_state(
        temperature_c=args.temp,
        humidity_pct=args.humidity,
        soil_moisture_pct=args.soil,
        fc28_raw_adc=args.fc28_adc,
        soil_calibration_profile=profile,
        light_intensity_lux=args.light,
        prev_fan_status=args.prev_fan,
        mode=args.mode,
        growth_stage=args.stage,
    )
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
