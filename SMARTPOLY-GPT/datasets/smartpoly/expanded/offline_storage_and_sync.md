# Offline Storage, Caching & Synchronization

## 1. Current Reality Check: Edge vs. Server Persistence
SMARTPOLY separates **edge microcontroller behavior** from **backend database persistence** and **frontend/API caching**:

| Layer | Persistence / Caching Mechanism | Implementation Status |
|---|---|---|
| **ESP8266 Flash (LittleFS)** | Buffered telemetry queue for offline WiFi outages | **NOT IMPLEMENTED** (Planned future work) |
| **ESP8266 Local Safety Fallback** | Deterministic local relay control (`wifi_offline_safety_fallback`, `backend_unavailable_safety_fallback`) | **IMPLEMENTED** (`esp8266_smartpoly_fan.ino`) |
| **Local Development Database** | SQLite 3 with WAL mode (`smartpoly.db`) | **IMPLEMENTED** (`backend/database.py`) |
| **Production Database** | Supabase PostgreSQL with connection pooling & retention pruning | **IMPLEMENTED** (`backend/database.py`) |
| **SQLite -> PostgreSQL Sync** | Standalone migration CLI (`backend/migrate_sqlite_to_postgres.py`) + online SQLite backup (`backend/backup_db.py`) | **IMPLEMENTED** |
| **API Weather & Mandi Caches** | In-memory TTL + stale grace dicts (`_WEATHER_CACHE`, `_MARKET_PRICE_CACHE`) | **IMPLEMENTED** (`backend/api.py`) |
| **Browser Deduplication** | 5s coordinate dedupe + in-flight Promise reuse (`weatherInFlightRef`, `weatherRecentRef`) | **IMPLEMENTED** (`useSensorTelemetry.js`) |

## 2. How ESP8266 Handles Offline & Backend Outages Today
When WiFi is offline (`WiFi.status() != WL_CONNECTED`) or `http.POST(body)` returns non-200 or invalid JSON:
1. The microcontroller **does not lose safety control**: `evaluateDeterministicSafety(temperature, confirmedFanOn, confirmedFanOn)` keeps `>= 32.0 °C -> ON`, `<= 28.0 °C -> OFF`, and holds `confirmedFanOn` inside `28–32 °C`.
2. Sensor validation still runs first: if any of the 4 sensors (`SHT31`, `BH1750`, `FC-28`) fails, `applyRelayOutput(false, "invalid_or_missing_sensors")` shuts the relay off safely.
3. Readings during an outage are printed over UART Serial (`115200` baud) and **are not saved to LittleFS or EEPROM**, so historical gaps during WiFi downtime are not backfilled upon reconnection.

## 3. Server-Side Offline-Tolerant Caches (`backend/api.py`)
- **Weather Cache (`_WEATHER_CACHE`)**:
  - Keyed by `(resolved_lat, resolved_lon)`.
  - Fresh TTL: `_WEATHER_CACHE_TTL_SEC = 600.0` seconds (10 minutes).
  - Stale Fallback Grace: `_WEATHER_STALE_MAX_SEC = 3600.0` seconds (1 hour) if both Open-Meteo and MET Norway fail temporarily.
  - Client Browser Fallback: If backend still returns `status: "UNAVAILABLE"`, `resolveRegionWeatherWithFallback()` queries Open-Meteo directly from the visitor browser.
- **Mandi Price Cache (`_MARKET_PRICE_CACHE`)**:
  - Keyed by `(commodity, state)`, cached for `_MARKET_CACHE_TTL_SEC = 300.0` seconds (5 minutes).

## 4. Database Retention, Backup & Migration Tools
- **Retention Policy (`prune_sensor_history()` in `backend/database.py`)**:
  - Executes every `RETENTION_CHECK_INTERVAL_TICKS = 300` simulation ticks (`~10` minutes).
  - Limits history by age (`SMARTPOLY_RETENTION_HOURS = 168` hours / 7 days) and max rows (`SMARTPOLY_MAX_SENSOR_ROWS = 10000` rows).
- **Safe Online SQLite Backup (`backend/backup_db.py`)**:
  - Uses SQLite's `sqlite3.Connection.backup()` API so snapshots are transactionally consistent even while `receiver.py` or FastAPI writes in WAL mode.
- **SQLite-to-PostgreSQL Migration (`backend/migrate_sqlite_to_postgres.py`)**:
  - Copies `sensor_readings`, `system_status`, and `plant_growth` safely into Supabase PostgreSQL without modifying or deleting `smartpoly.db`.
  - Includes `--dry-run` mode that reports SQLite counts and executes a read-only `SELECT 1` connectivity verification against PostgreSQL without writing any rows.

## 5. Recommended Future LittleFS Buffering Design (Planned, Not Yet Implemented)
To prevent telemetry loss during WiFi outages, future firmware revisions should add `LittleFS.begin()`, append compact NDJSON records capped at a fixed circular ring size (e.g., `<= 200 KB`), include an explicit UTC/epoch or relative offset timestamp, and drain queued records chronologically upon `WiFi.status() == WL_CONNECTED` restoration while increasing backend `SMARTPOLY_WRITE_RATE_LIMIT` or adding a batch endpoint.
