# ESP8266 NodeMCU Firmware Documentation

## 1. Firmware Overview (`hardware/esp8266_smartpoly_fan/esp8266_smartpoly_fan.ino`)
The embedded firmware targets the **ESP8266 NodeMCU (LOLIN V3)** board. It continuously samples four environmental parameters every 2 seconds, posts telemetry over HTTPS to the SMARTPOLY FastAPI backend, evaluates multi-parameter ML fan recommendations, and enforces local deterministic safety control over an active-low relay connected to the greenhouse exhaust fan.

## 2. Pin Mapping & Hardware Interfaces

| Component | ESP8266 Pin | GPIO / Bus | Configuration Details |
|---|---|---|---|
| **SHT31 (Temp & RH)** | `D2` (SDA), `D1` (SCL) | I2C (`Wire.begin(D2, D1)`) | Address `0x44` |
| **BH1750 (Light Lux)** | `D2` (SDA), `D1` (SCL) | I2C (`Wire.begin(D2, D1)`) | Address `0x23`, `BH1750::CONTINUOUS_HIGH_RES_MODE` |
| **FC-28 (Soil Moisture)** | `A0` | 10-bit Analog ADC (`0–1023`) | Dry endpoint `920`, Wet endpoint `340` |
| **Exhaust Fan Relay** | `D5` | Digital Output (`GPIO14`) | `RELAY_ACTIVE_LOW = true` (`LOW` = Fan ON, `HIGH` = Fan OFF) |
| **Debug Console** | UART0 (`USB`) | Serial (`115200` baud) | Telemetry, WiFi, and safety logs |

## 3. Required Arduino Libraries
Listed in header comments of `esp8266_smartpoly_fan.ino`:
- `ESP8266WiFi` and `ESP8266HTTPClient` (`WiFiClientSecure`) — ESP8266 Arduino Core
- `Wire` — built-in I2C library
- `Adafruit_SHT31` (+ `Adafruit BusIO`)
- `BH1750` (`claws/BH1750`)
- `ArduinoJson` (`>= v6.21`, uses `StaticJsonDocument<256>` and `StaticJsonDocument<768>`)

## 4. Firmware Configuration Constants
All deployment secrets use placeholder strings in source control:
- `WIFI_SSID`, `WIFI_PASS` (never hardcoded in repository)
- `API_URL = "https://your-smartpoly-api.onrender.com/api/fan-control/hardware"`
- `DEVICE_TOKEN` (sent as HTTP header `X-Device-Token`)
- `NODE_ID = "ESP8266_01"`
- `SAMPLE_INTERVAL_MS = 2000UL`
- `MIN_RELAY_HOLD_MS = 15000UL`
- `SAFETY_FAN_ON_TEMP_C = 32.0f`
- `SAFETY_FAN_OFF_TEMP_C = 28.0f`

## 5. Key Firmware Functions

| Function | Role |
|---|---|
| `setup()` | Initializes Serial (`115200`), configures `RELAY_PIN` to safe OFF state, starts I2C (`SHT31` `0x44`, `BH1750` `0x23`), connects to WiFi (up to `30` attempts x `500 ms` = `15 s` before falling back to offline mode). |
| `readFc28SoilPercent(int& rawAdcOut)` | Reads `analogRead(A0)`, validates `0..1023`, linearly interpolates between `FC28_DRY_ADC` (`920`) and `FC28_WET_ADC` (`340`), clamps to `0..100%`. |
| `validateFourSensors(t, h, s, l)` | Rejects `NaN` or out-of-range inputs (`T` in `[-20, 85]`, `H` in `[0, 100]`, `S` in `[0, 100]`, `L` in `[0, 200000]`). |
| `readConfirmedRelayState()` | Reads GPIO level on `RELAY_PIN` directly (accounting for `RELAY_ACTIVE_LOW`) to report actual hardware latch state. |
| `evaluateDeterministicSafety(tempC, prevFanOn, mlSuggestedOn)` | Always forces `true` (ON) when `tempC >= 32.0`, `false` (OFF) when `tempC <= 28.0`, and uses `mlSuggestedOn || prevFanOn` inside the `28–32 °C` deadband. |
| `applyRelayOutput(turnOn, reason)` | Prevents relay chatter by enforcing `MIN_RELAY_HOLD_MS` (`15,000 ms`) before turning OFF; emergency high-temperature safety ON switches immediately. |
| `loop()` | Re-probes uninitialized I2C sensors, acquires all 4 readings every `2000 ms`, enforces safe relay OFF on sensor fault, sends HTTPS `POST` when WiFi is connected, parses `resp["prediction"]`, applies safety guard, updates relay, and logs telemetry to Serial. |

## 6. Implemented vs. Missing / Planned Firmware Capabilities
- **Implemented**: I2C recovery re-init on loop if `sht31Ready` or `bh1750Ready` is false; HTTPS POST with `X-Device-Token`; strict 4-sensor fault cutoff; deterministic hysteresis offline fallback; 15-second anti-chatter dwell protection; GPIO hardware latch confirmation (`actual_fan_status`).
- **Missing / Planned (Not Yet in `.ino`)**:
  - **ArduinoOTA**: Not implemented in `esp8266_smartpoly_fan.ino`; firmware updates currently require USB flashing.
  - **LittleFS Offline Buffering**: Not implemented in `esp8266_smartpoly_fan.ino`; during WiFi outages, telemetry is not queued to flash for post-outage backfill.
  - **TLS Root CA Pinning**: Line 163 currently calls `client.setInsecure()` with a comment advising replacement with a root CA fingerprint/certificate before unattended production deployment.
  - **Non-blocking WiFi Reconnect**: `setup()` runs a bounded 15-second WiFi connection attempt; `loop()` checks `WiFi.status() == WL_CONNECTED` and drops into `wifi_offline_safety_fallback` if disconnected without re-triggering `WiFi.begin()`.
