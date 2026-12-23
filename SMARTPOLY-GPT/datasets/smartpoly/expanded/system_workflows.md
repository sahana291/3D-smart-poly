# SMARTPOLY System Workflows

## 1. Local Development Startup Workflow
1. Activate Python environment (`.venv`) and install `requirements.txt` (plus `requirements-ml.txt` if retraining `ml/fan_control`).
2. Start simulation writer OR FastAPI API:
   - Option A (Standalone simulator + API): `python backend/receiver.py` + `uvicorn backend.api:app --reload --port 8000`
   - Option B (Managed simulator inside API): set `SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR=true` and run `uvicorn backend.api:app --port 8000`
   - Optional local Streamlit monitor: `streamlit run dashboard/app.py`
3. Start frontend: `npm run dev` (serves `http://localhost:5173`, proxying `/api/*` to `127.0.0.1:8000`).

## 2. Production Telemetry & Simulation Lifecycle
1. On FastAPI startup (`lifespan` in `backend/api.py`), `assert_production_database_configured()` verifies PostgreSQL `DATABASE_URL` (`SMARTPOLY_ENV=production`), `create_table()` ensures schema readiness, and `SimulationEngine.initialize_from_db()` restores saved `plant_growth` age and fan state.
2. Every `2.0 s`, `_managed_simulator_loop()` checks `system_status.mode`:
   - If `"HARDWARE"`, simulation yields so physical ESP8266 readings are never overwritten.
   - If `"SIMULATION"`, `generate_sensor_data()` emits synthetic values (`25–38°C`, `45–85% RH`, `500–3000 lux`, `20–80%` soil), applies `>=32°C ON / <=28°C OFF` hysteresis after `60s` arming, computes accelerated growth stage (`1–5`), persists via `persist_simulation_tick()`, and runs `prune_sensor_history()` every `300` ticks.
3. On shutdown, the background task stops before `close_db_pool()` drains active PostgreSQL connections cleanly.

## 3. ESP8266 Hardware Control & Cloud Sync Workflow
1. ESP8266 samples `SHT31`, `BH1750`, and `FC-28` every `2000 ms`.
2. `validateFourSensors()` verifies all 4 readings are finite and in range (forcing relay `OFF` on fault).
3. Reads actual GPIO relay pin (`readConfirmedRelayState()`).
4. If WiFi is connected, sends authenticated HTTPS `POST /api/fan-control/hardware` (`X-Device-Token`).
5. Backend stores reading, switches mode to `"HARDWARE"`, computes `RF-FAN-1.0.0` prediction + hysteresis override, records `fan_prediction_history`, and returns `recommended_relay_status`.
6. ESP8266 runs local `evaluateDeterministicSafety()` (guaranteeing `>=32°C ON` / `<=28°C OFF` even if WiFi drops) and actuates `D5` honoring `15000 ms` `MIN_RELAY_HOLD_MS`.

## 4. Plant Stress & Fan ML Evaluation Workflow
- `/api/advisory/tulsi` and `/api/advisory/rose` fetch latest telemetry + previous reading (for deadband `prev_fan_status`), evaluate thermal/water/light zones, compute composite `0–100` score when all 3 dimensions are valid, tag `PRELIMINARY / SIMULATION` or `UNAVAILABLE`, and attach deterministic fan status (`ml_override_allowed: False`).
- `/api/fan-control/latest` validates all 4 inputs (`validate_four_sensors`), computes `vpd_kpa`, `temp_humidity_stress`, `solar_drying_demand`, scales with `scaler_mean`/`scaler_scale`, averages 200 tree probabilities in `random_forest_fan_trees.json`, and returns prediction + confidence + `relay_confirmed`.

## 5. Production Deployment Verification Workflow
1. Run `python -m unittest tests/test_weather_endpoint.py tests/test_smartpoly_assistant.py ml/tests/test_ml_audit_fixes.py ml/fan_control/tests/test_predictive_fan_control.py`.
2. Run `python tests/security_test.py`.
3. Audit dependencies (`pip check`, `pip-audit -r requirements.txt`, `npm audit`).
4. Build production frontend (`npm run build`) verifying `dist/models/*.glb`, `dist/images/crops/*.jpg`, and `dist/_headers`.
