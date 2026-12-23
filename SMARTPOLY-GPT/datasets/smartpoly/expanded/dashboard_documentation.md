# Dashboard Documentation (Web Analytics & Separate Streamlit App)

SMARTPOLY maintains **two independent dashboard surfaces** serving distinct workflows:

## 1. Web Application Dashboards (React + Custom SVG Charts)
Implemented across `AnalyticsPage.jsx`, `TelemetryCharts.jsx`, `RoseVisuals.jsx`, `CanopyTemperatureCard.jsx`, and `CanopyOverviewKpis.jsx` using pure responsive SVG charts without heavy external charting libraries:
- **Canopy Overview KPIs**: Temperature (°C, SHT31), Air Humidity (%, SHT31), Soil Moisture (%, FC-28), Light Intensity (lux, BH1750), Exhaust Fan (`ON`/`OFF`), and Accelerated Growth stage/age (`SEEDLING`..`MATURE`, height in cm).
- **Clear Provenance Labels**: Every badge explicitly separates `Simulated Demo` / `Simulated Demo Readings` from `Hardware Live` / `Actual Hardware Readings (ESP8266)` when ESP8266 telemetry is active.
- **Time-Series Visualizations (`TelemetryCharts.jsx`)**: Smooth SVG trend charts plotting the last `40` polling points (`/api/sensors/history?limit=40`).
- **Simple-English Cultivation Comparison (`AnalyticsPage.jsx`)**: Renders the 5-row *Traditional Farming vs SMARTPOLY* matrix identically across both Tulsi and Rose views (`Soil Moisture`, `Temperature`, `Humidity`, `Light`, `Ventilation`).

## 2. Independent Local Streamlit Dashboard (`dashboard/app.py`)
Kept strictly separate from Cloudflare Pages / Render production deployment for local bench diagnostics:
- **Framework**: `streamlit` + `streamlit_autorefresh` (`interval=2000` ms) + `pandas` + `sqlite3`.
- **Database Access**: Connects directly to local SQLite (`DB_NAME`, default `smartpoly.db`), reading `SELECT * FROM sensor_readings ORDER BY id DESC`, `get_system_metadata()`, and `get_plant_growth()`.
- **Displayed Sections**:
  1. Mode banner (`MEASURED DATA` vs. `SIMULATED DATA` disclaimer).
  2. 5 top metric cards (Temperature, Air Humidity, Light Intensity lux, Soil Moisture %, Exhaust Fan state).
  3. **Plant Development Monitoring**: Simulated plant type, stage (`1–5`), simulated height (cm), growth %, `mm:ss` age, progress bar, fan arming countdown (`60s`), and local **Reset Simulation** button (`reset_plant_growth()`).
  4. **Environmental Alerts**: Temperature alerts (`>= 32°C` error, `>= 30°C` warning inside deadband, `< 30°C` demo normal) and soil moisture alerts (`< 30%` low, `> 70%` high).
  5. **Charts & Raw Table**: 4 `st.line_chart` panels (Temperature, Air Humidity, Light Intensity, Soil Moisture) + recent 20-row `st.dataframe`.
