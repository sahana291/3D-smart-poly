/*
 * SMARTPOLY ESP8266 NodeMCU (LOLIN V3) — Multi-Parameter Fan Automation & Safety Controller
 *
 * Sensors:
 *   - SHT31  (I2C: SDA=D2/GPIO4, SCL=D1/GPIO5) -> Temperature (C) & Humidity (%)
 *   - BH1750 (I2C: SDA=D2/GPIO4, SCL=D1/GPIO5) -> Light Intensity (lux)
 *   - FC-28  (Analog: A0)                      -> Soil Moisture (%)
 *   - Relay  (Digital: D5/GPIO14)              -> Greenhouse Exhaust Fan
 *
 * Libraries required (Arduino Library Manager):
 *   - ESP8266WiFi / ESP8266HTTPClient (ESP8266 Arduino Core)
 *   - Adafruit SHT31 Library (+ Adafruit BusIO)
 *   - BH1750 (claws/BH1750)
 *   - ArduinoJson (>= v6.21)
 */

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <Adafruit_SHT31.h>
#include <BH1750.h>
#include <ArduinoJson.h>

// ---------------- Configuration Placeholders (DO NOT COMMIT REAL CREDENTIALS) ----------------
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* API_URL = "https://your-smartpoly-api.onrender.com/api/fan-control/hardware";
const char* DEVICE_TOKEN = "REPLACE_WITH_SMARTPOLY_DEVICE_TOKEN";
const char* NODE_ID = "ESP8266_01";

// ---------------- Hardware Pin & Polarity Settings ----------------
const uint8_t RELAY_PIN = D5;             // GPIO14
const bool RELAY_ACTIVE_LOW = true;       // Configurable polarity (true for common opto-relay boards)

// FC-28 calibration endpoints measured on dry air vs immersed in water
const int FC28_DRY_ADC = 920;
const int FC28_WET_ADC = 340;

// Safety & Anti-Chatter Timing
const unsigned long SAMPLE_INTERVAL_MS = 2000UL;
const unsigned long MIN_RELAY_HOLD_MS = 15000UL;  // Minimum dwell time between relay switches
const float SAFETY_FAN_ON_TEMP_C = 32.0f;
const float SAFETY_FAN_OFF_TEMP_C = 28.0f;

Adafruit_SHT31 sht31 = Adafruit_SHT31();
BH1750 lightMeter(0x23);

bool sht31Ready = false;
bool bh1750Ready = false;
bool relayState = false;  // Authoritative hardware latch state (false=OFF, true=ON)
unsigned long lastSampleMs = 0;
unsigned long lastRelaySwitchMs = 0;

void applyRelayOutput(bool turnOn, const char* reason) {
  unsigned long nowMs = millis();
  if (turnOn == relayState) {
    return;
  }
  // Enforce anti-chatter dwell timer EXCEPT for emergency high-temp safety turn-on
  if ((nowMs - lastRelaySwitchMs) < MIN_RELAY_HOLD_MS && !turnOn) {
    Serial.println("[SAFETY] Holding relay state inside minimum dwell interval.");
    return;
  }
  relayState = turnOn;
  lastRelaySwitchMs = nowMs;
  bool pinLevel = RELAY_ACTIVE_LOW ? !turnOn : turnOn;
  digitalWrite(RELAY_PIN, pinLevel ? HIGH : LOW);
  Serial.printf("[RELAY] Switched -> %s (%s)\n", turnOn ? "ON" : "OFF", reason);
}

// Read confirmed relay output level directly from hardware latch/GPIO
bool readConfirmedRelayState() {
  int level = digitalRead(RELAY_PIN);
  return RELAY_ACTIVE_LOW ? (level == LOW) : (level == HIGH);
}

float readFc28SoilPercent(int& rawAdcOut) {
  rawAdcOut = analogRead(A0);
  if (rawAdcOut < 0 || rawAdcOut > 1023) {
    return NAN;
  }
  float pct = 100.0f * (float)(FC28_DRY_ADC - rawAdcOut) / (float)(FC28_DRY_ADC - FC28_WET_ADC);
  if (pct < 0.0f) pct = 0.0f;
  if (pct > 100.0f) pct = 100.0f;
  return pct;
}

bool validateFourSensors(float t, float h, float s, float l) {
  if (isnan(t) || isnan(h) || isnan(s) || isnan(l)) return false;
  if (t < -20.0f || t > 85.0f) return false;
  if (h < 0.0f || h > 100.0f) return false;
  if (s < 0.0f || s > 100.0f) return false;
  if (l < 0.0f || l > 200000.0f) return false;
  return true;
}

