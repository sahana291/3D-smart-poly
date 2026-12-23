import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';

function formatSensorVal(val, decimals = 1) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '--';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

function formatIsoTime(ts, fallbackText) {
  if (!ts) return fallbackText;
  try {
    const dt = new Date(ts);
    if (Number.isNaN(dt.getTime())) return fallbackText;
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return fallbackText;
  }
}

export default function PredictiveFanControl({ telemetry }) {
  const { t } = useLanguage();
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

  let systemStatusText = t('stress.sysWaiting');
  if (isDisconnected) {
    systemStatusText = t('status.offline');
  } else if (!allSensorsReady) {
    systemStatusText = t('stress.sysIncomplete');
  } else if (modelProducesPrediction) {
    systemStatusText = isHardwareMode
      ? t('stress.sysActiveHw')
      : t('stress.sysActiveSim');
  } else {
    systemStatusText = t('stress.sysModelUnavail');
  }

  const lastUpdatedText = formatIsoTime(fanControl?.last_prediction_time || sensorData?.timestamp, t('stress.notUpdated'));
  const sensorsConnectedText = isDisconnected
    ? t('stress.connCount', { count: 0 })
    : t('stress.connCount', { count: connectedCount });

  const formatStateBadge = (raw) => {
    if (raw === 'ON') return t('status.on');
    if (raw === 'OFF') return t('status.off');
    if (raw === 'UNKNOWN') return t('status.unknown');
    return t('stress.levels.UNAVAILABLE');
  };

  const sensorsList = [
    {
      key: 'temperature',
      label: t('sensors.temperature'),
      sensor: t('sensors.sht31AirSensor'),
      value: hasReading ? `${formatSensorVal(sensorData.temperature, 2)} °C` : '--',
      status: availability.temperature || 'UNAVAILABLE',
      tone: 'coral',
    },
    {
      key: 'humidity',
      label: t('sensors.airHumidity'),
      sensor: t('sensors.sht31HumiditySensor'),
      value: hasReading ? `${formatSensorVal(sensorData.humidity, 1)} %` : '--',
      status: availability.humidity || 'UNAVAILABLE',
      tone: 'blue',
    },
    {
      key: 'soil_moisture',
      label: t('sensors.soilMoisture'),
      sensor: t('sensors.fc28SoilProbe'),
      value: hasReading ? `${formatSensorVal(sensorData.soil_moisture, 1)} %` : '--',
      status: availability.soil_moisture || 'UNAVAILABLE',
      tone: 'green',
    },
    {
      key: 'light_intensity',
      label: t('sensors.lightIntensity'),
      sensor: t('sensors.bh1750LightSensor'),
      value: hasReading ? `${formatSensorVal(sensorData.light_intensity, 0)} lux` : '--',
      status: availability.light_intensity || 'UNAVAILABLE',
      tone: 'amber',
    },
  ];

  return (
    <div className="sp-panel sp-fan-ml-panel" data-testid="predictive-fan-control">
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">{t('stress.fanAdvisorTitle')}</h3>
          <span className="sp-panel-meta">
            {hasReading
              ? isHardwareMode
                ? t('stress.fanAdvisorHw')
                : t('stress.fanAdvisorSim')
              : t('stress.fanAdvisorWait')}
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
                {s.status === 'OK' ? t('stress.connected') : t('status.unavailable')}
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
          <span className="sp-stress-kicker">{t('stress.suggestedAction')}</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                predictedStatus === 'ON' ? 'is-on' : predictedStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {formatStateBadge(predictedStatus)}
            </span>
            {modelProducesPrediction && typeof fanControl?.confidence === 'number' && (
              <span className="sp-fan-ml-conf">
                {t('stress.confidence', { pct: (fanControl.confidence * 100).toFixed(1) })}
              </span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">{t('stress.currentFanState')}</span>
          <div className="sp-fan-ml-state-row">
            <span
              className={`sp-fan-badge ${
                actualStatus === 'ON' ? 'is-on' : actualStatus === 'OFF' ? 'is-off' : 'is-unavail'
              }`}
            >
              {formatStateBadge(actualStatus)}
            </span>
            {isPendingConfirm && (
              <span className="sp-badge-tone is-amber">{t('stress.waitingFanSwitch')}</span>
            )}
          </div>
        </div>

        <div className="sp-fan-ml-box">
          <span className="sp-stress-kicker">{t('stress.systemAndTiming')}</span>
          <div className="sp-fan-ml-meta-list">
            <div>
              <span>{t('stress.sysStatusLabel')}</span> <strong>{systemStatusText}</strong>
            </div>
            <div>
              <span>{t('stress.lastUpdatedLabel')}</span>{' '}
              <strong>{lastUpdatedText}</strong>
            </div>
            <div>
              <span>{t('stress.sensorsConnLabel')}</span>{' '}
              <strong>{sensorsConnectedText}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
