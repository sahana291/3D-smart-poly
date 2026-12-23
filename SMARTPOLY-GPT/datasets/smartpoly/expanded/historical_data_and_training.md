# Historical Data Audit & ML Training Pipeline

## 1. Research Dataset Audit (`ml/data/tulsi_environmental_dataset.csv`)
SMARTPOLY underwent a strict scientific and ML audit (`ml/preprocess.py`, `ml/train.py`, `ml/evaluation_report.md`):
- **Excluded Records**: `760` prior synthetic biological stress records and `3` illustrative TNAU scenarios were excluded from training because synthetic biological labels and uncalibrated unit conflations caused artificial accuracy inflation and data leakage.
- **Retained Genuine Records (`n = 11`)**: Only `11` rows with `record_source == "published_literature_anchor"` remain:
  1. **Walters & Currey (2019)** (*HortScience* 54(11):1915–1920, `doi:10.21273/HORTSCI12976-18`): `5` chamber temperature treatments (`11, 17, 23, 29, 35 °C`) with `PPFD = 268–366 µmol/m²/s` (`humidity_pct`, `soil_moisture_pct`, `light_intensity_lux` = missing/`NaN`).
  2. **Chutimanukul et al. (2022)** (*Frontiers in Plant Science*, `doi:10.3389/fpls.2022.1008917`): `3` PFAL hydroponic operating regime records (`25.0, 27.5, 30.0 °C`; `70.0, 72.5, 75.0% RH`; `PPFD = 200 µmol/m²/s`; hydroponic so soil = N/A).
  3. **Toth et al. (2026)** (*Horticulturae* 12(4):470, `doi:10.3390/horticulturae12040470`): `3` gravimetric pot Soil Water Capacity treatments (`70%, 50%, 30%` `gravimetric_swc_pct` labeled `Normal`, `Moderate`, `High` water stress; temp, RH, FC-28, lux = missing/`NaN`).

### 1.1 Feature & Label Completeness (`assess_training_feasibility()` in `ml/preprocess.py`)
| Column / Modality | Non-Null Count (`n = 11`) |
|---|---|
| `temperature_c` | `8 / 11` |
| `humidity_pct` | `3 / 11` |
| `soil_moisture_pct` (FC-28 resistive) | `0 / 11` |
| `gravimetric_swc_pct` (`% SWC/FC`) | `3 / 11` |
| `light_intensity_lux` (BH1750 lux) | `0 / 11` |
| `light_ppfd_umol_m2_s` (PPFD) | `8 / 11` |
| `heat_stress_risk` | `8 / 11` |
| `water_stress_risk` | `3 / 11` (1 per class) |
| `light_stress_risk` | `0 / 11` |
| `overall_plant_stress` | `0 / 11` |
| **Complete 4-Modality Rows** | **`0 / 11`** |

## 2. Why Plant-Stress Random Forest Training Is Intentionally Disabled (`ml/train.py`)
- Zero rows simultaneously measure temperature, relative humidity, soil moisture, and light.
- Zero rows contain BH1750 `lux` or FC-28 resistive readings; PPFD vs. lux and gravimetric `% SWC/FC` vs. FC-28 `%` are never conflated.
- `water_stress_risk` has only `3` rows (`1` per class), prohibiting k-fold cross-validation.
- Therefore `ml/train.py` writes the feasibility verdict `ml_training_feasible=False` to `ml/evaluation_report.md` and refuses to deploy a trained stress model until real multi-sensor field observations are collected.

## 3. Historical Data Schema for Future Hardware ML (`ml/field_schema.py`, `ml/data/tulsi_field_observations_schema.json`)
To enable future valid ML training inside the `60 × 40 cm` tray, `validate_field_observation_row()` enforces a strict 20-column schema (`ml/data/tulsi_field_observations_template.csv`):
- **Allowed Provenance (`data_origin`)**: Strictly `ESP8266_HARDWARE_VERIFIED` or `ESP32_HARDWARE_VERIFIED`. Rows tagged `SIMULATION` are rejected.
- **Sensor Columns**: `temperature_c` (`-10..60 °C`), `humidity_pct` (`0..100%`), `soil_moisture_adc` (`0..1023` raw 10-bit ADC), optional `soil_moisture_calibrated_swc_pct` (`0..120%` — requires `calibration_profile_id`), optional `light_intensity_lux` (`0..200000` — forbidden if `bh1750_attached` is false), `fan_status` (`ON`/`OFF`).
- **Independent Plant Labels**: `plant_height_cm` (`0.5..150`), `leaf_count` (`0..5000`), `growth_stage` (`1..5`), `wilting_score_0_3` (`0..3`), `leaf_chlorosis_score_0_3` (`0..3`), `stem_turgor_status`, `observed_stress_label` (`Normal`/`Moderate`/`High` — observed visually, never derived from sensor formulas), `stress_notes`, `observer_id`.

## 4. Fan Control ML Training Pipeline (`ml/fan_control/`)
In contrast to biological stress, fan automation telemetry was explicitly trained as an **experimental policy-learning Random Forest (`RF-FAN-1.0.0`)** on `1,600` synthetic samples (`ml/fan_control/dataset/synthetic_fan_dataset.csv`), split `80/20` (`1,280` train / `320` test), scaled via `StandardScaler` fit strictly on train, evaluated with 5-fold `StratifiedKFold`, and checked against a temperature-only ablation (`0.9812` vs `0.8281`). Historical runtime fan predictions are stored in PostgreSQL table `fan_prediction_history`.
