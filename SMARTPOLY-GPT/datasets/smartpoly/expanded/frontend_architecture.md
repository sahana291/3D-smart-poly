# Frontend Architecture (`src/`)

## 1. Framework & Build Configuration
- **Stack (`package.json`)**: React `^18.3.1`, React DOM `^18.3.1`, Vite `^6.0.3` (`@vitejs/plugin-react ^4.3.4`), Three.js `^0.169.0`, `@react-three/fiber ^8.17.10`, `@react-three/drei ^9.117.3`.
- **Vite Bundling (`vite.config.js`)**:
  - Dev server proxies `/api/*` requests cleanly to `http://127.0.0.1:8000` (`changeOrigin: true`).
  - Production build disables source maps (`sourcemap: false`) and splits WebGL chunks (`three`, `r3f`) cleanly.
- **Security Headers (`public/_headers` & `index.html`)**: Enforces CSP (`default-src 'self'`, `script-src 'self'`, Google Fonts allowlist, `connect-src 'self' blob: https:`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Strict-Transport-Security`.

## 2. Application Shell & Navigation (`src/App.jsx`)
- **Persistent Sidebar & Top Crop Context Bar**: Switches smoothly across **6 top-level views** while preserving active crop selection (`tulsi` or `rose`) via URL hash routing:
  1. `digital-twin` (`#tulsi` / `#rose`) — `Greenhouse3D.jsx` (Tulsi) or `RosePage.jsx` (Rose)
  2. `analytics` (`#analytics`) — `AnalyticsPage.jsx`
  3. `stress-fan-ai` (`#stress-fan-ai`) — `StressAndFanPage.jsx`
  4. `ai-farming-intelligence` (`#ai-farming-intelligence`) — `AiFarmingIntelligencePage.jsx`
  5. `economics` (`#economics`) — `EconomicsPage.jsx`
  6. `assistant` (`#assistant`) — `AssistantPage.jsx`

## 3. Telemetry State Hook (`src/hooks/useSensorTelemetry.js`)
- **`getApiBase()`**: Reads `import.meta.env.VITE_API_BASE_URL` at build time, ignores insecure `http://` URLs in production builds, and falls back to same-origin `/api` in dev proxy mode.
- **Independent Endpoint Resolution (`fetchAll()`)**: Polls all `7` telemetry/advisory/fan-ML endpoints every `2000 ms` using `AbortController` (`8000 ms` timeout) and marks the system `'connected'` as long as `/api/sensors/latest` validates numeric temperature (`normalizeSensorPayload()`), preventing auxiliary endpoint blips from causing false `"CONNECTION LOST"` states.
- **Resilient Outdoor Weather (`resolveRegionWeatherWithFallback()`)**: Queries `${apiBase}/api/weather/current` (`15000 ms` timeout) every `5` minutes with 5-second coordinate deduplication; if backend returns `UNAVAILABLE` or fails, safely falls back to direct browser `GET https://api.open-meteo.com/v1/forecast` (`normalizeDirectOpenMeteoResponse()`), tagging `provider: 'Open-Meteo (Browser Fallback)'`.
- **Admin Reset Auth (`resetSimulation(adminToken)`)**: Uses `AdminResetControl.jsx` — 1-click `RESET SIM` in unauthenticated dev mode, or in-memory password prompt sending `X-Admin-Token` header in production (never persisted in localStorage or code bundles).
