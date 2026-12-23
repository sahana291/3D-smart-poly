# SMARTPOLY Troubleshooting Guide

## 1. Outdoor Weather Displays "Weather Unavailable"
- **Possible Causes**:
  1. Render free-tier shared outbound NAT IP rate-limited by `api.open-meteo.com` (`HTTPError(status=429)`).
  2. Local firewall/offline environment or DNS failure.
  3. Outdated frontend build missing direct browser fallback.
- **Implemented Remedies & Checks**:
  - Backend (`backend/api.py`) automatically fails over from `Open-Meteo` to `MET Norway` (`api.met.no`) and caches valid weather for `600s` (`3600s` stale grace).
  - Frontend (`useSensorTelemetry.js`) automatically calls `https://api.open-meteo.com/v1/forecast` directly from the visitor's browser whenever the backend returns `UNAVAILABLE`.
  - Use the **Retry** button on `SeasonalSoilAdvisor` (`{ force: true }`) or inspect `GET /api/weather/current` on Render.

## 2. Deployed Frontend Shows "CONNECTION LOST" or `--`
- **Check `VITE_API_BASE_URL`**: On Cloudflare Pages, `VITE_API_BASE_URL` must be set at build time to `https://smartpoly-api.onrender.com` (HTTPS only; `http://` is ignored in production).
- **Check CORS (`SMARTPOLY_ALLOWED_ORIGINS`)**: Render backend must include exact Cloudflare Pages origin (e.g., `https://3d-smart-poly.pages.dev`) without trailing slashes or wildcards.
- **Cold-Start Spin-Up**: Render free instances spin down after inactivity; initial `/api/system/status` can take several seconds before 2s polling stabilizes.

## 3. PostgreSQL `PoolError: connection pool exhausted` on Render
- **Cause**: Concurrent requests exceeding `SMARTPOLY_DB_POOL_MAX` (`5`) or leaked checkouts.
- **Checks & Controls**: `backend/database.py` guards checkouts with `threading.Semaphore(maxconn)`, wait timeout (`SMARTPOLY_DB_POOL_TIMEOUT = 5.0`), automatic rollback of read transactions, and HTTP `503` response instead of crashing workers. Keep `--workers 1` in `render.yaml` so Supabase session-pooler slots aren't exhausted by multiple worker processes.
- **Special Password Characters**: Use `normalize_postgres_dsn()` / URL-encoded passwords in `DATABASE_URL`; reserved characters (`[`, `]`, `@`, `#`, `:`) inside unencoded passwords previously raised `ValueError` in `urlsplit()`.

## 4. Live Mandi Prices ("No live mandi upload" / Key Missing)
- **Check `SMARTPOLY_GOV_MARKET_API_KEY`**: Must be configured server-side (in `.env` locally or Render environment vars). Never expose inside `VITE_*`.
- **Empty State Behavior**: If daily Agmarknet state feeds have zero uploads for an unusual crop on a given day, SMARTPOLY scans state aliases (`100` rows) then national records, and provides direct `agmarknet.gov.in` / `enam.gov.in` links rather than fabricating prices.

## 5. ESP8266 Hardware & Serial Receiver Issues
- **HTTP `429` During 2s Hardware Polling**: Default `SMARTPOLY_WRITE_RATE_LIMIT` is `5/min`; raise it (e.g., `60`) on Render when streaming real ESP8266 POSTs every `2` seconds.
- **HTTP `401`/`403`/`429` Auth Lockout**: Verify `X-Device-Token` matches `SMARTPOLY_DEVICE_TOKEN`; `10` failed attempts trigger a `300s` IP lockout.
- **Relay Held OFF Unexpectedly**: Check Serial Monitor for `[SENSOR_FAULT]` — if `SHT31` (`0x44`), `BH1750` (`0x23`), or `FC-28` (`A0`) disconnects or returns `NaN`, `validateFourSensors()` forces the relay OFF for safety.
- **Serial `esp32_receiver.py` Unavailable**: Confirm `SMARTPOLY_SERIAL_PORT` (`COM3`), close Arduino IDE Serial Monitor (exclusive port lock), and match `115200` baud.

## 6. Predictive Fan Shows `UNAVAILABLE` or Stress Shows `UNAVAILABLE`
- All 4 sensors (`temperature`, `humidity`, `soil_moisture`, `light_intensity`) must be numeric and in bounds for `RF-FAN-1.0.0`.
- In `HARDWARE` mode, soil water stress and light stress remain `UNAVAILABLE` until FC-28 gravimetric soil calibration (`ml/calibration.py`) and physical lux validation are supplied.
