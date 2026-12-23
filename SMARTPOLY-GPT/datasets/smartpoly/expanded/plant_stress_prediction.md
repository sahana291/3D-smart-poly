# Plant Stress Prediction & Research Advisory (`ml/research_advisory.py` & `PlantStressMonitor.jsx`)

## 1. Architecture & Scientific Stance
SMARTPOLY's **Plant Stress Monitor** evaluates real-time environmental stress across **four stress dimensions** for both **Tulsi** (*Ocimum tenuiflorum*) and **Rose** (*Rosa spp.*) using a transparent, pure-Python published-research reference engine (`evaluate_crop_research_advisory()` in `ml/research_advisory.py`).

- **No Synthetic Random Forest Stress Models**: Earlier synthetic-trained `.pkl` Random Forest stress artifacts were explicitly audited and removed (`ml/evaluation_report.md`, `ml/train.py`). The API sets `"advisory_type": "RESEARCH_REFERENCE_ONLY_NO_SYNTHETIC_ML"` and `"biological_validation_status": "NOT_BIOLOGICALLY_VALIDATED"`.
- **Simulation Tagging**: When active telemetry originates from the 2-second simulator (`mode != "HARDWARE"`), every stress indicator and API status carries `"PRELIMINARY / SIMULATION"` (`is_simulated_telemetry: true`).
- **Four Stress Dimensions**:
  1. **Heat Stress** — Temperature (`SHT31` °C)
  2. **Water Stress** — Soil Moisture (`FC-28` %)
  3. **Light Stress** — Light Intensity (`BH1750` lux)
  4. **Overall Plant Stress** — Composite stress indicator across Temperature, Soil Moisture, and Light (`0–100`)

## 2. Classification Thresholds & Scoring Formulas

### 2.1 Heat Stress (`_evaluate_thermal_zone`)
- **Tulsi (*Ocimum tenuiflorum*)** (referenced to Walters & Currey 2019, `doi:10.21273/HORTSCI12976-18`):
  - `< 15.0 °C`: `High` (score `67–100`, Cold stress zone)
  - `15.0 – < 20.0 °C`: `Moderate` (score `34–66`, Suboptimal cool zone)
  - `20.0 – 30.5 °C`: `Normal` / UI `LOW` (score `4–30`, Optimal warm zone centered at `26.5 °C`)
  - `> 30.5 – < 35.0 °C`: `Moderate` (score `34–66`, Elevated warmth zone)
  - `>= 35.0 °C`: `High` (score `67–100`, High heat stress zone)
- **Rose (*Rosa spp.*)**:
  - `< 10.0 °C`: `High` (`67–100`, Cold stress zone)
  - `10.0 – < 15.0 °C`: `Moderate` (`34–66`, Cool suboptimal zone)
  - `15.0 – 25.0 °C`: `Normal` / UI `LOW` (`5–28`, Cool-climate Rose optimum centered at `20.0 °C`)
  - `> 25.0 – < 35.0 °C`: `Moderate` (`34–66`, Warm zone above `25 °C` optimum)
  - `>= 35.0 °C`: `High` (`67–100`, High plains heat stress zone)

### 2.2 Water Stress (`_evaluate_water_zone` & `ml/calibration.py`)
- **Calibration Validation Gate**:
  - In `HARDWARE` mode, uncalibrated FC-28 readings fail calibration gating (`assess_soil_moisture_input()`) and return `UNAVAILABLE` unless paired with a verified `FC28CalibrationProfile` (`is_calibrated = True`, `>= 3` gravimetric calibration points).
  - In `SIMULATION` mode (`allow_simulated_inputs=True`), simulated `soil_moisture` values evaluate dynamically across:
    - `<= 32.0%`: `High` (`67–100`, Severe dry soil range)
    - `> 32.0% – <= 50.0%`: `Moderate` (`34–66`, Moderate drying range)
    - `> 50.0% – < 76.0%`: `Normal` / UI `LOW` (`5–30`, Balanced moisture centered at `63.0%`)
    - `76.0% – < 85.0%`: `Moderate` (`34–66`, High moisture range)
    - `>= 85.0%`: `High` (`67–100`, Excess moisture / waterlogging range)

### 2.3 Light Stress (`_evaluate_light_zone`)
- Requires valid BH1750 reading (`bh1750_attached` not `False` and numeric `light_intensity_lux`).
- When `mode != "HARDWARE"` (`is_simulated=True`) and `allow_simulated_inputs=True`, evaluates lux dynamically:
  - `< 800.0 lux`: `High` (`67–100`, Very low light intensity)
  - `800.0 – < 2800.0 lux`: `Moderate` (`34–66`, Moderate shade / low light)
  - `>= 2800.0 lux`: `Normal` / UI `LOW` (`4–28`, Adequate light exposure)
- In `HARDWARE` mode (`not is_simulated`), light stress currently returns `UNAVAILABLE` (`"Light stress thresholds require physical SMARTPOLY lux validation"`) until greenhouse lux thresholds are calibrated against physical plant trials.

### 2.4 Composite Overall Plant Stress Score (`0–100`) & Missing Input Rule
- **Strict Non-Imputation**: If **any** of the 3 evaluated dimensions (`temperature_c`, `soil_moisture`, `light_intensity_lux`) returns `UNAVAILABLE`, `overall_plant_stress` becomes `UNAVAILABLE` and `stress_score` becomes `None` (no zero-substitution).
- **Composite Formula**:
  - Risk ranking: `Normal (0) < Moderate (1) < High (2)`. Overall class is `High` if any dimension is `High`, `Moderate` if any dimension is `Moderate`, else `Normal`.
  - Numeric score (`0–100`): `round(0.45 * mean(heat, water, light scores) + 0.55 * max(heat, water, light scores))`, clamped strictly within `[0, 33]` (`Normal`/`LOW`), `[34, 66]` (`Moderate`), or `[67, 100]` (`High`).

## 3. UI Label Mapping (`src/components/PlantStressMonitor.jsx`)
- Maps backend risk levels cleanly: `"Normal"` -> **`LOW`** (green `#237A45`), `"Moderate"` -> **`MODERATE`** (amber `#E6A23C`), `"High"` -> **`HIGH`** (red `#D64545`), missing -> **`UNAVAILABLE`** (grey `#B8BEB4`).
- Also supports local fallback calculation (`computeLocalCompositeScore`) solely from valid telemetry if `/api/advisory/*` fails temporarily, while preserving `UNAVAILABLE` whenever temperature, soil moisture, or BH1750 light lux is missing or `NaN`.
