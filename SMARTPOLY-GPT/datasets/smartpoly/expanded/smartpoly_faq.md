# SMARTPOLY Technical FAQ

**Q1. What is SMARTPOLY?**  
SMARTPOLY is an IoT-enabled Smart Greenhouse Digital Twin, automated exhaust ventilation, plant stress monitoring, and AI farming decision-support system designed around a `60 × 40 cm` prototype greenhouse for Tulsi and Rose.

**Q2. Which 4 environmental inputs does SMARTPOLY monitor and require for fan ML?**  
Temperature (`SHT31`, °C), Relative Humidity (`SHT31`, %), Soil Moisture (`FC-28`, %), and Light Intensity (`BH1750`, lux).

**Q3. Does SMARTPOLY use Node.js/Express and MongoDB in its backend?**  
No. The implemented backend is **Python FastAPI (`0.141.1`) + Uvicorn** (`backend/api.py`) backed by **SQLite** locally and **Supabase PostgreSQL** in production (`backend/database.py`).

**Q4. How does exhaust fan safety work, and can ML override temperature limits?**  
Deterministic hysteresis (`>= 32.0 °C` ON, `<= 28.0 °C` OFF, previous state held inside `28–32 °C`) is strictly authoritative (`ml_override_allowed: False`). The `RF-FAN-1.0.0` Random Forest acts as an experimental multi-parameter advisor only.

**Q5. Why are there no `.pkl` Random Forest files for Tulsi plant stress prediction?**  
Auditing `ml/data/tulsi_environmental_dataset.csv` after removing synthetic records left `n = 11` genuine literature rows with `0/11` multi-sensor overlap across all 4 modalities. Forced RF training was disabled in `ml/train.py` and replaced with transparent research-reference zones (`ml/research_advisory.py`).

**Q6. Why are uncalibrated FC-28 readings not treated as equal to % SWC/FC?**  
Uncalibrated FC-28 values reflect soil electrical conductivity/resistance between air (`920` ADC) and water (`340` ADC), whereas published drought thresholds (Toth et al. 2026) measure gravimetric Soil Water Capacity (`% SWC/FC`). Empirical calibration via `ml/calibration.py` (`>= 3` points) is required before direct hardware comparison.

**Q7. Are `ArduinoOTA` and `LittleFS` implemented in the ESP8266 firmware?**  
No. `hardware/esp8266_smartpoly_fan/esp8266_smartpoly_fan.ino` implements WiFi HTTPS POST, I2C sensor acquisition, fault shutoff, 15-second relay dwell, and offline hysteresis fallback in RAM, while `ArduinoOTA` and `LittleFS` flash buffering remain unimplemented / planned.

**Q8. How does SMARTPOLY keep outdoor weather working after cloud deployment?**  
`GET /api/weather/current` uses `Open-Meteo` primary with automatic `MET Norway` server fallback and 10-minute caching; if the backend still returns `UNAVAILABLE`, `useSensorTelemetry.js` executes a direct browser fallback to `api.open-meteo.com`.

**Q9. Does the 15-minute growth simulation mean real Tulsi grows in 15 minutes?**  
No. It is explicitly flagged `ACCELERATED PLANT GROWTH SIMULATION` (`3` min per stage, `is_measured: false`) for Digital Twin visualization; real Tulsi takes `~90` days to first harvest under TNAU field guidance.

**Q10. Does the SMARTPOLY AI Assistant call OpenAI, Gemini, or Claude APIs?**  
No. `backend/smartpoly_assistant.py` runs an offline-capable in-house multilingual engine (English, Tamil, Tanglish) paired with `backend/smartpoly_kb.py` and live backend telemetry/API hooks without paid external LLM APIs.
