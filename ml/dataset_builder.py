"""
Builds the SMARTPOLY Tulsi (Ocimum tenuiflorum) research-only reference dataset.

Strategy update:
- Contains ONLY the 11 genuine published literature records (`Walters & Currey 2019`,
  `Chutimanukul et al. 2022`, `Toth et al. 2026`).
- Zero synthetic rows and zero illustrative author-constructed scenarios.
- Unmeasured sensors and unmeasured stress targets remain NaN (never fabricated).
- PPFD (`light_ppfd_umol_m2_s`) is strictly separated from lux (`light_intensity_lux`).
- Gravimetric `% SWC/FC` (`gravimetric_swc_pct`) is strictly separated from uncalibrated
  FC-28 resistive percentage (`soil_moisture_pct`).
"""

import csv
import math
from pathlib import Path

OUTPUT_CSV = Path(__file__).resolve().parent / "data" / "tulsi_environmental_dataset.csv"

FIELDNAMES = [
    "record_id",
    "episode_id",
    "step_index",
    "record_source",
    "label_provenance",
    "source_citation",
    "source_url",
    "provenance_notes",
    "temperature_c",
    "humidity_pct",
    "soil_moisture_pct",
    "gravimetric_swc_pct",
    "soil_measurement_basis",
    "light_intensity_lux",
    "light_ppfd_umol_m2_s",
    "light_measurement_unit",
    "growth_stage",
    "heat_stress_risk",
    "water_stress_risk",
    "light_stress_risk",
    "overall_plant_stress",
    "fan_action",
]


def _is_missing(value: float | None) -> bool:
    return value is None or (isinstance(value, float) and math.isnan(value))


def derive_heat_stress_label(temp_c: float | None) -> str | None:
    """
    Research-informed thermal advisory zones based on Walters & Currey (2019)
    (Tb ~ 10.9 C, linear biomass accumulation up to 29 C, decline by 35 C).
    Returns None when temperature is missing.
    """
    if _is_missing(temp_c):
        return None
    if temp_c >= 35.0 or temp_c < 15.0:
        return "High"
    if temp_c >= 31.0 or temp_c < 20.0:
        return "Moderate"
    return "Normal"


def derive_water_stress_label(swc_pct: float | None) -> str | None:
    """
    Evaluates gravimetric Soil Water Capacity (% SWC/FC) zones anchored to
    Toth et al. (2026) (70% well-watered control, 50% moderate drought, 30% severe drought).
    Must NOT be called on uncalibrated FC-28 resistive readings.
    """
    if _is_missing(swc_pct):
        return None
    if swc_pct <= 32.0 or swc_pct >= 85.0:
        return "High"
    if swc_pct <= 50.0 or swc_pct >= 76.0:
        return "Moderate"
    return "Normal"


def derive_fan_hysteresis_label(temp_c: float | None) -> str | None:
    """
    Deterministic SMARTPOLY fan control rule:
    >= 32 C -> FAN_ON, <= 28 C -> FAN_OFF, (28, 32) -> MAINTAIN_STATE.
    """
    if _is_missing(temp_c):
        return None
    if temp_c >= 32.0:
        return "FAN_ON"
    if temp_c <= 28.0:
        return "FAN_OFF"
    return "MAINTAIN_STATE"


