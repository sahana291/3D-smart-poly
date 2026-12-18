"""
Research-only feasibility checker for SMARTPOLY.

Does NOT force Random Forest training onto the 11 published literature records
and does NOT load or train on synthetic data. Documents feasibility diagnostics
into `ml/evaluation_report.md`.
"""

from datetime import datetime, timezone
from pathlib import Path

from preprocess import DEFAULT_DATASET_PATH, assess_training_feasibility, load_research_records

REPORT_PATH = Path(__file__).resolve().parent / "evaluation_report.md"


def write_feasibility_report(rows: list[dict], summary: dict) -> None:
    counts = summary["feature_and_target_counts"]
    lines = [
        "# SMARTPOLY Tulsi Research-Only ML Feasibility & Advisory Report",
        "",
        f"Generated: {datetime.now(timezone.utc).isoformat()}",
        "",
        "> **TRAINING STATUS: DISABLED (INSUFFICIENT GENUINE MULTI-SENSOR DATA).** Synthetic records (760) and illustrative TNAU scenarios (3) were removed, leaving **11 verified published literature records**. No Random Forest models are trained or deployed; synthetic `.pkl` artifacts were removed.",
        "",
        "## 1. Genuine Published Research Dataset (`n = 11`)",
        "- **Walters & Currey (2019)** ([DOI](https://doi.org/10.21273/HORTSCI12976-18)): `5` chamber temperature treatments (`11, 17, 23, 29, 35 C`), `PPFD = 268-366 umol/m2/s` (RH, soil, lux = `NaN`).",
        "- **Chutimanukul et al. (2022)** ([DOI](https://doi.org/10.3389/fpls.2022.1008917)): `3` PFAL hydroponic operating bounds (`25.0-30.0 C`, `70.0-75.0% RH`, `PPFD = 200 umol/m2/s`; soil N/A, lux = `NaN`).",
        "- **Toth et al. (2026)** ([DOI](https://doi.org/10.3390/horticulturae12040470)): `3` gravimetric pot Soil Water Capacity treatments (`70%, 50%, 30% SWC/FC`; temp, RH, FC-28, lux = `NaN`).",
        "",
        "## 2. Feature & Target Availability Audit",
        f"- `temperature_c`: `{counts['temperature_c']} / 11` present",
        f"- `humidity_pct`: `{counts['humidity_pct']} / 11` present",
        f"- `soil_moisture_pct` (FC-28 resistive): `{counts['soil_moisture_pct']} / 11` present",
        f"- `gravimetric_swc_pct` (`% SWC/FC`): `{counts['gravimetric_swc_pct']} / 11` present",
        f"- `light_intensity_lux` (BH1750 lux): `{counts['light_intensity_lux']} / 11` present",
        f"- `light_ppfd_umol_m2_s` (PPFD): `{counts['light_ppfd_umol_m2_s']} / 11` present",
        f"- `heat_stress_risk`: `{counts['heat_stress_risk']} / 11` present",
        f"- `water_stress_risk`: `{counts['water_stress_risk']} / 11` present",
        f"- `light_stress_risk`: `{counts['light_stress_risk']} / 11` present",
        f"- `overall_plant_stress`: `{counts['overall_plant_stress']} / 11` present",
        f"- Complete 4-modality rows: **`{summary['complete_4_modality_rows']} / 11`**",
        "",
        "## 3. Why Random Forest Training Was Refused",
        "1. Zero multi-sensor overlap (`0` rows measure soil moisture alongside temperature or humidity).",
        "2. Zero lux rows (`0/11`) and zero uncalibrated/calibrated FC-28 rows (`0/11`); PPFD (`umol/m2/s`) and `% SWC/FC` are kept strictly in separate columns.",
        "3. `water_stress_risk` has only `n = 3` (`1` sample per class), making cross-validation and held-out generalization impossible.",
        "4. `overall_plant_stress` and `light_stress_risk` have `0/11` labels.",
        "",
        "## 4. Active System Replacement (`ml/research_advisory.py`)",
        "- Replaced forced RF prediction with transparent research-reference zones (`evaluate_tulsi_research_advisory`).",
        "- Tags simulated website telemetry explicitly as `PRELIMINARY / SIMULATION`.",
        "- Returns `UNAVAILABLE` for missing/uncalibrated BH1750 and uncalibrated FC-28 values.",
        "- Preserves deterministic safety hysteresis (`>= 32.0 C -> ON`, `<= 28.0 C -> OFF`) as sole fan control authority.",
    ]
    REPORT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    rows = load_research_records(DEFAULT_DATASET_PATH)
    summary = assess_training_feasibility(rows)
    write_feasibility_report(rows, summary)
    print(f"Feasibility verdict: ml_training_feasible={summary['ml_training_feasible']}")
    print(f"Reason: {summary['reason']}")
    print(f"Wrote feasibility report to {REPORT_PATH}")


if __name__ == "__main__":
    main()
