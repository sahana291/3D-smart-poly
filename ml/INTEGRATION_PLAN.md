# SMARTPOLY Research-Reference Advisory Integration Plan

## 1. Status of ML Training vs. Research Baseline
- **Active Research Dataset ([ml/data/tulsi_environmental_dataset.csv](ml/data/tulsi_environmental_dataset.csv))**: `11` genuine published literature records only (`Walters & Currey 2019`, `Chutimanukul et al. 2022`, `Toth et al. 2026`). Synthetic records (`760`), illustrative TNAU scenarios (`3`), and synthetic-trained `.pkl` Random Forests have been removed.
- **Advisory Engine ([ml/research_advisory.py](ml/research_advisory.py))**: Pure-Python stateless advisory requiring zero `scikit-learn`/`pandas`/`numpy` runtime dependencies.

## 2. Read-Only Backend Integration (`backend/api.py`)
- `GET /api/advisory/tulsi` uses `get_telemetry_snapshot(history_limit=1)` and passes latest telemetry + `mode` (`SIMULATION` vs `HARDWARE`) to `evaluate_tulsi_research_advisory()`.
- **Simulation Tagging**: Displays `PRELIMINARY / SIMULATION` when current website readings are simulated (`mode != "HARDWARE"`).
- **Unavailable Telemetry**: Displays `UNAVAILABLE` for missing/uncalibrated BH1750 light intensity, uncalibrated FC-28 soil moisture (`ml/calibration.py`), and multi-modal `overall_plant_stress`.
- **Fan Safety**: Preserves `>= 32 C -> ON`, `<= 28 C -> OFF` deterministic hysteresis as authoritative controller.

## 3. Future Real Hardware & Plant Observation Collection (`ml/field_schema.py`)
- Store real ESP8266 sensor + independent plant stress observations exclusively in `ml/data/tulsi_field_observations_template.csv` (validated against `ml/data/tulsi_field_observations_schema.json`), rejecting `SIMULATION` rows.
