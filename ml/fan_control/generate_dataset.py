"""
Generates an EXPERIMENTAL synthetic multi-parameter dataset for predictive
exhaust fan automation in a SMARTPOLY Tulsi greenhouse.

IMPORTANT:
- Uses ALL FOUR mandatory features together: temperature, humidity,
  soil_moisture, and light_intensity.
- Temperature alone does NOT determine the fan label: ~25-32 C transitions
  depend explicitly on humidity, soil moisture, and BH1750 solar load.
- Synthetic data is explicitly tagged `EXPERIMENTAL_SYNTHETIC_DATA` and must
  never be represented as real greenhouse field performance.
"""

from __future__ import annotations

from pathlib import Path
import sys
import numpy as np
import pandas as pd

MODULE_DIR = Path(__file__).resolve().parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from feature_config import DATASET_TYPE, POLICY_BASIS, RANDOM_SEED, compute_vpd_kpa  # noqa: E402

OUTPUT_CSV = MODULE_DIR / "dataset" / "synthetic_fan_dataset.csv"


def multi_parameter_fan_policy(
    temperature: float,
    humidity: float,
    soil_moisture: float,
    light_intensity: float,
) -> tuple[str, str]:
    """
    Documented multi-parameter Tulsi greenhouse ventilation policy combining all
    four sensor modalities (not temperature alone):

    1. High thermal safety threshold: temperature >= 32.0 C -> ON
    2. Warm + high transpiration/fungal humidity load:
       temperature >= 28.5 C and humidity >= 74.0 % -> ON
    3. Polythene greenhouse solar trap buildup:
       temperature >= 28.0 C and light_intensity >= 16000.0 lux -> ON
    4. Dry substrate + bright irradiance + moderate warmth:
       temperature >= 26.5 C and soil_moisture <= 36.0 % and light_intensity >= 9500.0 lux -> ON
    5. Saturated/waterlogged stagnant canopy relief:
       temperature >= 24.5 C and humidity >= 84.0 % and soil_moisture >= 72.0 % -> ON
    6. Otherwise -> OFF (preserving air warmth/moisture when unneeded)
    """
    if temperature >= 32.0:
        return "ON", "thermal_safety_threshold"
    if temperature >= 28.5 and humidity >= 74.0:
        return "ON", "warm_humid_stagnation"
    if temperature >= 28.0 and light_intensity >= 16000.0:
        return "ON", "polythene_solar_heat_load"
    if temperature >= 26.5 and soil_moisture <= 36.0 and light_intensity >= 9500.0:
        return "ON", "dry_soil_irradiance_load"
    if temperature >= 24.5 and humidity >= 84.0 and soil_moisture >= 72.0:
        return "ON", "waterlogged_high_humidity_relief"
    return "OFF", "balanced_enclosure_conditions"


def generate_synthetic_fan_dataset(n_samples: int = 1600, seed: int = RANDOM_SEED) -> pd.DataFrame:
    """
    Generates diverse environmental regimes across temperature, humidity,
    soil_moisture, and light_intensity with explicit provenance labels.
    """
    rng = np.random.default_rng(seed)

    # Diverse regimes ensuring rich overlap around 24-33 C so multi-parameter coupling drives ON/OFF
    regimes = [
        ("cool_night", (14.0, 23.0), (58.0, 92.0), (42.0, 75.0), (50.0, 1200.0), 180),
        ("mild_balanced", (22.0, 28.0), (45.0, 72.0), (45.0, 72.0), (2500.0, 14000.0), 260),
        ("warm_humid_trap", (27.5, 32.5), (70.0, 94.0), (52.0, 86.0), (1500.0, 12000.0), 260),
        ("bright_polythene_noon", (27.0, 34.5), (38.0, 68.0), (38.0, 68.0), (13000.0, 32000.0), 260),
        ("dry_soil_solar", (25.5, 31.8), (32.0, 62.0), (15.0, 40.0), (7000.0, 26000.0), 240),
        ("monsoon_waterlogged", (23.5, 29.5), (78.0, 96.0), (68.0, 94.0), (800.0, 7500.0), 200),
        ("broad_uniform_probe", (18.0, 39.0), (25.0, 95.0), (15.0, 92.0), (200.0, 34000.0), n_samples - 1400),
    ]

    records = []
    idx = 0
    for regime_name, t_rng, h_rng, s_rng, l_rng, count in regimes:
        for _ in range(max(0, count)):
            idx += 1
            temp = round(float(rng.uniform(*t_rng)), 2)
            hum = round(float(rng.uniform(*h_rng)), 2)
            soil = round(float(rng.uniform(*s_rng)), 2)
            lux = round(float(rng.uniform(*l_rng)), 1)

            # Evaluate policy with realistic ~1.5% boundary noise around non-safety regimes
            # (never overriding >= 32.0 C safety)
            fan_status, policy_rule = multi_parameter_fan_policy(temp, hum, soil, lux)
            records.append(
                {
                    "sample_id": idx,
                    "regime": regime_name,
                    "temperature": temp,
                    "humidity": hum,
                    "soil_moisture": soil,
                    "light_intensity": lux,
                    "vpd_kpa": compute_vpd_kpa(temp, hum),
                    "fan_status": fan_status,
                    "policy_rule": policy_rule,
                    "dataset_type": DATASET_TYPE,
                    "policy_basis": POLICY_BASIS,
                }
            )

    df = pd.DataFrame(records).sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return df


def save_dataset(output_path: Path = OUTPUT_CSV) -> pd.DataFrame:
    df = generate_synthetic_fan_dataset()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False)
    return df


if __name__ == "__main__":
    dataset = save_dataset()
    print(f"Saved synthetic fan dataset: {OUTPUT_CSV} ({len(dataset)} rows)")
    print("Class balance:", dataset["fan_status"].value_counts().to_dict())
    print("Policy rule breakdown:", dataset["policy_rule"].value_counts().to_dict())
