# SMARTPOLY Multi-Parameter Predictive Fan Control (`ml/fan_control`)

## Overview
This module implements an **experimental** `RandomForestClassifier` (`scikit-learn`) for predicting exhaust fan ventilation (`ON` / `OFF`) using **all four mandatory greenhouse sensors together**:

| Feature | Sensor | Unit | Valid Range |
|---|---|---|---|
| `temperature` | SHT31 | °C | -20 to 85 |
| `humidity` | SHT31 | % | 0 to 100 |
| `soil_moisture` | FC-28 | % | 0 to 100 |
| `light_intensity` | BH1750 | Lux | 0 to 200,000 |

- If any mandatory sensor is missing, invalid, or out-of-bounds, prediction is strictly withheld (`status = "unavailable"`). Zero is never substituted for missing telemetry.
- Deterministic temperature safety hysteresis (`>= 32.0 °C -> ON`, `<= 28.0 °C -> OFF`, previous state held inside `28–32 °C`) remains an independent hardware safeguard.
- Model predictions are labeled **`EXPERIMENTAL_SYNTHETIC_DATA`** and must not be represented as validated real-world greenhouse performance without physical hardware field trials.

## Training & Evaluation Commands
```powershell
python ml/fan_control/generate_dataset.py
python ml/fan_control/train_model.py
python ml/fan_control/evaluate_model.py
python ml/fan_control/predict.py --temp 30.2 --humidity 78 --soil 55 --light 18500
```
