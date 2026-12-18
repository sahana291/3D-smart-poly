# SMARTPOLY Tulsi Research-Only ML Feasibility & Advisory Report

Generated: 2026-12-17T15:44:01.007955+00:00

> **TRAINING STATUS: DISABLED (INSUFFICIENT GENUINE MULTI-SENSOR DATA).** Synthetic records (760) and illustrative TNAU scenarios (3) were removed, leaving **11 verified published literature records**. No Random Forest models are trained or deployed; synthetic `.pkl` artifacts were removed.

## 1. Genuine Published Research Dataset (`n = 11`)
- **Walters & Currey (2019)** ([DOI](https://doi.org/10.21273/HORTSCI12976-18)): `5` chamber temperature treatments (`11, 17, 23, 29, 35 C`), `PPFD = 268-366 umol/m2/s` (RH, soil, lux = `NaN`).
- **Chutimanukul et al. (2022)** ([DOI](https://doi.org/10.3389/fpls.2022.1008917)): `3` PFAL hydroponic operating bounds (`25.0-30.0 C`, `70.0-75.0% RH`, `PPFD = 200 umol/m2/s`; soil N/A, lux = `NaN`).
- **Toth et al. (2026)** ([DOI](https://doi.org/10.3390/horticulturae12040470)): `3` gravimetric pot Soil Water Capacity treatments (`70%, 50%, 30% SWC/FC`; temp, RH, FC-28, lux = `NaN`).

## 2. Feature & Target Availability Audit
- `temperature_c`: `8 / 11` present
- `humidity_pct`: `3 / 11` present
- `soil_moisture_pct` (FC-28 resistive): `0 / 11` present
- `gravimetric_swc_pct` (`% SWC/FC`): `3 / 11` present
- `light_intensity_lux` (BH1750 lux): `0 / 11` present
- `light_ppfd_umol_m2_s` (PPFD): `8 / 11` present
- `heat_stress_risk`: `8 / 11` present
- `water_stress_risk`: `3 / 11` present
- `light_stress_risk`: `0 / 11` present
- `overall_plant_stress`: `0 / 11` present
- Complete 4-modality rows: **`0 / 11`**

## 3. Why Random Forest Training Was Refused
1. Zero multi-sensor overlap (`0` rows measure soil moisture alongside temperature or humidity).
2. Zero lux rows (`0/11`) and zero uncalibrated/calibrated FC-28 rows (`0/11`); PPFD (`umol/m2/s`) and `% SWC/FC` are kept strictly in separate columns.
3. `water_stress_risk` has only `n = 3` (`1` sample per class), making cross-validation and held-out generalization impossible.
4. `overall_plant_stress` and `light_stress_risk` have `0/11` labels.

## 4. Active System Replacement (`ml/research_advisory.py`)
- Replaced forced RF prediction with transparent research-reference zones (`evaluate_tulsi_research_advisory`).
- Tags simulated website telemetry explicitly as `PRELIMINARY / SIMULATION`.
- Returns `UNAVAILABLE` for missing/uncalibrated BH1750 and uncalibrated FC-28 values.
- Preserves deterministic safety hysteresis (`>= 32.0 C -> ON`, `<= 28.0 C -> OFF`) as sole fan control authority.
