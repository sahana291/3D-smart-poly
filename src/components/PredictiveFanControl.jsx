import React from 'react';

function formatSensorVal(val, decimals = 1) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '--';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

function formatIsoTime(ts) {
  if (!ts) return 'Not yet updated';
  try {
    const dt = new Date(ts);
    if (Number.isNaN(dt.getTime())) return 'Not yet updated';
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return 'Not yet updated';
  }
}

export default function PredictiveFanControl({ telemetry }) {
  const {
    connectionState = 'connecting',
    sensorData = null,
    systemStatus = null,
    fanStatus = 'OFF',
    fanControl = null,
  } = telemetry || {};

  const isDisconnected = connectionState === 'disconnected';
  const hasReading = connectionState === 'connected' && Boolean(sensorData);
  const isHardwareMode = (systemStatus?.mode || sensorData?.mode) === 'HARDWARE';

  const availability = fanControl?.sensor_availability || {
    temperature: typeof sensorData?.temperature === 'number' ? 'OK' : 'UNAVAILABLE',
    humidity: typeof sensorData?.humidity === 'number' ? 'OK' : 'UNAVAILABLE',
    soil_moisture: typeof sensorData?.soil_moisture === 'number' ? 'OK' : 'UNAVAILABLE',
    light_intensity: typeof sensorData?.light_intensity === 'number' ? 'OK' : 'UNAVAILABLE',
  };

  const connectedCount = Object.values(availability).filter((v) => v === 'OK').length;
  const allSensorsReady = connectedCount === 4;
  const predictedStatus = isDisconnected
    ? 'UNAVAILABLE'
    : fanControl?.prediction || 'UNAVAILABLE';
  const modelProducesPrediction =
    !isDisconnected &&
    allSensorsReady &&
    fanControl?.status === 'success' &&
    (predictedStatus === 'ON' || predictedStatus === 'OFF');

  const actualStatus = isDisconnected ? 'UNAVAILABLE' : hasReading ? fanStatus : 'UNKNOWN';

  const isPendingConfirm =
    !isDisconnected &&
    predictedStatus === 'ON' &&
    actualStatus !== 'ON';

  let systemStatusText = 'Waiting for sensors';
  if (isDisconnected) {
    systemStatusText = 'Offline';
  } else if (!allSensorsReady) {
    systemStatusText = 'Unavailable (Incomplete sensors)';
  } else if (modelProducesPrediction) {
    systemStatusText = isHardwareMode
      ? 'Active (Hardware sensors)'
      : 'Active (Simulated demo)';
  } else {
    systemStatusText = 'Model prediction unavailable';
  }

  const lastUpdatedText = formatIsoTime(fanControl?.last_prediction_time || sensorData?.timestamp);
  const sensorsConnectedText = isDisconnected
    ? '0 of 4 connected'
    : `${connectedCount} of 4 connected`;

  const sensorsList = [
    {
      key: 'temperature',
      label: 'Temperature',
      sensor: 'SHT31 Air Sensor',
      value: hasReading ? `${formatSensorVal(sensorData.temperature, 2)} °C` : '--',
      status: availability.temperature || 'UNAVAILABLE',
      tone: 'coral',
    },
    {
      key: 'humidity',
      label: 'Air Humidity',
      sensor: 'SHT31 Humidity Sensor',
      value: hasReading ? `${formatSensorVal(sensorData.humidity, 1)} %` : '--',
      status: availability.humidity || 'UNAVAILABLE',
      tone: 'blue',
    },
    {
      key: 'soil_moisture',
      label: 'Soil Moisture',
      sensor: 'FC-28 Soil Probe',
      value: hasReading ? `${formatSensorVal(sensorData.soil_moisture, 1)} %` : '--',
      status: availability.soil_moisture || 'UNAVAILABLE',
      tone: 'green',
    },
    {
      key: 'light_intensity',
      label: 'Sunlight / Light',
      sensor: 'BH1750 Light Sensor',
      value: hasReading ? `${formatSensorVal(sensorData.light_intensity, 0)} lux` : '--',
      status: availability.light_intensity || 'UNAVAILABLE',
      tone: 'amber',
    },
  ];

  return (
    <div className="sp-panel sp-fan-ml-panel" data-testid="predictive-fan-control">
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">Exhaust Fan Advisor</h3>
          <span className="sp-panel-meta">
            {hasReading
              ? isHardwareMode
                ? 'Actual ESP8266 hardware readings'
                : 'Simulated demo sensor readings'
              : 'Waiting for greenhouse sensor readings'}
          </span>
        </div>
      </div>

      {/* Four Sensor Inputs */}
      <div className="sp-fan-ml-sensors">
        {sensorsList.map((s) => (
          <div key={s.key} className={`sp-fan-ml-sensor is-${s.tone}`}>
            <div className="sp-fan-ml-sensor-top">
              <span className="sp-fan-ml-sensor-name">{s.label}</span>
              <span className={`sp-stress-cat-status ${s.status === 'OK' ? 'is-low' : 'is-unavailable'}`}>
                {s.status === 'OK' ? 'Connected' : 'Unavailable'}
              </span>
            </div>
            <div className="sp-fan-ml-sensor-val">{s.value}</div>
            <div className="sp-fan-ml-sensor-sub">{s.sensor}</div>
          </div>
        ))}
      </div>

      {/* Predicted vs Actual Fan Status + Simple System Status */}
      <div className="sp-fan-ml-decision-row">
        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">SUGGESTED FAN ACTION</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                predictedStatus === 'ON' ? 'is-on' : predictedStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {predictedStatus}
            </span>
            {modelProducesPrediction && typeof fanControl?.confidence === 'number' && (
              <span className="sp-fan-ml-conf">
                Confidence {(fanControl.confidence * 100).toFixed(1)}%
              </span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">CURRENT FAN STATE</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                actualStatus === 'ON' ? 'is-on' : actualStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {actualStatus}
            </span>
            {isPendingConfirm && (
              <span className="sp-badge-tone is-amber">Waiting for fan switch</span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">SYSTEM &amp; TIMING</span>
          <div className="sp-fan-ml-meta-list">
            <div>
              <span>System Status:</span> <strong>{systemStatusText}</strong>
            </div>
            <div>
              <span>Last Updated:</span>{' '}
              <strong>{lastUpdatedText}</strong>
            </div>
            <div>
              <span>Sensors Connected:</span>{' '}
              <strong>{sensorsConnectedText}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
