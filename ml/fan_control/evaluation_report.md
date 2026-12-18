# SMARTPOLY Multi-Parameter Fan Control — Evaluation Report

- **Generated (UTC)**: `2026-12-18T05:36:37.630712+00:00`
- **Model Version**: `RF-FAN-1.0.0`
- **Dataset Type**: `EXPERIMENTAL_SYNTHETIC_DATA` (experimental synthetic greenhouse policy; NOT real field measurements)
- **Mandatory Features Used**: `temperature, humidity, soil_moisture, light_intensity`
- **Train / Held-Out Test Rows**: `1280` / `320`

## Held-Out Test Metrics (Synthetic Policy Evaluation)
- **Grouped/Stratified 5-Fold CV Accuracy (Train)**: `0.9766 ± 0.0089`
- **Test Accuracy**: **0.9812**
- **Precision (ON)**: `0.9864`
- **Recall (ON)**: `0.9732`
- **F1-Score (ON / Macro)**: `0.9797` / `0.9811`
- **Temperature-Only Ablation Accuracy**: `0.8281` (gap `+0.1531` confirms multi-parameter policy dependence)

## Confusion Matrix (Held-Out Synthetic Test Set)
| Actual \ Predicted | OFF | ON |
|---|---|---|
| **OFF** | 169 | 2 |
| **ON** | 4 | 145 |

> **Scientific Disclaimer**: All accuracy, precision, recall, and F1 numbers above reflect recovery of the documented multi-parameter synthetic policy on synthetic samples. Real-world field accuracy requires hardware validation inside the physical greenhouse.
