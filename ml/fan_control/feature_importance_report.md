# SMARTPOLY Fan Control — Feature Importance Report

- **Model Version**: `RF-FAN-1.0.0`
- **Dataset Type**: `EXPERIMENTAL_SYNTHETIC_DATA`

## Engineered Model Feature Importances (Gini)
| Feature | Importance | Mandatory Sensor Source |
|---|---|---|
| `temperature` | 0.391073 | SHT31 Temperature (°C) |
| `temp_humidity_stress` | 0.151988 | SHT31 Temperature × Humidity |
| `solar_drying_demand` | 0.113569 | BH1750 Light × FC-28 Soil Dryness |
| `light_intensity` | 0.098318 | BH1750 Light Intensity (lux) |
| `humidity` | 0.082131 | SHT31 Humidity (%) |
| `soil_moisture` | 0.082030 | FC-28 Soil Moisture (%) |
| `vpd_kpa` | 0.080890 | SHT31 Temperature + Humidity (VPD kPa) |
