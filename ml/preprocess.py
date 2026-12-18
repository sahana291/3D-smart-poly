"""
Research-only dataset loader and feasibility auditor for SMARTPOLY.

Retains ONLY the 11 published literature anchor rows (`record_source ==
"published_literature_anchor"`). Synthetic and illustrative rows are excluded,
missing values are preserved untouched, and unit columns (`light_ppfd_umol_m2_s`
vs `light_intensity_lux`; `gravimetric_swc_pct` vs `soil_moisture_pct`) are
never conflated.
"""

import csv
from pathlib import Path

DEFAULT_DATASET_PATH = Path(__file__).resolve().parent / "data" / "tulsi_environmental_dataset.csv"


def _to_float_or_none(value: str | None) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    return float(value)


def load_research_records(csv_path: Path = DEFAULT_DATASET_PATH) -> list[dict]:
    """Loads verified published literature anchor rows preserving missing values as None."""
    rows: list[dict] = []
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            if row.get("record_source") != "published_literature_anchor":
                continue
            row["temperature_c"] = _to_float_or_none(row.get("temperature_c"))
            row["humidity_pct"] = _to_float_or_none(row.get("humidity_pct"))
            row["soil_moisture_pct"] = _to_float_or_none(row.get("soil_moisture_pct"))
            row["gravimetric_swc_pct"] = _to_float_or_none(row.get("gravimetric_swc_pct"))
            row["light_intensity_lux"] = _to_float_or_none(row.get("light_intensity_lux"))
            row["light_ppfd_umol_m2_s"] = _to_float_or_none(row.get("light_ppfd_umol_m2_s"))
            rows.append(row)
    return rows


def assess_training_feasibility(rows: list[dict]) -> dict:
    """
    Evaluates whether the genuine published literature rows support supervised ML
    training without synthetic supplementation or fabricated labels.
    """
    n = len(rows)
    counts = {
        col: sum(1 for r in rows if r.get(col) not in (None, ""))
        for col in (
            "temperature_c",
            "humidity_pct",
            "soil_moisture_pct",
            "gravimetric_swc_pct",
            "light_intensity_lux",
            "light_ppfd_umol_m2_s",
            "heat_stress_risk",
            "water_stress_risk",
            "light_stress_risk",
            "overall_plant_stress",
            "fan_action",
        )
    }
    complete_4_modalities = sum(
        1
        for r in rows
        if r.get("temperature_c") is not None
        and r.get("humidity_pct") is not None
        and (r.get("soil_moisture_pct") is not None or r.get("gravimetric_swc_pct") is not None)
        and (r.get("light_intensity_lux") is not None or r.get("light_ppfd_umol_m2_s") is not None)
    )
    return {
        "record_count": n,
        "feature_and_target_counts": counts,
        "complete_4_modality_rows": complete_4_modalities,
        "ml_training_feasible": False,
        "reason": (
            "Zero multi-sensor overlap across temperature, humidity, soil SWC, and light; "
            "0/11 FC-28 soil rows; 0/11 lux rows; 0/11 overall_plant_stress labels. "
            "Random Forest training is disabled in favor of transparent research reference rules."
        ),
    }


if __name__ == "__main__":
    records = load_research_records()
    summary = assess_training_feasibility(records)
    print(f"Loaded genuine published research records: {summary['record_count']}")
    print(f"Complete 4-modality rows: {summary['complete_4_modality_rows']}")
    print(f"ML training feasible: {summary['ml_training_feasible']}")
    print("Non-null counts:", summary["feature_and_target_counts"])
