# SMARTPOLY Sensor Technical Reference

## 1. Core Environmental Sensors
SMARTPOLY monitors exactly four environmental inputs across its firmware, ML pipeline, stress advisory, database schema, and 3D Digital Twin:

| Parameter | Sensor Hardware | Interface / Pin | Unit | Valid Firmware & ML Range | Database Field |
|---|---|---|---|---|---|
| **Temperature** | **SHT31** Digital Temp/RH Sensor | I2C (`0x44`, `SDA=D2/GPIO4`, `SCL=D1/GPIO5`) | °C | `-20.0` to `85.0 °C` (field schema: `-10.0` to `60.0 °C`) | `temperature` |
| **Relative Humidity** | **SHT31** Digital Temp/RH Sensor | I2C (`0x44`, `SDA=D2/GPIO4`, `SCL=D1/GPIO5`) | `%` | `0.0` to `100.0 %` | `humidity` |
| **Soil Moisture** | **FC-28** Resistive Soil Moisture Probe | Analog (`A0`, 10-bit ADC `0–1023`) | `%` (uncalibrated) / `% SWC/FC` (calibrated) | `0.0` to `100.0 %` (`0–1023` ADC) | `soil_moisture` |
| **Light Intensity** | **BH1750** Ambient Light Sensor | I2C (`0x23`, `CONTINUOUS_HIGH_RES_MODE`) | `lux` | `0` to `200,000 lux` | `light` (DB) / `light_intensity` (API) |

> **Important Note on BH1750 vs. LDR**: Documentation strings in `backend/smartpoly_kb.py` mention `BH1750 / LDR` conceptually for general awareness, while the actual hardware firmware (`esp8266_smartpoly_fan.ino`), ML pipeline (`ml/fan_control/feature_config.py`), and frontend stress/advisor components standardize specifically on the **BH1750** digital I2C lux sensor at address `0x23`.

## 2. Measurement Ranges & Simulator Bounds (`backend/sensor_simulator.py`)
When physical hardware is offline and simulation mode is active, `generate_sensor_data()` produces uniform random readings every `2.0` seconds:
- **Node ID**: `"ZONE_01"`
- **Temperature**: `25.00` to `38.00 °C` (rounded to 2 decimals)
- **Humidity**: `45.00` to `85.00 %` (rounded to 2 decimals)
- **Light Intensity**: `500` to `3000 lux` (integer)
- **Soil Moisture**: `20.00` to `80.00 %` (rounded to 2 decimals)

## 3. Sensor Calibration & Provenance Distinctions

### 3.1 FC-28 Soil Moisture Calibration (`esp8266_smartpoly_fan.ino` & `ml/calibration.py`)
- **Firmware Linear Mapping (`readFc28SoilPercent`)**:
  - Uses dry-air baseline `FC28_DRY_ADC = 920` and immersed-water baseline `FC28_WET_ADC = 340`:
    ```cpp
    float pct = 100.0f * (float)(FC28_DRY_ADC - rawAdcOut) / (float)(FC28_DRY_ADC - FC28_WET_ADC);
    ```
  - Clamped to `[0.0, 100.0]`. Returns `NAN` if `rawAdcOut < 0 || rawAdcOut > 1023`.
- **Scientific Distinction (`ml/calibration.py`)**:
  - Uncalibrated FC-28 resistive percentages measure electrical resistance between dry air and water, **not** true gravimetric Soil Water Capacity (`% SWC / Field Capacity`) used in agronomic drought studies such as Toth et al. (2026).
  - `FC28CalibrationProfile` and `fc28_adc_to_swc_pct()` implement piecewise-linear conversion from empirical `(fc28_adc, gravimetric_swc_pct)` points requiring at least **3 distinct ADC calibration points** (`0–1023` ADC, `0–120% SWC`) collected on oven-dry (`105 °C`) vs. 24-hour drained Field Capacity potting mix from the `60 x 40 cm` SMARTPOLY tray.
  - Because physical potting-mix calibration measurements have **not yet been logged**, `is_calibrated` defaults to `False` and hardware water-stress assessment remains `UNAVAILABLE` unless calibrated or running in simulated demo mode.

### 3.2 Light Unit Integrity: Lux vs. PPFD (`ml/preprocess.py`, `ml/research_advisory.py`)
- Physical SMARTPOLY hardware measures photometric illuminance in **lux** via BH1750.
- Published Tulsi research studies (Walters & Currey 2019; Chutimanukul et al. 2022) report photosynthetically active photon flux density (**PPFD** in `µmol/m²/s`).
- SMARTPOLY enforces strict unit separation: `light_intensity_lux` and `light_ppfd_umol_m2_s` are stored in separate dataset columns and never converted without an empirical spectrum-specific conversion factor.

## 4. Missing & Invalid Sensor Handling
- **Firmware**: `validateFourSensors(t, h, s, l)` rejects `NaN` or out-of-range values across all four sensors, prints `[SENSOR_FAULT]`, and forces the exhaust fan relay **OFF** (`applyRelayOutput(false, "invalid_or_missing_sensors")`).
- **Database (`backend/database.py`)**: `validate_sensor_payload(..., strict_fields=True)` enforces numeric finiteness, rejects booleans, checks `NODE_ID_PATTERN` (`^[A-Za-z0-9_-]{1,32}$`), rejects unexpected JSON keys (`SENSOR_ALLOWED_KEYS`), and rejects out-of-bounds values (`temperature` `[-20, 85]`, `humidity` `[0, 100]`, `light` `[0, 200000]`, `soil_moisture` `[0, 100]`).
- **ML & Stress Modules**: Missing or invalid inputs are never imputed as `0`; prediction is withheld as `unavailable` / `UNAVAILABLE`.
