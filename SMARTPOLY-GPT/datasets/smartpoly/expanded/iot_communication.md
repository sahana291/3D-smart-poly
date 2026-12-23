# IoT Communication Protocols & Telemetry Flow

## 1. Supported Hardware Ingestion Channels
SMARTPOLY implements two distinct physical communication paths plus an internal 2-second simulation loop:

1. **WiFi HTTPS REST Telemetry (`esp8266_smartpoly_fan.ino` -> FastAPI Cloud/Local API)** — Primary production-ready IoT link.
2. **USB Serial Line Telemetry (`backend/esp32_receiver.py`)** — Local wired serial bridge over `COM3` at `115200` baud (intended for local bench/ESP32 testing, writing to local SQLite/configured DB).

## 2. WiFi HTTPS Hardware Protocol (`POST /api/fan-control/hardware`)
- **Transport**: HTTPS (`WiFiClientSecure` + `ESP8266HTTPClient`) every `2000 ms`.
- **Authentication**: Request header `X-Device-Token: <SMARTPOLY_DEVICE_TOKEN>`, verified via constant-time `hmac.compare_digest` in `require_device_access()` (`backend/api.py`). Five minutes IP lockout applies after `10` failed auth attempts (`AUTH_FAIL_LIMIT_PER_5MIN = 10`, `AUTH_LOCKOUT_SECONDS = 300`).
- **Rate Limiting & Payload Limit**:
  - Client IP sliding-window write rate limit: `SMARTPOLY_WRITE_RATE_LIMIT` (default `5` writes/min, configurable in production env vars when using 2s ESP8266 polling!). Note: at `2000 ms` polling (`30` requests/min), `SMARTPOLY_WRITE_RATE_LIMIT` must be raised above `30` on Render when physical ESP8266 hardware is connected so valid 2-second POSTs do not receive HTTP `429`.
  - Maximum body size: `MAX_REQUEST_BODY_BYTES = 4096` bytes.

### 2.1 Request JSON Schema (`HardwareTelemetryRequest`, `extra="forbid"`)
```json
{
  "node_id": "ESP8266_01",
  "temperature": 30.45,
  "humidity": 76.20,
  "soil_moisture": 52.10,
  "light_intensity": 14800.0,
  "actual_fan_status": "OFF"
}
```
Validation rules:
- `node_id`: matches `^[A-Za-z0-9_-]{1,32}$`
- `temperature`: finite float in `[-20.0, 85.0]`
- `humidity`: finite float in `[0.0, 100.0]`
- `soil_moisture`: finite float in `[0.0, 100.0]`
- `light_intensity`: finite float in `[0.0, 200000.0]`
- `actual_fan_status`: `"ON"` or `"OFF"`

### 2.2 Response JSON Format
FastAPI stores the reading (`insert_sensor_data`), switches system metadata mode to `"HARDWARE"` (`esp8266_http (<node_id>)`), runs `RF-FAN-1.0.0`, logs to `fan_prediction_history`, and responds with HTTP `200`:
- `prediction`: `"ON"` or `"OFF"` (ML suggestion)
- `confidence`: float `[0.0, 1.0]`
- `recommended_relay_status`: `"ON"` if `temperature >= 32.0`, `"OFF"` if `temperature <= 28.0`, else `prediction`
- `min_switch_hold_ms`: `15000`
- `relay_confirmed`, `pending_command`, `safety_override_status`, `safety_rule_state`, `sensor_availability`, `model_version` (`"RF-FAN-1.0.0"`), `dataset_type` (`"EXPERIMENTAL_SYNTHETIC_DATA"`).

## 3. USB Serial Ingestion (`backend/esp32_receiver.py`)
- Reads newline-terminated UTF-8 JSON objects via `pyserial` (`SMARTPOLY_SERIAL_PORT` default `"COM3"`, `SMARTPOLY_BAUD_RATE` default `115200`).
- **Safety Guards**:
  - Caps line read at `MAX_SERIAL_LINE_BYTES = 1024` bytes; oversized frames are dropped.
  - Rejects non-dict JSON, validates fields strictly via `insert_sensor_data(data, strict_fields=True)` (`node_id`, `temperature`, `humidity`, `light`, `soil_moisture`, `fan_status`).
  - Sets `system_status.mode = "HARDWARE"` and stops `SimulationEngine.step()` from overwriting real hardware data with simulated values.

## 4. Frontend Telemetry Polling (`src/hooks/useSensorTelemetry.js`)
- Polls `7` backend JSON endpoints in parallel every `2000 ms` (`POLL_INTERVAL_MS = 2000`, `REQUEST_TIMEOUT_MS = 8000`, `cache: 'no-store'`):
  1. `/api/sensors/latest`
  2. `/api/system/status`
  3. `/api/plant/growth`
  4. `/api/sensors/history?limit=40`
  5. `/api/advisory/tulsi`
  6. `/api/advisory/rose`
  7. `/api/fan-control/latest`
- Outdoor weather refreshes separately every `5` minutes (`WEATHER_REFRESH_MS = 300000`, backend timeout `15000 ms`, direct Open-Meteo fallback timeout `10000 ms`).
