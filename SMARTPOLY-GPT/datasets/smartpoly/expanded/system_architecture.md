# SMARTPOLY System Architecture

## 1. High-Level Multi-Tier Design
SMARTPOLY is structured as a decoupled full-stack IoT and Digital Twin architecture, rather than a monolithic server or Node.js/Express application. All production API services run on **Python FastAPI**, persistence uses a **dual SQLite / PostgreSQL adapter**, and the web client is a **React + Vite + Three.js** single-page application.

```
[Physical Edge Layer]
  ESP8266 NodeMCU LOLIN V3 (SHT31 + BH1750 + FC-28 + Relay)
      |-- HTTPS POST /api/fan-control/hardware (X-Device-Token)
      v
[Simulation / Local Ingestion]
  simulation_runner.py (2s background loop, SINGLE Render worker)
  esp32_receiver.py (local USB serial COM3 @ 115200 baud -> SQLite)
      |
      v
[Application & Inference Tier: backend/api.py (FastAPI 0.141.1)]
  |-- Security & Rate-Limit ASGI Middleware -> Outer CORSMiddleware
  |-- Telemetry & Growth APIs (/api/sensors/*, /api/system/status, /api/plant/growth)
  |-- Plant Stress Research Advisory (ml/research_advisory.py)
  |-- Pure-Python RF Fan Inference (ml/fan_control/predict.py + random_forest_fan_trees.json)
  |-- Weather Integration (Open-Meteo primary -> MET Norway fallback, 10-min cache)
  |-- Agmarknet Mandi Integration (data.gov.in, 5-min cache)
  |-- Grounded Multilingual AI Assistant (backend/smartpoly_assistant.py + smartpoly_kb.py)
      |
      v
[Database Layer: backend/database.py]
  |-- Production: Supabase PostgreSQL (ThreadedConnectionPool + Semaphore gate + SSL require)
  |-- Development: Local SQLite smartpoly.db (WAL journal_mode, 10s busy_timeout)
      ^
      |-- Direct Read-Only Local Access: dashboard/app.py (Streamlit, 2s autorefresh)
      |
[Presentation Layer: Cloudflare Pages (React 18 + Vite 6 + Three.js)]
  |-- useSensorTelemetry.js (2s polling, 5-min weather refresh + browser Open-Meteo fallback)
  |-- 6 Primary Views: Digital Twin (Tulsi/Rose), Analytics, Stress & Fan AI, AI Farming, Economics, AI Assistant
```

## 2. Technology Stack & Architectural Rationale

| Subsystem | Implemented Technology | Purpose & Selection Rationale |
|---|---|---|
| **Web Frontend** | React `18.3.1`, Vite `6.0.3`, CSS3 | Responsive modular UI with fast builds, ES module splitting (`three`, `r3f`), and static deployment on Cloudflare Pages. |
| **3D Engine** | Three.js `0.169.0`, `@react-three/fiber`, `@react-three/drei` | Renders unmodified Blender GLB meshes (`GLTFLoader`) and procedural Three.js rose geometry with PBR lighting and OrbitControls. |
| **Backend API** | FastAPI `0.141.1`, Starlette `1.10.0`, Uvicorn `0.46.0`, Pydantic `2.13.3` | Strict schema validation, async lifespan management for the background simulator, and minimal Render memory footprint. |
| **Database** | SQLite 3 (WAL) & PostgreSQL (`psycopg2-binary 2.9.12`) | Zero-dependency local persistence paired with pooled TLS-enforced Supabase PostgreSQL in production (`render.yaml`). |
| **ML Pipeline** | `scikit-learn 1.9.0`, `pandas`, `numpy`, `joblib` (offline) + JSON tree export (runtime) | Separates heavy training libraries (`requirements-ml.txt`) from slim production runtime (`requirements.txt`). |
| **Hardware Edge** | ESP8266 NodeMCU LOLIN V3 (Arduino C++) + optional ESP32 USB serial (`pyserial 3.5`) | Low-cost I2C + ADC WiFi node with local fail-safe hysteresis independent of cloud availability. |
| **Local Monitor** | Streamlit + `streamlit-autorefresh` (`dashboard/app.py`) | Separate tabular diagnostics tool untouched by public deployment changes. |

## 3. Production Hosting Topology (`render.yaml` & `public/_headers`)
- **Frontend Edge (`https://3d-smart-poly.pages.dev`)**: Served by Cloudflare Pages with `VITE_API_BASE_URL=https://smartpoly-api.onrender.com` baked at build time. HTTPS CSP, HSTS, `X-Frame-Options: DENY`, and `24h` GLB model caching are enforced via `public/_headers`.
- **Backend Web Service (`https://smartpoly-api.onrender.com`)**: Started via `uvicorn backend.api:app --host 0.0.0.0 --port $PORT --workers 1`. Enforces single-worker execution so the managed simulator (`SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR=true`) and in-memory rate limits/caches do not duplicate across processes.
- **Database Service (Supabase PostgreSQL)**: Connected via `DATABASE_URL` (Session Pooler URI), bounded by `SMARTPOLY_DB_POOL_MIN=1`, `SMARTPOLY_DB_POOL_MAX=5`, `SMARTPOLY_DB_POOL_TIMEOUT=5.0`, with automatic row pruning (`SMARTPOLY_MAX_SENSOR_ROWS=10000`, `SMARTPOLY_RETENTION_HOURS=168`).

## 4. Middleware & Request Lifecycle (`backend/api.py`)
1. `CORSMiddleware` is registered **after** `security_and_rate_limit_middleware` so it executes **outermost**, guaranteeing `Access-Control-Allow-Origin` headers on `200`, `4xx`, `429`, `503`, and `OPTIONS` preflight responses.
2. HTTP requests pass IP extraction (`_extract_client_ip`, honoring `X-Forwarded-For` when `SMARTPOLY_TRUST_PROXY=true`), body size enforcement (`4096` bytes general, `12288` bytes for `/api/assistant/chat`), and per-IP sliding-window rate limiting (`240/min` read, `5/min` write, `30/min` chat).
3. Responses attach strict security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`, API `Content-Security-Policy: default-src 'none'`, and HSTS in production).
