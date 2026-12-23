# SMARTPOLY Project Overview

## 1. Introduction & Purpose
**SMARTPOLY** (package name `greenspace-smart-greenhouse` in `package.json`) is an IoT-enabled Smart Greenhouse Monitoring, Exhaust Fan Automation, 3D Digital Twin, Plant Stress Intelligence, and AI Farming Decision Support platform built around a **`60 x 40 cm`** miniature prototype greenhouse cultivating **Tulsi** (*Ocimum tenuiflorum*) and **Rose** (*Rosa spp.*).

The platform separates educational/prototype telemetry from commercial claims while providing end-to-end environmental visibility, automated thermal ventilation, interactive 3D visualization, research-backed crop stress indicators, experimental ML ventilation forecasting, and Indian agronomic planning tools.

## 2. Core Objectives
- **Continuous Microclimate Monitoring**: Track temperature (°C), relative air humidity (%), ambient light intensity (lux), and soil moisture (%) across either a 2-second simulation engine (`backend/simulation_runner.py`) or live ESP8266 hardware telemetry (`hardware/esp8266_smartpoly_fan/esp8266_smartpoly_fan.ino`).
- **Fail-Safe Exhaust Fan Automation**: Preserve deterministic temperature hysteresis (`>= 32.0 °C` turns fan `ON`, `<= 28.0 °C` turns fan `OFF`, and `28.0–32.0 °C` retains the prior state) as the sole authoritative physical safety controller.
- **Interactive 3D Digital Twin**: Render Blender-exported GLB greenhouse models (`public/models/flowerVaseclosed.glb` and `public/models/flowerVase.glb`) alongside a procedural 3D Rose greenhouse (`src/components/rose/ProceduralRosePlant.jsx`), synced in real time to fan blade rotation and a 5-stage 15-minute accelerated growth simulation (`backend/growth_simulator.py`).
- **Scientifically Honest Plant & Fan Intelligence**:
  - Replace unvalidated synthetic plant-stress Random Forests with a transparent literature-anchored research advisory (`ml/research_advisory.py`) for Tulsi and Rose.
  - Provide an experimental 4-sensor Random Forest exhaust fan classifier (`RF-FAN-1.0.0` in `ml/fan_control/`) that strictly requires all four sensor modalities (`temperature`, `humidity`, `soil_moisture`, `light_intensity`).
- **Farmer-Friendly Agricultural Decision Support**: Offer a 35-crop catalog across 6 categories, automatic month-based season detection, sensor-driven light exposure classification, live outdoor weather (`Open-Meteo` and `MET Norway`), live `Agmarknet` wholesale mandi pricing, TNAU/NHB crop economics benchmarks, and a domain-restricted AI Assistant (`backend/smartpoly_assistant.py`) without external paid LLM APIs.

## 3. Prototype Scope vs. Production Architecture
- **Physical Miniature Prototype**: `60 x 40 cm` greenhouse enclosure tray (built initially around `30 cm` base height and `50 cm` upper arched canopy), distinct from commercial 1-acre (`4,000 sq.m`) polyhouses referenced only as economic sample benchmarks.
- **Frontend Deployment**: React 18 + Vite 6 + Three.js application hosted as a static build on **Cloudflare Pages** (`public/_headers` security headers).
- **Backend Deployment**: Python **FastAPI** web service (`backend/api.py`) running on **Render** (`render.yaml`, single `uvicorn` worker) backed by **Supabase PostgreSQL** in production and local **SQLite (WAL mode)** during local development.
- **Independent Local Dashboard**: A standalone **Streamlit** monitoring dashboard (`dashboard/app.py`) reading local SQLite every 2 seconds, kept decoupled from the production React/FastAPI stack.

## 4. Implementation Status Summary
- **Implemented**: FastAPI backend (`13` routes), dual SQLite/PostgreSQL adapter, 2-second environmental & 15-minute growth simulator, Tulsi Dual-GLB + Rose Procedural 3D Digital Twins, Plant Stress Monitor (`ml/research_advisory.py`), Experimental Fan ML (`RF-FAN-1.0.0`), AI Farming Intelligence (35 crops + custom builder + Agmarknet + Open-Meteo/MET Norway), Economics benchmarks, Grounded Multilingual Assistant, Streamlit dashboard, ESP8266 HTTPS firmware sketch, ESP32 USB serial receiver, and security/unit test suites.
- **Experimental**: `RF-FAN-1.0.0` trained on `1,600` synthetic multi-parameter policy samples (`EXPERIMENTAL_SYNTHETIC_DATA`); simulated 2s sensor and 15-minute plant growth telemetry (`SIMULATION`); uncalibrated FC-28 resistive readings when used in demo mode.
- **Planned or Incomplete**: Biological plant stress Random Forest training (intentionally disabled due to `0/11` multi-sensor rows in genuine literature data), empirical FC-28 gravimetric soil calibration curves (`ml/calibration.py`), real field data collection (`ml/data/tulsi_field_observations_template.csv`), ESP8266 `ArduinoOTA` updates, ESP8266 `LittleFS` flash buffering/sync, TLS root CA certificate pinning (`client.setInsecure()` currently in `.ino`), and multi-node calibration storage.
