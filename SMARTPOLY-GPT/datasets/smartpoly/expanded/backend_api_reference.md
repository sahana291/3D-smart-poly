# Backend API Reference (`backend/api.py`)

> **Architecture Verification Note**: SMARTPOLY's backend is implemented in **Python FastAPI (`0.141.1`) + Uvicorn (`0.46.0`)** inside `backend/api.py` — **not** Node.js/Express.

## 1. Security, CORS & Rate-Limiting Middleware
- **CORS (`CORSMiddleware`)**: Outermost ASGI middleware reading comma-separated HTTPS origins from `SMARTPOLY_ALLOWED_ORIGINS` (dev defaults allow `localhost`/`127.0.0.1` ports `5173`, `5174`, `4173`; wildcard `*` origins are stripped). Allows methods `["GET", "POST"]` and headers `["Content-Type", "X-Admin-Token", "X-Device-Token"]`.
- **Rate Limiting (`SlidingWindowLimiter`)**:
  - Read routes: `SMARTPOLY_READ_RATE_LIMIT` (default `240` requests/min/IP).
  - Write routes: `SMARTPOLY_WRITE_RATE_LIMIT` (default `5` requests/min/IP).
  - Assistant chat (`POST /api/assistant/chat`): `CHAT_RATE_LIMIT_PER_MIN` (default `30` requests/min/IP).
  - Failed Auth Lockout: `AUTH_FAIL_LIMIT_PER_5MIN = 10` failures triggers a `300`-second HTTP `429` lockout.
- **Request Body Caps**: `MAX_REQUEST_BODY_BYTES = 4096` (`12288` for `/api/assistant/chat`).
- **Production Hardening**: OpenAPI (`/docs`, `/redoc`, `/openapi.json`) disabled when `SMARTPOLY_ENV=production`; `HTTP 503` returned cleanly if PostgreSQL `PoolError` occurs without leaking connection details.

## 2. Complete Endpoint Catalog (`13` Endpoints)

### 2.1 Sensor Telemetry & System Status
- **`GET /api/sensors/latest`**: Returns latest row (`id`, `node_id`, `temperature`, `humidity`, `light_intensity`, `soil_moisture`, `fan_status`, `timestamp`, `mode`, `data_source`, `fan_control_active`). Returns `503` if empty.
- **`GET /api/sensors/history?limit=50`** (`1 <= limit <= 500`): Returns `{count, mode, data_source, readings: [...]}`.
- **`GET /api/system/status`**: Health-check & metadata endpoint (`render.yaml` `healthCheckPath`). Returns `{simulation_status, mode, data_source, last_update, fan_status, fan_control_active, age_seconds, reset_requires_auth, database_backend}`.

### 2.2 Plant Growth & Stress Advisories
- **`GET /api/plant/growth`**: Returns current 5-stage accelerated growth state (`plant_type`, `current_stage`, `stage_number`, `growth_percentage`, `simulated_height_cm`, `scale_factor`, `simulation_age_seconds`, `next_stage_countdown_seconds`, `reset_counter`, `data_source`, `is_measured`).
- **`POST /api/plant/growth/reset`**: Protected by `require_admin_access` (`X-Admin-Token` using `hmac.compare_digest`; fail-closed `403` in production if token `< 24` chars or unset). Rejects non-empty request bodies (`400`). Resets simulation back to Stage 1 `SEEDLING`.
- **`GET /api/advisory/tulsi`** & **`GET /api/advisory/rose`**: Calls `evaluate_crop_research_advisory()` over latest telemetry (`heat_stress`, `water_stress`, `light_stress`, `overall_plant_stress`, `stress_score`, `fan_control`, `limitations`, `references`).

### 2.3 Predictive Fan Control & Hardware Ingestion
- **`GET /api/fan-control/latest?history_limit=10`** (`1..50`): Evaluates `RF-FAN-1.0.0` on latest DB reading without inserting a duplicate history row; includes recent `fan_prediction_history`.
- **`POST /api/fan-control/predict`**: Accepts `FanPredictRequest` (`temperature`, `humidity`, `soil_moisture`, `light_intensity`, `node_id`), validates bounds (returns `422` if invalid), runs `RF-FAN-1.0.0`, records snapshot in DB.
- **`POST /api/fan-control/hardware`**: Protected by `require_device_access` (`X-Device-Token`). Accepts `HardwareTelemetryRequest` (`node_id`, 4 sensors, `actual_fan_status`), inserts reading, switches mode to `"HARDWARE"`, records `fan_prediction_history`, and returns `recommended_relay_status` + `min_switch_hold_ms: 15000`.

### 2.4 Outdoor Weather, Agmarknet Markets & AI Assistant
- **`GET /api/weather/current?lat=&lon=&location=`**: Uses `OpenWeatherMap` if `SMARTPOLY_WEATHER_API_KEY` is set; otherwise queries **Open-Meteo** primary and falls back automatically to **MET Norway** (`User-Agent: SMARTPOLY-Greenhouse/1.0`), logging `HTTPError(status=...)`/`URLError(...)` cleanly, backed by 10-min cache (`600 s`) + 1-hour stale grace (`3600 s`).
- **`GET /api/market/prices?crop=tomato&state=Tamil Nadu`**: Queries Indian Govt **Agmarknet (`data.gov.in`)** using `SMARTPOLY_GOV_MARKET_API_KEY` (state -> fuzzy alias scan -> national fallback), cached 5 min, converting `₹/quintal` to `₹/kg`.
- **`POST /api/assistant/chat`**: Accepts `{message, history, preferred_language}` (`auto`/`en`/`ta`), injects live telemetry, stress, fan ML, weather, and mandi handlers, and enforces SMARTPOLY-only domain restrictions via `generate_smartpoly_reply()`.