def build_literature_anchors() -> list[dict]:
    """Returns exactly the 11 published literature anchor records with honest missing values."""
    records: list[dict] = []

    # 1. Walters & Currey (2019), HortScience 54(11):1915-1920 — 5 chamber temperature treatments
    walters_doi = "https://doi.org/10.21273/HORTSCI12976-18"
    walters_cite = "Walters & Currey (2019), HortScience 54(11):1915-1920"
    for idx, (temp_c, ppfd, note) in enumerate(
        [
            (11.0, 268.0, "Chamber temperature setpoint 11 C (Tb~10.9 C; reported PPFD 268 umol/m2/s)"),
            (17.0, 366.0, "Chamber temperature setpoint 17 C (suboptimal cool; reported PPFD 366 umol/m2/s)"),
            (23.0, 366.0, "Chamber temperature setpoint 23 C (linear growth; reported PPFD 366 umol/m2/s)"),
            (29.0, 366.0, "Chamber temperature setpoint 29 C (peak fresh-mass gain; PPFD 366 umol/m2/s)"),
            (35.0, 366.0, "Chamber temperature setpoint 35 C (superoptimal mass decline; PPFD 366 umol/m2/s)"),
        ],
        start=1,
    ):
        records.append(
            {
                "episode_id": f"LIT_WALTERS_2019_{idx}",
                "step_index": 0,
                "record_source": "published_literature_anchor",
                "label_provenance": "published_experimental_treatment_temperature",
                "source_citation": walters_cite,
                "source_url": walters_doi,
                "provenance_notes": note,
                "temperature_c": temp_c,
                "humidity_pct": None,
                "soil_moisture_pct": None,
                "gravimetric_swc_pct": None,
                "soil_measurement_basis": "unavailable_not_measured",
                "light_intensity_lux": None,
                "light_ppfd_umol_m2_s": ppfd,
                "light_measurement_unit": "PPFD_umol_m2_s",
                "growth_stage": 2,
                "heat_stress_risk": derive_heat_stress_label(temp_c),
                "water_stress_risk": None,
                "light_stress_risk": None,
                "overall_plant_stress": None,
                "fan_action": derive_fan_hysteresis_label(temp_c),
            }
        )

    # 2. Chutimanukul et al. (2022), Frontiers in Plant Science — PFAL hydroponic operating regime
    pfal_doi = "https://doi.org/10.3389/fpls.2022.1008917"
    pfal_cite = "Chutimanukul et al. (2022), Frontiers in Plant Science (PMC9634403)"
    for idx, (temp_c, rh_pct, ppfd, note) in enumerate(
        [
            (25.0, 70.0, 200.0, "PFAL lower operating regime bound (25-30 C, 70-75% RH, ~200 umol/m2/s LED; hydroponic)"),
            (27.5, 72.5, 200.0, "PFAL midpoint operating regime summary (~25-30 C, 70-75% RH, ~200 umol/m2/s LED)"),
            (30.0, 75.0, 200.0, "PFAL upper operating regime bound (25-30 C, 70-75% RH, ~200 umol/m2/s LED; hydroponic)"),
        ],
        start=1,
    ):
        records.append(
            {
                "episode_id": f"LIT_CHUTIMANUKUL_2022_{idx}",
                "step_index": 0,
                "record_source": "published_literature_anchor",
                "label_provenance": "published_pfal_operating_regime_setpoint",
                "source_citation": pfal_cite,
                "source_url": pfal_doi,
                "provenance_notes": note,
                "temperature_c": temp_c,
                "humidity_pct": rh_pct,
                "soil_moisture_pct": None,
                "gravimetric_swc_pct": None,
                "soil_measurement_basis": "unavailable_hydroponic",
                "light_intensity_lux": None,
                "light_ppfd_umol_m2_s": ppfd,
                "light_measurement_unit": "PPFD_umol_m2_s",
                "growth_stage": 3,
                "heat_stress_risk": derive_heat_stress_label(temp_c),
                "water_stress_risk": None,
                "light_stress_risk": None,
                "overall_plant_stress": None,
                "fan_action": derive_fan_hysteresis_label(temp_c),
            }
        )

    # 3. Toth et al. (2026), Horticulturae 12(4):470 — gravimetric % SWC/FC treatments
    toth_doi = "https://doi.org/10.3390/horticulturae12040470"
    toth_cite = "Toth et al. (2026), Horticulturae 12(4):470"
    for idx, (swc_pct, water_lbl, note) in enumerate(
        [
            (70.0, "Normal", "70% gravimetric SWC/FC well-watered control pot treatment (not FC-28 %)"),
            (50.0, "Moderate", "50% gravimetric SWC/FC moderate drought pot treatment (not FC-28 %)"),
            (30.0, "High", "30% gravimetric SWC/FC severe drought pot treatment (not FC-28 %)"),
        ],
        start=1,
    ):
        records.append(
            {
                "episode_id": f"LIT_TOTH_2026_{idx}",
                "step_index": 0,
                "record_source": "published_literature_anchor",
                "label_provenance": "published_experimental_treatment_swc",
                "source_citation": toth_cite,
                "source_url": toth_doi,
                "provenance_notes": note,
                "temperature_c": None,
                "humidity_pct": None,
                "soil_moisture_pct": None,
                "gravimetric_swc_pct": swc_pct,
                "soil_measurement_basis": "gravimetric_SWC_FC_pct",
                "light_intensity_lux": None,
                "light_ppfd_umol_m2_s": None,
                "light_measurement_unit": "unavailable",
                "growth_stage": 3,
                "heat_stress_risk": None,
                "water_stress_risk": water_lbl,
                "light_stress_risk": None,
                "overall_plant_stress": None,
                "fan_action": None,
            }
        )

    return records


def build_dataset(output_path: Path = OUTPUT_CSV) -> list[dict]:
    records = build_literature_anchors()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDNAMES)
        writer.writeheader()
        for idx, rec in enumerate(records, start=1):
            row = {"record_id": idx, **rec}
            writer.writerow({k: ("" if v is None else v) for k, v in row.items()})
    return records


if __name__ == "__main__":
    rows = build_dataset()
    print(f"Saved research-only dataset to {OUTPUT_CSV} ({len(rows)} published literature rows)")
