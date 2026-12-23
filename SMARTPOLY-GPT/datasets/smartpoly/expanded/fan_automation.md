# Exhaust Fan Automation & Safety Hysteresis

## 1. Authoritative Control Architecture
SMARTPOLY separates **authoritative thermal safety hysteresis** (which controls physical hardware and simulation state) from **experimental multi-parameter ML suggestions (`RF-FAN-1.0.0`)**.

```
                   Temperature >= 32.0 C  --->  FAN = ON  (Safety Heat Override)
                   Temperature <= 28.0 C  --->  FAN = OFF (Safety Cool Shutoff)
28.0 C < Temp < 32.0 C (Hysteresis Deadband):
  - Simulator / receiver.py : Maintain previous fan_status
  - ESP8266 + ML Advisory   : Apply ML prediction / hold prior confirmed state
  - ESP8266 Startup / Sim   : Simulation holds OFF for first 60s (FAN_ACTIVATION_DELAY_SECONDS)
  - ESP8266 Relay Guard     : Hold ON at least 15,000 ms (MIN_RELAY_HOLD_MS) to stop relay chatter
  - Any Sensor Invalid/NaN  : Force relay OFF immediately (ESP8266 fail-safe)
```

## 2. Deterministic Hysteresis Rules
Implemented consistently across `backend/simulation_runner.py`, `ml/research_advisory.py` (`enforce_fan_safety_hysteresis`), `ml/fan_control/predict.py` (`deterministic_fan_safety_fallback`), and `hardware/esp8266_smartpoly_fan/esp8266_smartpoly_fan.ino` (`evaluateDeterministicSafety`):
- **`temperature >= 32.0 °C`**: Unconditionally activates exhaust fan (`"ON"`).
- **`temperature <= 28.0 °C`**: Unconditionally deactivates exhaust fan (`"OFF"`).
- **`28.0 °C < temperature < 32.0 °C`**: Deadband preserves previous `"ON"`/`"OFF"` state so rapid sensor jitter around a single threshold never chatters the relay.
- **Simulation Startup Delay**: `FAN_ACTIVATION_DELAY_SECONDS = 60.0` seconds keeps simulated `fan_status = "OFF"` during Stage 1 arming (`0–60 s`) before activating automatic hysteresis evaluation.

## 3. Hardware Relay Safety & Confirmation (`esp8266_smartpoly_fan.ino`)
- **GPIO Wiring**: Relay signal attached to `D5` (`GPIO14`), `RELAY_ACTIVE_LOW = true` (`LOW` drives fan ON, `HIGH` turns fan OFF).
- **Anti-Chatter Hold Timer**: `MIN_RELAY_HOLD_MS = 15000UL` (`15` seconds). Once switched ON, the relay will not switch OFF until `15` seconds elapse, while high-temperature safety ON switches immediately.
- **Sensor Fault Fail-Safe**: If `validateFourSensors(T, RH, Soil, Lux)` fails (e.g., disconnected I2C `SHT31` or `BH1750`, or out-of-range `FC-28`), `applyRelayOutput(false, "invalid_or_missing_sensors")` disables the relay safely.
- **Physical State Confirmation**: `readConfirmedRelayState()` reads the actual `digitalRead(RELAY_PIN)` hardware level and reports `actual_fan_status` in `POST /api/fan-control/hardware`, letting the backend/UI distinguish `predicted_fan_status` (`pending_command`) from `actual_fan_status` (`relay_confirmed`).

## 4. 3D Digital Twin Fan Synchronization (`BlenderGreenhouseViewer.jsx`)
- Extracts the separated rotor mesh named `fan` while keeping its housing (`Plane001`) stationary.
- Smooth angular velocity ramping in `useFrame()`:
  - Target velocity when `fan_status === "ON"`: `FAN_TARGET_RAD_PER_SEC = 14.0 rad/s` (exponential spin-up `lambda = 3.4`).
  - Smooth coast-down when `"OFF"`: `FAN_COAST_DOWN_LAMBDA = 1.9`.
