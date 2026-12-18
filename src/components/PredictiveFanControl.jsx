import React, { useState } from 'react';

function formatSensorVal(val, decimals = 1) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '--';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

function formatIsoTime(ts) {
  if (!ts) return 'Unavailable';
  try {
    const dt = new Date(ts);
    if (Number.isNaN(dt.getTime())) return 'Unavailable';
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return 'Unavailable';
  }
}

export default function PredictiveFanControl({ telemetry }) {
  const {
    connectionState = 'connecting',
    sensorData = null,
    fanStatus = 'OFF',
    fanControl = null,
    runFanPrediction = null,
  } = telemetry || {};

  const [testingNow, setTestingNow] = useState(false);

  const isDisconnected = connectionState === 'disconnected';
  const hasReading = connectionState === 'connected' && Boolean(sensorData);

  const availability = fanControl?.sensor_availability || {
    temperature: typeof sensorData?.temperature === 'number' ? 'OK' : 'UNAVAILABLE',
    humidity: typeof sensorData?.humidity === 'number' ? 'OK' : 'UNAVAILABLE',
    soil_moisture: typeof sensorData?.soil_moisture === 'number' ? 'OK' : 'UNAVAILABLE',
    light_intensity: typeof sensorData?.light_intensity === 'number' ? 'OK' : 'UNAVAILABLE',
  };

  const allSensorsReady = Object.values(availability).every((v) => v === 'OK');
  const predictedStatus = isDisconnected
    ? 'UNAVAILABLE'
    : fanControl?.prediction || (allSensorsReady ? 'PENDING' : 'UNAVAILABLE');
  const actualStatus = isDisconnected ? 'UNAVAILABLE' : hasReading ? fanStatus : 'UNKNOWN';

  const isPendingConfirm =
    !isDisconnected &&
    predictedStatus === 'ON' &&
    actualStatus !== 'ON';

  const modelStatusText = isDisconnected
    ? 'BACKEND UNAVAILABLE'
    : !allSensorsReady || fanControl?.model_status === 'SENSOR_UNAVAILABLE'
      ? 'SENSOR UNAVAILABLE'
      : fanControl?.model_status || 'READY';

  const modelTypeLabel =
    fanControl?.model_type === 'VALIDATED' ? 'VALIDATED' : 'EXPERIMENTAL';

  const sensorsList = [
    {
      key: 'temperature',
      label: 'Temperature',
      sensor: 'SHT31',
      value: hasReading ? `${formatSensorVal(sensorData.temperature, 2)} °C` : '--',
      status: availability.temperature || 'UNAVAILABLE',
      tone: 'coral',
    },
    {
      key: 'humidity',
      label: 'Humidity',
      sensor: 'SHT31',
      value: hasReading ? `${formatSensorVal(sensorData.humidity, 1)} %` : '--',
      status: availability.humidity || 'UNAVAILABLE',
      tone: 'blue',
    },
    {
      key: 'soil_moisture',
      label: 'Soil Moisture',
      sensor: 'FC-28',
      value: hasReading ? `${formatSensorVal(sensorData.soil_moisture, 1)} %` : '--',
      status: availability.soil_moisture || 'UNAVAILABLE',
      tone: 'green',
    },
    {
      key: 'light_intensity',
      label: 'Light Intensity',
      sensor: 'BH1750',
      value: hasReading ? `${formatSensorVal(sensorData.light_intensity, 0)} lux` : '--',
      status: availability.light_intensity || 'UNAVAILABLE',
      tone: 'amber',
    },
  ];

  const handleLogPrediction = async () => {
    if (!hasReading || !allSensorsReady || !runFanPrediction) return;
    setTestingNow(true);
    try {
      await runFanPrediction({
        temperature: sensorData.temperature,
        humidity: sensorData.humidity,
        soil_moisture: sensorData.soil_moisture,
        light_intensity: sensorData.light_intensity,
      });
    } finally {
      setTestingNow(false);
    }
  };

  return (
    <div className="sp-panel sp-fan-ml-panel" data-testid="predictive-fan-control">
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">PREDICTIVE FAN CONTROL</h3>
        </div>
      </div>

      {/* Four Mandatory Input Sensors + Per-Sensor Availability */}
      <div className="sp-fan-ml-sensors">
        {sensorsList.map((s) => (
          <div key={s.key} className={`sp-fan-ml-sensor is-${s.tone}`}>
            <div className="sp-fan-ml-sensor-top">
              <span className="sp-fan-ml-sensor-name">{s.label}</span>
              <span className={`sp-stress-cat-status ${s.status === 'OK' ? 'is-low' : 'is-unavailable'}`}>
                {s.status}
              </span>
            </div>
            <div className="sp-fan-ml-sensor-val">{s.value}</div>
            <div className="sp-fan-ml-sensor-sub">{s.sensor}</div>
          </div>
        ))}
      </div>

      {/* Predicted vs Actual Relay Status + Timing & Safety */}
      <div className="sp-fan-ml-decision-row">
        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">ML PREDICTED FAN STATUS</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                predictedStatus === 'ON' ? 'is-on' : predictedStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {predictedStatus}
            </span>
            {typeof fanControl?.confidence === 'number' && predictedStatus !== 'UNAVAILABLE' && (
              <span className="sp-fan-ml-conf">
                Confidence {(fanControl.confidence * 100).toFixed(1)}%
              </span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">ACTUAL FAN STATUS</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                actualStatus === 'ON' ? 'is-on' : actualStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {actualStatus}
            </span>
            {isPendingConfirm && (
              <span className="sp-badge-tone is-amber">COMMAND PENDING CONFIRMATION</span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">MODEL &amp; TIMING</span>
          <div className="sp-fan-ml-meta-list">
            <div>
              <span>Model Status:</span> <strong>{modelStatusText}</strong>
            </div>
            <div>
              <span>Last Prediction:</span>{' '}
              <strong>{formatIsoTime(fanControl?.last_prediction_time)}</strong>
            </div>
            <div>
              <span>Sensors Ready:</span>{' '}
              <strong>{allSensorsReady ? '4 / 4 Mandatory OK' : 'Incomplete Sensors'}</strong>
            </div>
          </div>
          {runFanPrediction && (
            <button
              type="button"
              className="sp-fan-ml-btn"
              onClick={handleLogPrediction}
              disabled={testingNow || !hasReading || !allSensorsReady}
            >
              {testingNow ? 'Running Prediction...' : 'Log Prediction Snapshot'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
