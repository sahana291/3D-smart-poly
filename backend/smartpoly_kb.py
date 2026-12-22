"""
Verified SMARTPOLY Knowledge Base, RAG Retriever, Crop Catalog, Economics Benchmarks,
and Seasonal Recommendation Engine.

Every fact, range, formula, and economic benchmark in this module is grounded directly
in the implemented SMARTPOLY codebase (no invented specs, yields, prices, or ML metrics).
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime
import math
import re
from typing import Any


# ---------------------------------------------------------------------------
# 1. VERIFIED SMARTPOLY MODULE KNOWLEDGE CHUNKS (FOR RAG RETRIEVAL)
# ---------------------------------------------------------------------------

KNOWLEDGE_CHUNKS: list[dict[str, Any]] = [
    {
        "id": "overview_system",
        "module": "SMARTPOLY Overview",
        "keywords": ["smartpoly", "overview", "system", "architecture", "prototype", "60", "40", "modules", "six"],
        "en": (
            "**SMARTPOLY** is an IoT-enabled **Smart Greenhouse Digital Twin & AI Farming System** (built around a **60 × 40 cm** Tulsi & Rose greenhouse prototype) that monitors the growing environment, automates ventilation, and provides plant and farming decision support. 🌱\n\n"
            "### 1. Main Module – Smart Greenhouse Monitoring & Automation\n"
            "- **ESP8266 NodeMCU** connects to greenhouse sensors:\n"
            "- **SHT31:** Temperature (°C) & humidity (%)\n"
            "- **FC-28:** Soil moisture (%)\n"
            "- **BH1750 / LDR:** Light intensity (lux)\n"
            "- **Exhaust Fan Automation:** Uses a relay with deterministic hysteresis — **Fan ON at ≥32°C**, **OFF at ≤28°C**, and holds the previous state in between.\n\n"
            "### 2. 3D Digital Twin\n"
            "- Interactive 3D virtual greenhouse for **Tulsi** and **Rose** showing live sensor readings, open/closed canopy, and synchronized fan rotation.\n\n"
            "### 3. Plant Intelligence\n"
            "- Real-time **Plant Stress Monitor** (Heat, Water, Light, Overall stress), environmental analysis, 15-minute accelerated growth tracking, **Predictive Fan ML (`RF-FAN-1.0.0`)**, and research-based advisory.\n\n"
            "### 4. AI Farming Decision Intelligence\n"
            "- Auto seasonal crop recommendations, soil suitability checks, crop & custom-crop cultivation guides, live **Agmarknet** mandi pricing, and investment/profit estimation.\n\n"
            "### 5. Technology Stack\n"
            "- **Hardware & Sensors:** ESP8266 NodeMCU, SHT31, FC-28, BH1750/LDR (Arduino C++ & Python)\n"
            "- **Web & 3D:** React, Vite, Three.js / React Three Fiber\n"
            "- **Backend, DB & ML:** FastAPI, SQLite / Supabase PostgreSQL, Python & Scikit-learn\n\n"
            "**Project Vision:** IoT Monitoring + Exhaust Fan Automation + 3D Digital Twin + Plant Intelligence + AI Farming Recommendations.\n"
            "**In one sentence:** SMARTPOLY is an IoT-based smart greenhouse automation and digital twin system enhanced with AI-powered plant monitoring and farming decision support."
        ),
        "tanglish": (
            "**SMARTPOLY** ngiradhu **Smart Greenhouse Digital Twin & AI Farming System** (**60 × 40 cm** Tulsi & Rose greenhouse prototype) — growing environment ah monitor panni, ventilation automate panni, plant & farming recommendations tharum. 🌱\n\n"
            "### 1. Greenhouse Monitoring & Fan Automation\n"
            "- **ESP8266 NodeMCU** kooda **SHT31** (Temp & Humidity), **FC-28** (Soil Moisture), **BH1750/LDR** (Light lux) connect aagudhu.\n"
            "- **Exhaust Fan Automation:** Deterministic hysteresis rule — **≥32°C la ON**, **≤28°C la OFF**, naduvula old state hold pannum.\n\n"
            "### 2. 3D Digital Twin\n"
            "- Live readings, open/closed canopy, growth stages & spinning exhaust fan kaattura 3D virtual Tulsi & Rose greenhouse.\n\n"
            "### 3. Plant Intelligence\n"
            "- Plant stress monitoring (Heat, Water, Light, Overall), Predictive Fan ML, and research-based advisory.\n\n"
            "### 4. AI Farming & Economics\n"
            "- Seasonal crop recommendations, soil suitability, cultivation guides, live Agmarknet mandi rates & profit estimation.\n\n"
            "### 5. Tech Stack\n"
            "- ESP8266 + Arduino C++/Python, React + Vite + Three.js, FastAPI, SQLite / Supabase PostgreSQL & Scikit-learn.\n\n"
            "**One sentence la:** SMARTPOLY ngiradhu IoT automation, 3D Digital Twin, plant health monitoring & AI farming serndha smart greenhouse system."
        ),
        "ta": (
            "**SMARTPOLY** என்பது செடிகளின் வளர்ச்சிச் சூழலைக் கண்காணித்து, காற்றோட்டத்தை தானியங்கியாகக் கட்டுப்படுத்தி, AI தாவர மற்றும் வேளாண் ஆலோசனை வழங்கும் ஒரு **IoT Smart Greenhouse Digital Twin** அமைப்பாகும். 🌱\n\n"
            "- **சென்சார்கள் & தானியங்கி Fan:** ESP8266 உடன் SHT31 (வெப்பநிலை & ஈரப்பதம்), FC-28 (மண் ஈரப்பதம்), BH1750 (ஒளி lux); வெப்பநிலை **≥32°C**-இல் Fan **ON**, **≤28°C**-இல் **OFF** ஆகும்.\n"
            "- **3D Digital Twin & தாவர நுண்ணறிவு:** 3D பசுமைக்குடில், Plant Stress Monitor மற்றும் Predictive Fan ML.\n"
            "- **AI Farming & பொருளாதாரம்:** பருவப் பயிர் பரிந்துரை, வளர்ப்பு வழிகாட்டி, Agmarknet சந்தை விலை மற்றும் லாபக் கணக்கீடு.\n"
            "- **தொழில்நுட்பம்:** ESP8266, Arduino C++, Python, React, Vite, Three.js, FastAPI, Supabase PostgreSQL & Scikit-learn."
        ),
    },
    {
        "id": "module_digital_twin",
        "module": "Tulsi & Rose Digital Twin",
        "keywords": ["3d", "digital twin", "blender", "glb", "flowervase", "canopy", "open", "close", "growth", "seedling", "mature", "stage", "reset sim"],
        "en": (
            "The **3D Digital Twin** (Tulsi via Blender GLB models and Rose via interactive 3D botany) lets you rotate, zoom, open/close the upper canopy, watch the exhaust fan blades spin live when ON, and view an **accelerated 15-minute growth simulation** (5 stages, 3 minutes per stage, 2.5 cm Seedling to 34.4 cm Mature)."
        ),
        "tanglish": (
            "**3D Digital Twin** la Tulsi (Blender GLB model) & Rose 3D greenhouse ah rotate/zoom panni canopy ah open/close pannalam. Fan ON aana 3D blades spin aagum, plus 15-minute accelerated growth demo (Seedling 2.5 cm to Mature 34.4 cm) irukku."
        ),
        "ta": (
            "**3D Digital Twin** வழியாக பசுமைக்குடிலைச் சுழற்றிப் பார்க்கலாம், மேல் மூடியைத் திறந்து/மூடலாம், Fan சுழற்சியையும் 15 நிமிட துரித வளர்ச்சி (Seedling முதல் Mature வரை) மாதிரியையும் காணலாம்."
        ),
    },
    {
        "id": "module_analytics",
        "module": "Analytics",
        "keywords": ["analytics", "chart", "charts", "history", "gauge", "trend", "matrix", "comparison", "traditional", "dashboard"],
        "en": (
            "The **Analytics** page shows live KPI tiles and time-series history for all four sensors (`SHT31` temperature & humidity gauges, `FC-28` soil moisture gauge, `BH1750` lux spectrum bar), the 15-minute plant growth timeline with admin reset control, exhaust fan schematic, and a Traditional vs. SMARTPOLY comparison table."
        ),
        "tanglish": (
            "**Analytics** page la SHT31 temperature & humidity gauges, FC-28 soil moisture bar, BH1750 light bar, historical trend charts, plant growth timeline (RESET control oda), and Traditional vs SMARTPOLY comparison table ellam irukku."
        ),
        "ta": (
            "**Analytics** பகுதியில் 4 சென்சார்களின் நேரடி அளவுகள், வரலாற்று வரைபடங்கள், வளர்ச்சி நிலை மற்றும் பாரம்பரிய vs SMARTPOLY ஒப்பீட்டு அட்டவணை உள்ளது."
        ),
    },
    {
        "id": "sensor_bh1750",
        "module": "Sensors · BH1750",
        "keywords": ["bh1750", "light", "lux", "illuminance", "sunlight", "shade", "ldr"],
        "en": (
            "**BH1750** is SMARTPOLY's digital ambient light sensor measuring brightness in **lux**. It feeds the **Analytics** light spectrum bar, automatically switches **AI Farming** between Full Sun (`>=1500 lux`) and Partial Shade (`<1500 lux`), and drives **Light Stress** checks."
        ),
        "tanglish": (
            "**BH1750** oru digital light intensity sensor — greenhouse ulla evlo velicham irukku nu **lux** la measure pannum. Idhu AI Farming la automatic Full Sun (`>=1500 lux`) / Partial Shade (`<1500 lux`) detect pannavum, Light Stress check pannavum help pannudhu."
        ),
        "ta": (
            "**BH1750** என்பது பசுமைக்குடிலில் உள்ள ஒளியின் அளவை **lux** அலகில் அளவிடும் டிஜிட்டல் ஒளி சென்சார் ஆகும். இது AI Farming ஒளி நிலையையும் Light Stress மதிப்பீட்டையும் இயக்குகிறது."
        ),
    },
    {
        "id": "sensor_sht31",
        "module": "Sensors · SHT31",
        "keywords": ["sht31", "temperature", "humidity", "air", "climate", "degree"],
        "en": (
            "**SHT31** measures both greenhouse **air temperature (°C)** and **relative humidity (%)**. Its temperature reading directly triggers SMARTPOLY's deterministic exhaust fan safety switch (`>=32°C ON`, `<=28°C OFF`) and Heat Stress monitoring."
        ),
        "tanglish": (
            "**SHT31** sensor air **temperature (°C)** matrum **relative humidity (%)** rendaiyum measure pannum. Idhoda temperature dhaan exhaust fan automatic-aa ON (`>=32°C`) / OFF (`<=28°C`) aaguradhaiyum Heat Stress aiyum drive pannudhu."
        ),
        "ta": (
            "**SHT31** சென்சார் காற்றின் வெப்பநிலை (°C) மற்றும் ஈரப்பதத்தை (%) அளவிடுகிறது. இது Exhaust Fan இயக்கத்தையும் வெப்ப அழுத்தத்தையும் கண்காணிக்கப் பயன்படுகிறது."
        ),
    },
    {
        "id": "sensor_fc28",
        "module": "Sensors · FC-28",
        "keywords": ["fc-28", "fc28", "soil", "moisture", "probe", "water", "irrigation", "calibration", "ph", "npk", "texture"],
        "en": (
            "**FC-28** is a soil moisture probe measuring root-zone moisture percentage (**%**). Importantly, it only senses soil moisture—it does **not** detect soil texture (sandy/clay/loam), soil pH, EC, or NPK nutrients. Real physical FC-28 hardware requires pot calibration to map ADC readings to gravimetric Soil Water Capacity."
        ),
        "tanglish": (
            "**FC-28** probe soil moisture **%** mattum dhaan measure pannum — dry aa irukka wet aa irukka nu theriyum. Note: Idhu mannu type (sandy/clay), soil pH, EC, illa NPK nutrients ah detect pannaadhu; real hardware ku pot calibration venum."
        ),
        "ta": (
            "**FC-28** சென்சார் மண்ணின் ஈரப்பதத்தை (%) மட்டுமே அளவிடும். இது மண் வகை, pH, EC அல்லது NPK சத்துகளை அளவிடாது."
        ),
    },
    {
        "id": "hardware_esp8266",
        "module": "ESP8266 Hardware & Relay",
        "keywords": ["esp8266", "esp32", "nodemcu", "lolin", "hardware", "relay", "wifi", "wi-fi", "ota", "serial", "usb", "com3"],
        "en": (
            "SMARTPOLY hardware uses an **ESP8266 NodeMCU (LOLIN V3)** wired to **SHT31**, **FC-28**, **BH1750**, and a relay module driving the exhaust fan. The backend validates and stores hardware telemetry sent via USB serial (`esp32_receiver.py`) or `POST /api/fan-control/hardware`, while Wi-Fi posting and OTA updates run on the NodeMCU sketch."
        ),
        "tanglish": (
            "Hardware side la **ESP8266 NodeMCU** kooda SHT31, FC-28, BH1750 sensors and exhaust fan relay connect pannirukom. Backend USB serial illa HTTP POST moolama hardware readings ah validate panni database la store pannum; Wi-Fi & OTA NodeMCU firmware la irukku."
        ),
        "ta": (
            "**ESP8266 NodeMCU** உடன் SHT31, FC-28, BH1750 சென்சார்கள் மற்றும் Exhaust Fan Relay இணைக்கப்படுகின்றன. Backend தரவைச் சரிபார்த்துப் பதிவு செய்கிறது."
        ),
    },
    {
        "id": "ml_predictive_fan",
        "module": "Stress & Fan AI · Predictive Fan Control",
        "keywords": ["predictive fan", "rf-fan", "random forest", "ml", "machine learning", "hysteresis", "vpd", "features", "accuracy", "fan"],
        "en": (
            "**Predictive Fan Control (`RF-FAN-1.0.0`)** is a Random Forest classifier trained on synthetic multi-parameter policy data (`EXPERIMENTAL_SYNTHETIC_DATA`). It takes **all 4 mandatory sensors** (temperature, humidity, soil moisture, BH1750 lux) and engineers 7 features (including `vpd_kpa`, `temp_humidity_stress`, and `solar_drying_demand`) to predict Fan ON/OFF. Physical fan actuation is **always** governed by the deterministic safety hysteresis (`>=32°C ON`, `<=28°C OFF`, hold between `28–32°C`). If any of the 4 sensors is missing, ML prediction returns `UNAVAILABLE` without zero-imputation."
        ),
        "tanglish": (
            "**Predictive Fan Control (`RF-FAN-1.0.0`)** oru Random Forest ML model (experimental synthetic data la train pannadhu). Idhu temperature, humidity, soil moisture, BH1750 lux — **4 sensors** uhm (total 7 engineered features like `vpd_kpa`) eduthu Fan ON/OFF recommendation tharum. Aana safety control always deterministic hysteresis rule (**>=32°C ON**, **<=28°C OFF**) kaiyila dhaan irukkum."
        ),
        "ta": (
            "**Predictive Fan Control** என்பது 4 சென்சார்களையும் (7 அம்சங்கள்) பயன்படுத்தி Fan பரிந்துரை தரும் Random Forest மாதிரி ஆகும். ஆனால் நேரடிப் பாதுகாப்புக்கு **>=32°C ON / <=28°C OFF** விதியே எப்போதும் முதன்மையானது."
        ),
    },
    {
        "id": "ml_plant_stress",
        "module": "Stress & Fan AI · Plant Stress Monitor",
        "keywords": ["plant stress", "stress", "heat stress", "water stress", "light stress", "advisory", "score", "research", "walters", "chutimanukul", "toth"],
        "en": (
            "The **Plant Stress Monitor** evaluates **Heat Stress** (temperature), **Water Stress** (soil moisture), **Light Stress** (BH1750 lux), and **Overall Plant Stress** (0–100 score + **LOW / MODERATE / HIGH / UNAVAILABLE**) separately for **Tulsi** and **Rose** using published research thresholds (Walters & Currey 2019, Chutimanukul et al. 2022, Toth et al. 2026) with **no synthetic ML training**. Missing or uncalibrated sensors report `UNAVAILABLE` rather than guessing."
        ),
        "tanglish": (
            "**Plant Stress Monitor** Tulsi matrum Rose plants ku **Heat Stress** (temp), **Water Stress** (soil moisture), **Light Stress** (lux), & **Overall Stress** (0–100 score + **LOW / MODERATE / HIGH**) calculate pannum. Idhu published research ranges base pannadhu; endha sensor missing aa irundhalum **UNAVAILABLE** nu kaattum."
        ),
        "ta": (
            "**Plant Stress Monitor** துளசி மற்றும் ரோஜாவிற்கு வெப்பம், நீர், ஒளி மற்றும் ஒட்டுமொத்த அழுத்த நிலைகளை (**LOW / MODERATE / HIGH / UNAVAILABLE**) ஆய்வு வரம்புகளின்படி கணக்கிடுகிறது."
        ),
    },
    {
        "id": "module_ai_farming",
        "module": "AI Farming Intelligence",
        "keywords": ["ai farming", "season", "kharif", "rabi", "summer", "crop recommendation", "custom crop", "cultivation guide", "weather", "open-meteo", "fertilizer"],
        "en": (
            "**AI Farming Intelligence** has three tabs: **01 · Seasonal Crops** (auto-detects season by calendar month, auto-detects light exposure from BH1750 lux `>=1500` vs `<1500`, pulls Open-Meteo outdoor weather, and ranks 6 core crops as Best Match / Moderate Fit / Off-Season), **02 · Crop Guide** (cultivation steps + Custom Crop lookup across 8+ extended Indian crops like Okra, Coriander, Mint, Capsicum, Strawberry), and **03 · Profit & Mandi** (live Agmarknet rate + editable cost/yield Net Profit calculator)."
        ),
        "tanglish": (
            "**AI Farming** la 3 parts irukku: **Seasonal Crops** (calendar month padi auto season + BH1750 lux padi Full Sun/Partial Shade + Open-Meteo outdoor weather vechu best crops recommend pannum), **Crop Guide** (Tulsi, Tomato, Chilli, Spinach, Cucumber, Brinjal + Okra, Mint, Coriander mathiri Custom Crops), and **Profit & Mandi** (Agmarknet rate + profit calculator)."
        ),
        "ta": (
            "**AI Farming** பகுதியில் மாத அடிப்படையில் பருவம், BH1750 ஒளி நிலை, Open-Meteo வானிலை ஆகியவற்றைப் பயன்படுத்திப் பயிர் பரிந்துரை, வளர்ப்பு வழிகாட்டி மற்றும் லாபக் கணக்கீடு வழங்கப்படுகிறது."
        ),
    },
    {
        "id": "module_economics",
        "module": "Economics & Mandi",
        "keywords": ["economics", "profit", "revenue", "expense", "expenses", "cost", "yield", "tnau", "nhb", "mandi", "agmarknet", "enam", "acre"],
        "en": (
            "The **Economics** module shows **live Agmarknet / data.gov.in daily mandi prices (`₹/kg`)** plus 1-acre reference economics: **Tulsi** TNAU benchmark (**15,000 kg/yr @ ₹6/kg -> ₹90,000 gross revenue, ₹5,425 expenses, ₹84,575 net income**; average yield 10,000–20,000 kg/ha/yr) and **Rose** Open-Field (**₹2.80 L net/yr**, setup ₹1.50 L) vs. Polyhouse (**₹16.10 L net/yr**, setup ₹50.80 L)."
        ),
        "tanglish": (
            "**Economics** module la live **Agmarknet mandi price (`₹/kg`)** lookup matrum 1-acre benchmarks irukku: **Tulsi** (TNAU sample: 15,000 kg @ ₹6/kg -> **₹90,000** gross, **₹5,425** expenses, **₹84,575** net income) and **Rose** (Open-field net **₹2.80 L** vs Polyhouse net **₹16.10 L**)."
        ),
        "ta": (
            "**Economics** பகுதியில் நேரடி **Agmarknet** சந்தை விலை (`₹/kg`), துளசி 1 ஏக்கர் TNAU மாதிரி (மொத்த வருவாய் **₹90,000**, செலவு **₹5,425**, நிகர வருமானம் **₹84,575**) மற்றும் ரோஜா பொருளாதார ஒப்பீடு உள்ளது."
        ),
    },
    {
        "id": "architecture_tech",
        "module": "System Architecture",
        "keywords": ["architecture", "tech stack", "stack", "fastapi", "uvicorn", "react", "vite", "sqlite", "supabase", "postgres", "postgresql", "cloudflare", "render", "streamlit", "api", "endpoint", "database"],
        "en": (
            "SMARTPOLY runs a **React + Vite + Three.js** frontend (Cloudflare Pages) calling a **FastAPI** backend on **Render** (`backend/api.py`, single worker + 2s simulation runner), backed by **SQLite** locally (`smartpoly.db`) and **Supabase PostgreSQL** (`DATABASE_URL`) in production. A standalone Streamlit dashboard (`dashboard/app.py`) remains separate."
        ),
        "tanglish": (
            "SMARTPOLY tech stack: **React + Vite + Three.js** frontend + **FastAPI** backend (`backend/api.py`, 2s simulator) + local **SQLite** / production **Supabase PostgreSQL**. Separate Streamlit dashboard um irukku."
        ),
        "ta": (
            "SMARTPOLY **React + Vite + Three.js** முன்பகுதி, **FastAPI** பின்தளம் மற்றும் **SQLite / Supabase PostgreSQL** தரவுத்தளத்தைப் பயன்படுத்துகிறது."
        ),
    },
    {
        "id": "concept_greenhouse",
        "module": "Greenhouse Concept",
        "keywords": ["greenhouse", "polyhouse", "glasshouse", "pachai kudil", "green house"],
        "en": (
            "A **greenhouse** (or polyhouse) is a covered structure made with transparent material like glass or polythene that lets sunlight in while sheltering plants from harsh weather, pests, and sudden temperature swings.\n\n"
            "Inside **SMARTPOLY**, our **60 × 40 cm** transparent polythene greenhouse uses sensors (**SHT31**, **FC-28**, **BH1750**) and an automatic exhaust fan to monitor and protect **Tulsi** and **Rose** plants."
        ),
        "tanglish": (
            "**Greenhouse** (Pachai kudil / Polyhouse) ngiradhu transparent polythene illa glass cover ulla protected plant house. Idhu sunlight ah ulla vittu, mazhai, kaathu, high heat matrum pests la irundhu chedigala kaappathum.\n\n"
            "**SMARTPOLY** la **60 × 40 cm** smart greenhouse ulla sensors (**SHT31**, **FC-28**, **BH1750**) & automatic exhaust fan vechu Tulsi matrum Rose plants ah monitor panrom!"
        ),
        "ta": (
            "**பசுமைக்குடில் (Greenhouse / Polyhouse)** என்பது சூரிய ஒளியை உள்ளே அனுமதித்து, அதிக வெப்பம், மழை மற்றும் பூச்சிகளிடமிருந்து செடிகளைப் பாதுகாக்கும் வெளிப்படையான மூடிய அமைப்பாகும்.\n\n"
            "**SMARTPOLY** ஒரு **60 × 40 cm** ஸ்மார்ட் பசுமைக்குடிலில் சென்சார்கள் மற்றும் தானியங்கி Exhaust Fan மூலம் துளசி மற்றும் ரோஜாவை கண்காணிக்கிறது."
        ),
    },
    {
        "id": "concept_digital_twin",
        "module": "Digital Twin Concept",
        "keywords": ["digital twin", "virtual model", "3d replica", "what is digital twin"],
        "en": (
            "A **Digital Twin** is a live 3D virtual replica of a physical system that stays synchronized with real telemetry data.\n\n"
            "In **SMARTPOLY**, the **Tulsi** (Blender GLB) and **Rose** 3D Digital Twins reflect your greenhouse's open/closed canopy state, spin the 3D exhaust fan live when cooling turns ON, and show an accelerated 15-minute plant growth demo."
        ),
        "tanglish": (
            "**Digital Twin** ngiradhu unmaiyaana physical greenhouse oda live **3D virtual copy**.\n\n"
            "**SMARTPOLY** website la irukura 3D Tulsi & Rose models real sensors ku connect aagi work aagudhu — greenhouse fan ON aana 3D fan spin aagum, canopy open/close pannalam, plus plant growth progression paakkalam."
        ),
        "ta": (
            "**Digital Twin** என்பது ஒரு இயற்பியல் அமைப்பின் நேரடி **3D மெய்நிகர் பிரதி** ஆகும். SMARTPOLY-இல் சென்சார் தரவுக்கேற்ப 3D Fan சுழற்சியும் வளர்ச்சியும் நேரடியாக மாறும்."
        ),
    },
    {
        "id": "concept_iot_precision_pm",
        "module": "IoT, Automation & Precision Agriculture",
        "keywords": ["iot", "internet of things", "automation", "predictive maintenance", "precision agriculture", "smart farming"],
        "en": (
            "- **IoT (Internet of Things):** Physical sensors (**SHT31**, **FC-28**, **BH1750**) wired to an **ESP8266 NodeMCU** stream greenhouse conditions to SMARTPOLY's backend.\n"
            "- **Greenhouse Automation:** The exhaust fan automatically switches **ON at >=32°C** and **OFF at <=28°C** to protect plants from heat.\n"
            "- **Predictive Maintenance & Precision Agriculture:** Tracking sensor trends, **Plant Stress** levels, and **Predictive Fan AI** helps spot heat, drought, or low-light stress early before crops suffer."
        ),
        "tanglish": (
            "- **IoT:** **ESP8266 NodeMCU** kooda connect aana SHT31, FC-28, BH1750 sensors data ah cloud/backend ku anuppudhu.\n"
            "- **Automation:** Temperature **32°C** ku mela pona exhaust fan automatic-aa **ON** aagum; **28°C** ku keezha **OFF** aagum.\n"
            "- **Precision Agriculture & Predictive Maintenance:** Plant stress & sensor history charts paathu chedi ku heat/water/light problem varadhuku munnadiye action edukka mudiyum."
        ),
        "ta": (
            "**IoT**, **தானியங்கி Fan கட்டுப்பாடு (>=32°C ON / <=28°C OFF)** மற்றும் **துல்லிய வேளாண்மை** மூலம் SMARTPOLY செடிகளின் அழுத்தத்தை முன்கூட்டியே கண்டறிய உதவுகிறது."
        ),
    },
    {
        "id": "website_purpose",
        "module": "SMARTPOLY Website",
        "keywords": ["website", "dashboard", "portal", "features", "what does this site do", "six modules", "purpose"],
        "en": (
            "The **SMARTPOLY website** is an interactive smart-greenhouse monitoring, 3D visualization, and farming decision platform with six modules:\n\n"
            "1. **Tulsi & Rose 3D Digital Twins:** Interactive 3D greenhouse models with live fan spin & growth simulation.\n"
            "2. **Analytics:** Real-time gauges and 40-point historical trend charts for temperature, humidity, soil moisture & light.\n"
            "3. **Stress & Fan AI:** Live Plant Stress Monitor + 4-sensor Random Forest Predictive Fan AI.\n"
            "4. **AI Farming & Economics:** Seasonal crop advisor, Custom Crops, Open-Meteo weather, live Agmarknet mandi rates & 1-acre economics."
        ),
        "tanglish": (
            "**Indha SMARTPOLY website** oru complete smart greenhouse monitoring & 3D Digital Twin platform 🌱:\n\n"
            "1. **Tulsi & Rose 3D Digital Twins:** 3D greenhouse model, canopy open/close & live fan rotation.\n"
            "2. **Analytics:** Temperature, humidity, soil moisture & light gauges + live trend charts.\n"
            "3. **Stress & Fan AI:** Chedi healthy ah irukka illa stress la irukka nu check pannum + Predictive Fan ML.\n"
            "4. **AI Farming & Economics:** Season/light ku etha crop suggestions, live Agmarknet mandi price & profit benchmarks."
        ),
        "ta": (
            "**SMARTPOLY இணையதளம்** 3D Digital Twin, நேரடி சென்சார் வரைபடங்கள் (Analytics), தாவர அழுத்த & Fan AI, மற்றும் AI வேளாண்/சந்தை விலை வழிகாட்டியை ஒரே இடத்தில் வழங்குகிறது."
        ),
    },
    {
        "id": "difference_tulsi_rose",
        "module": "Tulsi vs Rose Digital Twin",
        "keywords": ["difference", "compare", "tulsi and rose", "tulsi vs rose"],
        "en": (
            "Key differences between **Tulsi** and **Rose** in SMARTPOLY:\n\n"
            "- **3D Model:** Tulsi loads Blender GLB assemblies (`flowerVaseclosed.glb` / `flowerVase.glb`); Rose uses a procedural interactive 3D Rose greenhouse scene.\n"
            "- **Climate Optimum:** Tulsi thrives in warm weather (**20–30.5°C**, tolerant up to ~35°C); Rose prefers cooler air (**15–25°C**) and experiences earlier warmth stress above 25°C.\n"
            "- **Economics:** Tulsi shows a TNAU 1-acre sample (**₹84,575** net/yr), while Rose compares Open-Field (**₹2.80 L** net/yr) vs. Polyhouse (**₹16.10 L** net/yr)."
        ),
        "tanglish": (
            "**Tulsi vs Rose Digital Twin difference:**\n\n"
            "- **3D Model:** Tulsi ku Blender GLB model irukku; Rose ku separate interactive 3D Rose plant & buds scene irukku.\n"
            "- **Temperature:** Tulsi warm climate (**20–30.5°C**) ku suit aagum; Rose cool climate (**15–25°C**) prefer pannum — 25°C ku mela ponaale warmth stress start aagum.\n"
            "- **Economics:** Tulsi TNAU sample **₹84,575/yr** net; Rose Open-field **₹2.80 L** vs Polyhouse **₹16.10 L** compare pannudhu."
        ),
        "ta": (
            "**துளசி (20–30.5°C)** வெப்பத்தைத் தாங்கும்; **ரோஜா (15–25°C)** குளிர்ந்த சூழலை விரும்பும். 3D மாதிரி மற்றும் 1 ஏக்கர் பொருளாதாரமும் இரண்டிற்கும் தனித்தனியே அமைக்கப்பட்டுள்ளன."
        ),
    },
]


_RAG_STOPWORDS = frozenset({
    "a", "about", "also", "an", "and", "are", "as", "at", "bad", "be", "best", "better",
    "between", "by", "can", "could", "do", "does", "every", "explain", "find", "for",
    "from", "get", "give", "good", "great", "help", "helpful", "how", "i", "in", "into",
    "is", "it", "its", "keep", "large", "let", "like", "look", "made", "make", "many",
    "me", "more", "most", "much", "my", "need", "new", "nice", "now", "of", "old", "on",
    "only", "or", "our", "please", "recommend", "recommended", "say", "see", "set",
    "should", "show", "small", "suggest", "tell", "that", "the", "their", "this", "to",
    "us", "use", "used", "using", "very", "want", "was", "way", "we", "what", "when",
    "where", "which", "who", "why", "will", "with", "work", "working", "works", "would",
    "you", "your",
})

_HYBRID_MIN_SCORE = 0.12
_CHAR_ONLY_TYPO_MIN_SCORE = 0.195
_KB_HYBRID_INDEX: dict[str, Any] | None = None


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9\u0b80-\u0bff]+", (text or "").lower())


def _extract_word_ngrams(tokens: list[str], drop_stopwords: bool = False) -> Counter[str]:
    """Extracts 1-gram and 2-gram terms, preserving UTF-8 Tamil/Tanglish/English tokens."""
    filtered = [t for t in tokens if not (drop_stopwords and t in _RAG_STOPWORDS)]
    counts: Counter[str] = Counter(filtered)
    for idx in range(len(tokens) - 1):
        t1, t2 = tokens[idx], tokens[idx + 1]
        if drop_stopwords and t1 in _RAG_STOPWORDS and t2 in _RAG_STOPWORDS:
            continue
        counts[f"{t1} {t2}"] += 1
    return counts


def _extract_char_wb_ngrams(tokens: list[str], min_n: int = 3, max_n: int = 5) -> Counter[str]:
    """Extracts word-boundary padded character n-grams (3-5) for typos and Tanglish/Tamil stems."""
    counts: Counter[str] = Counter()
    for tok in tokens:
        if tok in _RAG_STOPWORDS or len(tok) < 2:
            continue
        padded = f" {tok} "
        plen = len(padded)
        for n in range(min_n, max_n + 1):
            if plen < n:
                continue
            for idx in range(plen - n + 1):
                counts[padded[idx : idx + n]] += 1
    return counts


def _build_tfidf_matrix(doc_term_counts: list[Counter[str]]) -> tuple[dict[str, float], list[dict[str, float]]]:
    """Computes smooth IDF weights and L2-normalized sparse TF-IDF document vectors."""
    num_docs = len(doc_term_counts)
    df: Counter[str] = Counter()
    for counts in doc_term_counts:
        for term in counts:
            df[term] += 1

    idf = {
        term: math.log((num_docs + 1.0) / (freq + 1.0)) + 1.0
        for term, freq in df.items()
    }

    vectors: list[dict[str, float]] = []
    for counts in doc_term_counts:
        weighted = {
            term: (1.0 + math.log(tf)) * idf[term]
            for term, tf in counts.items()
            if tf > 0
        }
        norm = math.sqrt(sum(val * val for val in weighted.values()))
        if norm > 0.0:
            vectors.append({term: val / norm for term, val in weighted.items()})
        else:
            vectors.append({})
    return idf, vectors


def _cosine_similarity_sparse(query_counts: Counter[str], idf: dict[str, float], doc_vec: dict[str, float]) -> float:
    """Computes cosine similarity between L2-normalized query TF-IDF vector and a cached doc vector."""
    if not query_counts or not doc_vec:
        return 0.0
    q_weights: dict[str, float] = {}
    q_sq = 0.0
    for term, tf in query_counts.items():
        if tf <= 0:
            continue
        term_idf = idf.get(term)
        if term_idf is None:
            continue
        w = (1.0 + math.log(tf)) * term_idf
        q_weights[term] = w
        q_sq += w * w
    if q_sq <= 0.0:
        return 0.0
    q_norm = math.sqrt(q_sq)
    dot = 0.0
    for term, qw in q_weights.items():
        dw = doc_vec.get(term)
        if dw is not None:
            dot += (qw / q_norm) * dw
    return dot


def _get_or_build_kb_index() -> dict[str, Any]:
    """
    Builds and caches per-language-variant (en, tanglish, ta) TF-IDF word & char_wb
    vectors across all 17 chunks once at import/startup so queries never dilute scores
    across mixed scripts or rebuild matrices.
    """
    global _KB_HYBRID_INDEX
    if _KB_HYBRID_INDEX is not None:
        return _KB_HYBRID_INDEX

    word_docs: list[Counter[str]] = []
    char_docs: list[Counter[str]] = []
    chunk_token_sets: list[set[str]] = []
    variant_map: list[list[int]] = []

    for chunk in KNOWLEDGE_CHUNKS:
        header = f"{chunk.get('module') or ''} {' '.join(str(k) for k in chunk.get('keywords', []))}"
        merged_tokens: set[str] = set()
        v_indices: list[int] = []
        for lang_key in ("en", "tanglish", "ta"):
            body = str(chunk.get(lang_key) or "").strip()
            if not body:
                continue
            tokens = _tokenize(f"{header} {body}")
            merged_tokens.update(tokens)
            v_indices.append(len(word_docs))
            word_docs.append(_extract_word_ngrams(tokens, drop_stopwords=True))
            char_docs.append(_extract_char_wb_ngrams(tokens, min_n=3, max_n=5))
        chunk_token_sets.append(merged_tokens)
        variant_map.append(v_indices)

    word_idf, word_vecs = _build_tfidf_matrix(word_docs)
    char_idf, char_vecs = _build_tfidf_matrix(char_docs)

    _KB_HYBRID_INDEX = {
        "chunks": KNOWLEDGE_CHUNKS,
        "variant_map": variant_map,
        "word_idf": word_idf,
        "word_vecs": word_vecs,
        "char_idf": char_idf,
        "char_vecs": char_vecs,
        "chunk_token_sets": chunk_token_sets,
    }
    return _KB_HYBRID_INDEX


def _score_kb_chunks_hybrid(query: str) -> list[tuple[float, dict[str, Any]]]:
    """Scores chunks using cached TF-IDF word n-grams, char_wb n-grams, and keyword overlap."""
    q_clean = (query or "").strip()
    if not q_clean:
        return []
    q_tokens = _tokenize(q_clean)
    if not q_tokens:
        return []

    q_lower = q_clean.lower()
    q_token_set = set(q_tokens)
    q_content_tokens = {t for t in q_tokens if t not in _RAG_STOPWORDS and len(t) >= 2}
    q_word_counts = _extract_word_ngrams(q_tokens, drop_stopwords=True)
    q_char_counts = _extract_char_wb_ngrams(q_tokens, min_n=3, max_n=5)

    if not q_word_counts and not q_char_counts:
        return []

    index = _get_or_build_kb_index()
    chunks = index["chunks"]
    variant_map = index["variant_map"]
    word_idf = index["word_idf"]
    word_vecs = index["word_vecs"]
    char_idf = index["char_idf"]
    char_vecs = index["char_vecs"]
    chunk_token_sets = index["chunk_token_sets"]

    scored: list[tuple[float, dict[str, Any]]] = []
    for idx, chunk in enumerate(chunks):
        kw_raw = 0.0
        for kw in chunk.get("keywords", []):
            if " " in kw:
                if kw in q_lower:
                    kw_raw += 3.5
            elif kw in q_token_set:
                kw_raw += 2.2

        doc_overlap = len(q_content_tokens & chunk_token_sets[idx])
        kw_combined = kw_raw + min(2.0, doc_overlap * 0.45)
        kw_norm = min(1.0, kw_combined / 6.0)

        v_indices = variant_map[idx]
        word_cos = max(
            (_cosine_similarity_sparse(q_word_counts, word_idf, word_vecs[vi]) for vi in v_indices),
            default=0.0,
        )
        char_cos = max(
            (_cosine_similarity_sparse(q_char_counts, char_idf, char_vecs[vi]) for vi in v_indices),
            default=0.0,
        )

        hybrid_score = 0.45 * word_cos + 0.30 * char_cos + 0.25 * kw_norm

        # Conservative lexical signal gate to prevent unrelated out-of-domain noise passing domain guard
        has_keyword_signal = kw_raw >= 2.0
        has_word_signal = doc_overlap >= 1 and word_cos >= 0.06
        has_blended_typo_signal = word_cos >= 0.025 and char_cos >= 0.14
        has_pure_typo_signal = char_cos >= _CHAR_ONLY_TYPO_MIN_SCORE

        if (
            hybrid_score >= _HYBRID_MIN_SCORE
            and (has_keyword_signal or has_word_signal or has_blended_typo_signal)
        ) or has_pure_typo_signal:
            scored.append((hybrid_score, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)
    return scored


def retrieve_kb_chunks(query: str, top_k: int = 2) -> list[dict[str, Any]]:
    """
    Hybrid lexical RAG retriever combining cached TF-IDF word n-grams (1-2),
    character n-grams (3-5 char_wb for typos/Tanglish/Tamil variations),
    existing keyword overlap scoring, and cosine similarity.
    Note: Performs lexical/morphological similarity matching (not neural embeddings).
    """
    if top_k <= 0 or not isinstance(query, str) or not query.strip():
        return []
    scored = _score_kb_chunks_hybrid(query)
    return [item[1] for item in scored[:top_k]]


# Build and warm cache once on module import
_get_or_build_kb_index()


# ---------------------------------------------------------------------------
# 2. CROP CATALOG, EXTENDED CUSTOM CROPS & VERIFIED ECONOMICS BENCHMARKS
# ---------------------------------------------------------------------------

CORE_CROP_CATALOG: dict[str, dict[str, Any]] = {
    "tulsi": {
        "id": "tulsi",
        "name": "Tulsi (Sacred Basil)",
        "emoji": "🌿",
        "suitable_seasons": ["kharif", "summer", "rabi"],
        "suitable_regions": ["tn-plains", "semi-arid", "coastal", "polyhouse"],
        "light_supports": ["full-sun", "partial-shade"],
        "water_demand": "Moderate",
        "temp_optimal": (20.0, 30.5),
        "temp_broad": (20.0, 35.0),
        "humidity": (50, 80),
        "soil": "Well-drained sandy loam to loam (pH 6.0–7.5)",
        "light": "Full tropical sunlight (6+ hrs/day)",
        "duration": "90–95 days first cut; ratoon cuts every 65–75 days",
        "planting_period": "June–July or February–March",
        "economics": {
            "source": "TNAU 1-Acre Reference Case (Historical Sample)",
            "yield_kg": 15000,
            "price_per_kg": 6,
            "gross_revenue": 90000,
            "expenses": 5425,
            "net_income": 84575,
            "field_avg_note": "TNAU field average 10,000 kg/ha/yr; irrigated potential up to 20,000 kg/ha/yr.",
        },
        "steps": [
            "Raise nursery seedlings for ~6 weeks (4–5 leaf stage).",
            "Transplant into well-drained sandy loam (pH 6.0–7.5) spaced 40 × 40 cm.",
            "Water twice weekly in month 1, then weekly without waterlogging.",
            "Harvest at bloom (~90–95 days) cutting 15–20 cm above ground for ratoon regrowth.",
        ],
    },
    "rose": {
        "id": "rose",
        "name": "Rose",
        "emoji": "🌹",
        "suitable_seasons": ["rabi", "kharif"],
        "suitable_regions": ["hill-cool", "polyhouse", "tn-plains"],
        "light_supports": ["full-sun", "partial-shade"],
        "water_demand": "Moderate",
        "temp_optimal": (15.0, 25.0),
        "temp_broad": (15.0, 28.0),
        "humidity": (55, 75),
        "soil": "Well-drained organic-rich loam (pH 6.0–7.0)",
        "light": "Bright sunlight (5–6+ hrs/day)",
        "duration": "First flowering flush 60–90 days after establishment",
        "planting_period": "Cool season / October–February in Tamil Nadu plains",
        "economics": {
            "source": "SMARTPOLY 1-Acre Reference (TNAU Open-Field & NHB 2023–24 Polyhouse)",
            "open_field": {
                "setup": 150000,
                "opex": 120000,
                "gross": 400000,
                "net": 280000,
                "yield_label": "~4.0 lakh flowers/acre/yr @ ₹1.00/flower",
            },
            "polyhouse": {
                "setup": 5080000,
                "opex": 550000,
                "gross": 2160000,
                "net": 1610000,
                "yield_label": "~3.6 lakh stems/acre/yr @ ₹6.00/stem",
            },
        },
        "steps": [
            "Plant in well-drained rich organic loam with good airflow.",
            "Maintain cool conditions (15–25°C optimum; ventilate when warm).",
            "Water evenly at the root zone without wetting foliage at night.",
            "Prune spent blooms to stimulate fresh buds.",
        ],
    },
    "tomato": {
        "id": "tomato",
        "name": "Tomato",
        "emoji": "🍅",
        "suitable_seasons": ["rabi", "kharif"],
        "suitable_regions": ["tn-plains", "semi-arid", "hill-cool", "polyhouse"],
        "light_supports": ["full-sun", "partial-shade"],
        "water_demand": "Moderate-High",
        "temp_optimal": (18.0, 29.0),
        "temp_broad": (18.0, 32.0),
        "humidity": (55, 75),
        "soil": "Deep well-drained sandy loam to loam (pH 6.0–7.0)",
        "light": "Full sunlight (6–8 hrs/day)",
        "duration": "110–135 days total (~60–85 days post-transplant)",
        "planting_period": "May–June (Kharif) & November–December (Rabi)",
        "economics": {
            "source": "TNAU Open-Field Illustrative Baseline (1 Acre)",
            "yield_kg": 10000,
            "price_per_kg": 18,
            "gross_revenue": 180000,
            "expenses": 42200,
            "net_income": 137800,
            "field_avg_note": "TNAU reference yield ~10,000–12,000 kg/acre; mandi price varies widely seasonally.",
        },
        "steps": [
            "Raise hardened nursery seedlings for 25–30 days.",
            "Transplant into well-drained loamy soil spaced 60 × 45 cm.",
            "Water consistently every 4–7 days and ensure 6+ hours bright light.",
            "Pick ripening fruit every 4–5 days starting ~60–85 days post-transplant.",
        ],
    },
    "chilli": {
        "id": "chilli",
        "name": "Chilli",
        "emoji": "🌶️",
        "suitable_seasons": ["kharif", "rabi"],
        "suitable_regions": ["tn-plains", "semi-arid", "coastal", "polyhouse"],
        "light_supports": ["full-sun"],
        "water_demand": "Moderate",
        "temp_optimal": (20.0, 32.0),
        "temp_broad": (18.0, 34.0),
        "humidity": (55, 75),
        "soil": "Well-drained sandy loam or black loam (pH 6.0–7.0)",
        "light": "Full sunlight (6+ hrs/day)",
        "duration": "Green chillies from ~75 days post-transplant",
        "planting_period": "June–July & September–October",
        "steps": [
            "Grow nursery seedlings for ~40 days under protective mesh.",
            "Transplant into well-drained loam soil.",
            "Water moderately without stagnation and give full sun.",
            "Pick green chillies from ~75 days after transplanting.",
        ],
    },
    "spinach": {
        "id": "spinach",
        "name": "Spinach (Palak)",
        "emoji": "🥬",
        "suitable_seasons": ["rabi", "kharif"],
        "suitable_regions": ["tn-plains", "hill-cool", "coastal", "polyhouse"],
        "light_supports": ["full-sun", "partial-shade"],
        "water_demand": "Moderate",
        "temp_optimal": (15.0, 26.0),
        "temp_broad": (14.0, 28.0),
        "humidity": (55, 75),
        "soil": "Loose compost-rich loam (pH 6.0–7.5)",
        "light": "Bright light or light partial shade in hot afternoons",
        "duration": "First harvest in 30–40 days",
        "planting_period": "October–February or mild monsoon months",
        "steps": [
            "Sow directly into loose compost-rich beds.",
            "Water lightly every 3–5 days to keep soil cool and moist.",
            "Provide gentle shade if afternoon heat spikes.",
            "Cut tender outer leaves from days 30–40.",
        ],
    },
    "cucumber": {
        "id": "cucumber",
        "name": "Cucumber",
        "emoji": "🥒",
        "suitable_seasons": ["summer", "kharif"],
        "suitable_regions": ["tn-plains", "semi-arid", "coastal", "polyhouse"],
        "light_supports": ["full-sun"],
        "water_demand": "Moderate-High",
        "temp_optimal": (20.0, 32.0),
        "temp_broad": (18.0, 34.0),
        "humidity": (60, 80),
        "soil": "Well-drained sandy loam (pH 6.0–7.0)",
        "light": "Full bright sunlight (6+ hrs/day)",
        "duration": "45–55 days to crisp harvest",
        "planting_period": "January–March (Summer) & June–July (Kharif)",
        "steps": [
            "Sow in warm moist beds and train vines onto a trellis early.",
            "Maintain consistent moisture during flowering and fruiting.",
            "Harvest bright green cucumbers every 2–3 days starting days 45–55.",
        ],
    },
    "brinjal": {
        "id": "brinjal",
        "name": "Brinjal (Eggplant)",
        "emoji": "🍆",
        "suitable_seasons": ["kharif", "rabi", "summer"],
        "suitable_regions": ["tn-plains", "semi-arid", "coastal", "polyhouse"],
        "light_supports": ["full-sun"],
        "water_demand": "Moderate",
        "temp_optimal": (20.0, 33.0),
        "temp_broad": (18.0, 35.0),
        "humidity": (55, 75),
        "soil": "Deep fertile well-drained loam (pH 5.5–6.8)",
        "light": "Full sunlight (6+ hrs/day)",
        "duration": "65–75 days post-transplant",
        "planting_period": "May–June, Sep–Oct, or Jan–Feb",
        "steps": [
            "Transplant 30–35 day seedlings spaced ~60 × 60 cm.",
            "Provide full sun and regular watering every 5–7 days.",
            "Harvest glossy fruits starting ~65–75 days post-transplant.",
        ],
    },
}

EXTENDED_CUSTOM_CROPS: dict[str, dict[str, Any]] = {
    "okra": {
        "name": "Okra (Bhindi)",
        "emoji": "🌿",
        "temp_optimal": (22.0, 35.0),
        "soil": "Well-drained sandy loam to clay loam",
        "water_demand": "Moderate",
        "duration": "45–55 days to first tender pods",
        "spacing": "45 × 30 cm",
        "yield_per_acre": 5000,
    },
    "coriander": {
        "name": "Coriander (Dhaniya)",
        "emoji": "🌿",
        "temp_optimal": (17.0, 27.0),
        "soil": "Well-drained loamy soil",
        "water_demand": "Moderate",
        "duration": "30–40 days for fresh leaves",
        "spacing": "20 × 10 cm",
        "yield_per_acre": 2500,
    },
    "mint": {
        "name": "Mint (Pudina)",
        "emoji": "🌿",
        "temp_optimal": (18.0, 28.0),
        "soil": "Moist humus-rich loam",
        "water_demand": "Moderate-High",
        "duration": "First cut ~40–50 days",
        "spacing": "30 × 15 cm",
        "yield_per_acre": 4000,
    },
    "capsicum": {
        "name": "Capsicum (Bell Pepper)",
        "emoji": "🫑",
        "temp_optimal": (18.0, 28.0),
        "soil": "Rich well-drained loam (pH 6.0–7.0)",
        "water_demand": "Moderate-High",
        "duration": "65–80 days post-transplant",
        "spacing": "45 × 45 cm",
        "yield_per_acre": 12000,
    },
    "amaranthus": {
        "name": "Amaranthus (Keerai)",
        "emoji": "🥬",
        "temp_optimal": (22.0, 34.0),
        "soil": "Fertile sandy loam",
        "water_demand": "Moderate",
        "duration": "25–30 days first harvest",
        "spacing": "20 × 10 cm",
        "yield_per_acre": 6000,
    },
    "fenugreek": {
        "name": "Fenugreek (Methi)",
        "emoji": "🌿",
        "temp_optimal": (15.0, 25.0),
        "soil": "Loamy soil",
        "water_demand": "Low-Moderate",
        "duration": "25–35 days for greens",
        "spacing": "20 × 10 cm",
        "yield_per_acre": 3000,
    },
    "carrot": {
        "name": "Carrot",
        "emoji": "🥕",
        "temp_optimal": (15.0, 22.0),
        "soil": "Deep loose sandy loam",
        "water_demand": "Moderate",
        "duration": "75–90 days",
        "spacing": "25 × 10 cm",
        "yield_per_acre": 10000,
    },
    "strawberry": {
        "name": "Strawberry",
        "emoji": "🍓",
        "temp_optimal": (15.0, 24.0),
        "soil": "Well-drained slightly acidic sandy loam (pH 5.5–6.5)",
        "water_demand": "Moderate",
        "duration": "60–90 days",
        "spacing": "30 × 30 cm",
        "yield_per_acre": 5000,
    },
}


# ---------------------------------------------------------------------------
# 3. EXACT PYTHON MIRROR OF AI FARMING SEASONAL & PROFIT ENGINE
# ---------------------------------------------------------------------------

def detect_current_season_from_month(dt: datetime | None = None) -> tuple[str, str]:
    """Matches src/utils/farmingDecisionEngine.js detectCurrentSeasonFromMonth."""
    now = dt or datetime.now()
    m = now.month - 1  # JS getMonth() is 0-indexed
    if 5 <= m <= 8:
        return "kharif", f"{now.strftime('%b')} · Kharif · Monsoon"
    if 2 <= m <= 4:
        return "summer", f"{now.strftime('%b')} · Summer / Zaid"
    return "rabi", f"{now.strftime('%b')} · Rabi · Cool/Dry"


def detect_light_exposure_from_lux(light_lux: float | None) -> str | None:
    """Matches src/utils/farmingDecisionEngine.js detectLightExposureFromSensor."""
    if light_lux is None:
        return None
    try:
        val = float(light_lux)
    except (TypeError, ValueError):
        return None
    if math.isnan(val):
        return None
    return "full-sun" if val >= 1500.0 else "partial-shade"


def evaluate_seasonal_recommendations(
    latest_sensor: dict[str, Any] | None = None,
    outdoor_weather: dict[str, Any] | None = None,
    region_id: str = "tn-plains",
    water_availability: str = "moderate",
) -> dict[str, Any]:
    """
    Mirrors AI Farming's `generateSeasonalRecommendations` over the 6 core crops
    (excluding Rose from AI Farming's 6 seasonal advisor entries: tulsi, tomato,
    chilli, spinach, cucumber, brinjal) using real calendar month, BH1750 lux,
    live outdoor weather temperature (if reachable), and greenhouse temperature.
    """
    season_id, season_label = detect_current_season_from_month()
    lux_val = latest_sensor.get("light") if latest_sensor else None
    light_mode = detect_light_exposure_from_lux(lux_val) or "full-sun"

    outdoor_temp = None
    if outdoor_weather and outdoor_weather.get("status") == "OK":
        cur = outdoor_weather.get("current") or {}
        if isinstance(cur.get("temperature_c"), (int, float)):
            outdoor_temp = float(cur["temperature_c"])

    greenhouse_temp = (
        float(latest_sensor["temperature"])
        if latest_sensor and isinstance(latest_sensor.get("temperature"), (int, float))
        else None
    )
    ref_temp = outdoor_temp if outdoor_temp is not None else greenhouse_temp

    matches: list[dict[str, Any]] = []
    for cid in ("tulsi", "tomato", "chilli", "spinach", "cucumber", "brinjal"):
        crop = CORE_CROP_CATALOG[cid]
        season_match = season_id in crop["suitable_seasons"]
        region_match = region_id in crop["suitable_regions"]
        light_match = light_mode in crop["light_supports"]
        water_match = not (water_availability == "limited" and crop["water_demand"] in ("High", "Moderate-High"))

        thermal_status = "UNVERIFIED_LIVE"
        t_min, t_max = crop["temp_optimal"]
        if ref_temp is not None:
            thermal_status = "IN_RANGE" if (t_min <= ref_temp <= t_max) else "OUT_OF_RANGE"

        if season_match and region_match and water_match and light_match and thermal_status != "OUT_OF_RANGE":
            tier = "RECOMMENDED"
        elif (season_match or region_match) and water_match:
            tier = "CONDITIONAL"
        else:
            tier = "LOW_FIT"

        matches.append(
            {
                "id": cid,
                "name": crop["name"],
                "emoji": crop["emoji"],
                "tier": tier,
                "thermal_status": thermal_status,
                "temp_range": (t_min, t_max),
                "light_match": light_match,
                "season_match": season_match,
            }
        )

    tier_rank = {"RECOMMENDED": 0, "CONDITIONAL": 1, "LOW_FIT": 2}
    matches.sort(key=lambda r: tier_rank[r["tier"]])

    return {
        "season_id": season_id,
        "season_label": season_label,
        "light_mode": light_mode,
        "lux": lux_val,
        "outdoor_temp_c": outdoor_temp,
        "greenhouse_temp_c": greenhouse_temp,
        "ref_temp_c": ref_temp,
        "ref_temp_source": "Open-Meteo outdoor" if outdoor_temp is not None else ("Greenhouse sensor" if greenhouse_temp is not None else "Unavailable"),
        "matches": matches,
    }