bool evaluateDeterministicSafety(float tempC, bool prevFanOn, bool mlSuggestedOn) {
  // Independent deterministic override always wins above 32 C or below 28 C
  if (tempC >= SAFETY_FAN_ON_TEMP_C) {
    return true;
  }
  if (tempC <= SAFETY_FAN_OFF_TEMP_C) {
    return false;
  }
  // Inside 28-32 C deadband, allow ML suggestion if available, else hold prior state
  return mlSuggestedOn || prevFanOn;
}

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_ACTIVE_LOW ? HIGH : LOW);
  relayState = false;
  lastRelaySwitchMs = millis();

  Wire.begin(D2, D1);
  sht31Ready = sht31.begin(0x44);
  bh1750Ready = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("[WIFI] Connecting");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println(WiFi.status() == WL_CONNECTED ? "\n[WIFI] Connected" : "\n[WIFI] Offline fallback mode");
}

void loop() {
  unsigned long nowMs = millis();
  if (nowMs - lastSampleMs < SAMPLE_INTERVAL_MS) {
    delay(50);
    return;
  }
  lastSampleMs = nowMs;

  if (!sht31Ready) sht31Ready = sht31.begin(0x44);
  if (!bh1750Ready) bh1750Ready = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);

  float temperature = sht31Ready ? sht31.readTemperature() : NAN;
  float humidity = sht31Ready ? sht31.readHumidity() : NAN;
  int rawSoilAdc = -1;
  float soilMoisture = readFc28SoilPercent(rawSoilAdc);
  float lightLux = bh1750Ready ? lightMeter.readLightLevel() : NAN;

  // Never activate fan on missing or invalid readings
  if (!validateFourSensors(temperature, humidity, soilMoisture, lightLux)) {
    Serial.println("[SENSOR_FAULT] One or more sensors invalid/missing. Holding relay OFF safely.");
    applyRelayOutput(false, "invalid_or_missing_sensors");
    return;
  }

  bool confirmedFanOn = readConfirmedRelayState();
  bool targetFanOn = relayState;
  const char* decisionReason = "local_safety_fallback";

  if (WiFi.status() == WL_CONNECTED) {
    WiFiClientSecure client;
    client.setInsecure();  // Replace with root CA fingerprint / cert verification for production TLS
    HTTPClient http;
    if (http.begin(client, API_URL)) {
      http.addHeader("Content-Type", "application/json");
      http.addHeader("X-Device-Token", DEVICE_TOKEN);

      StaticJsonDocument<256> doc;
      doc["node_id"] = NODE_ID;
      doc["temperature"] = roundf(temperature * 100.0f) / 100.0f;
      doc["humidity"] = roundf(humidity * 100.0f) / 100.0f;
      doc["soil_moisture"] = roundf(soilMoisture * 100.0f) / 100.0f;
      doc["light_intensity"] = roundf(lightLux * 10.0f) / 10.0f;
      doc["actual_fan_status"] = confirmedFanOn ? "ON" : "OFF";

      String body;
      serializeJson(doc, body);
      int httpCode = http.POST(body);

      if (httpCode == 200) {
        StaticJsonDocument<768> resp;
        if (!deserializeJson(resp, http.getString())) {
          const char* mlPred = resp["prediction"] | "OFF";
          bool mlSuggestedOn = strcmp(mlPred, "ON") == 0;
          targetFanOn = evaluateDeterministicSafety(temperature, confirmedFanOn, mlSuggestedOn);
          decisionReason = "ml_prediction_with_safety_guard";
        } else {
          targetFanOn = evaluateDeterministicSafety(temperature, confirmedFanOn, confirmedFanOn);
          decisionReason = "json_parse_fallback_safety";
        }
      } else {
        targetFanOn = evaluateDeterministicSafety(temperature, confirmedFanOn, confirmedFanOn);
        decisionReason = "backend_unavailable_safety_fallback";
      }
      http.end();
    }
  } else {
    targetFanOn = evaluateDeterministicSafety(temperature, confirmedFanOn, confirmedFanOn);
    decisionReason = "wifi_offline_safety_fallback";
  }

  applyRelayOutput(targetFanOn, decisionReason);
  Serial.printf("[TELEMETRY] T=%.2fC RH=%.1f%% Soil=%.1f%% Lux=%.0f ConfirmedRelay=%s\n",
                temperature, humidity, soilMoisture, lightLux,
                readConfirmedRelayState() ? "ON" : "OFF");
}
