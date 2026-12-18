import React from 'react';
import AdminResetControl from './AdminResetControl';

function formatNumber(value, decimals = 2) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--';
  return value.toFixed(decimals);
}

function formatInteger(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--';
  return Math.round(value).toString();
}

function formatDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function SensorTelemetryPanel({
  connectionState,
  sensorData,
  systemStatus,
  plantGrowth,
  fanControl,
  fanStatus,
  isResetting,
  resetRequiresAuth,
  resetError,
  onClearResetError,
  onResetSimulation,
}) {
  const isDisconnected = connectionState === 'disconnected';
  const isConnecting = connectionState === 'connecting';
  const mode = systemStatus?.mode || sensorData?.mode || 'SIMULATION';
  const simStatus = systemStatus?.simulation_status;

  let statusLabel = 'CONNECTING';
  let statusVariant = 'is-connecting';

  if (isDisconnected) {
    statusLabel = 'CONNECTION LOST';
    statusVariant = 'is-lost';
  } else if (!isConnecting) {
    if (mode === 'HARDWARE') {
      statusLabel = 'ESP32 HARDWARE';
      statusVariant = 'is-live';
    } else if (simStatus === 'STALE') {
      statusLabel = 'SIMULATED DATA · PAUSED';
      statusVariant = 'is-stale';
    } else if (simStatus === 'WAITING_FOR_DATA') {
      statusLabel = 'SIMULATED DATA · WAITING';
      statusVariant = 'is-stale';
    } else {
      statusLabel = 'SIMULATED DATA';
      statusVariant = 'is-simulated';
    }
  }

  const hasReading = connectionState === 'connected' && Boolean(sensorData);
  const hasGrowth = connectionState === 'connected' && Boolean(plantGrowth);
  const fanActive = hasReading && fanStatus === 'ON';
  const growthPct = hasGrowth ? Math.min(100, Math.max(0, plantGrowth.growth_percentage)) : 0;

  return (
    <aside className="telemetry-panel" aria-label="SMARTPOLY Live Sensor and Growth Telemetry">
      <div className="telemetry-header">
        <span className="telemetry-title">SMARTPOLY</span>
        <span className={`telemetry-badge ${statusVariant}`}>
          <span className="telemetry-dot" aria-hidden="true" />
          {statusLabel}
        </span>
      </div>

      <dl className="telemetry-grid">
        <div className="telemetry-row">
          <dt className="telemetry-label">TEMPERATURE</dt>
          <dd className="telemetry-value">
            {hasReading ? formatNumber(sensorData.temperature, 2) : '--'}
            <span className="telemetry-unit">°C</span>
          </dd>
        </div>

        <div className="telemetry-row">
          <dt className="telemetry-label">AIR HUMIDITY</dt>
          <dd className="telemetry-value">
            {hasReading ? formatNumber(sensorData.humidity, 2) : '--'}
            <span className="telemetry-unit">%</span>
          </dd>
        </div>

        <div className="telemetry-row">
          <dt className="telemetry-label">LIGHT INTENSITY</dt>
          <dd className="telemetry-value">
            {hasReading ? formatInteger(sensorData.light_intensity) : '--'}
            <span className="telemetry-unit">lux</span>
          </dd>
        </div>

        <div className="telemetry-row">
          <dt className="telemetry-label">SOIL MOISTURE</dt>
          <dd className="telemetry-value">
            {hasReading ? formatNumber(sensorData.soil_moisture, 2) : '--'}
            <span className="telemetry-unit">%</span>
          </dd>
        </div>

        <div className="telemetry-row telemetry-row-fan">
          <dt className="telemetry-label">
            EXHAUST FAN
            <span className="telemetry-sublabel">
              {isDisconnected
                ? 'CONNECTION UNAVAILABLE'
                : !hasReading
                  ? '--'
                  : fanControl?.prediction === 'ON' && !fanActive
                    ? 'PENDING · RELAY NOT CONFIRMED'
                    : fanActive
                      ? 'VENTILATION ACTIVE'
                      : 'VENTILATION INACTIVE'}
            </span>
          </dt>
          <dd className={`telemetry-fan-state ${fanActive ? 'is-on' : 'is-off'}`}>
            {hasReading ? fanStatus : '--'}
          </dd>
        </div>
      </dl>

      <div className="growth-section">
        <div className="growth-header">
          <span className="telemetry-label">TULSI GROWTH</span>
          <span className="growth-sim-tag">ACCELERATED · SIMULATED</span>
        </div>

        <div className="growth-stage-row">
          <span className="growth-stage-name">
            {hasGrowth ? plantGrowth.current_stage : '--'}
          </span>
          <span className="growth-metrics">
            {hasGrowth
              ? `${formatNumber(plantGrowth.simulated_height_cm, 1)} cm · ${formatNumber(growthPct, 0)}%`
              : '--'}
          </span>
        </div>

        <div className="growth-bar-track" aria-hidden="true">
          <div className="growth-bar-fill" style={{ width: `${growthPct}%` }} />
        </div>

        <div className="growth-footer">
          <span className="growth-timer">
            {hasGrowth
              ? plantGrowth.stage_number < 5
                ? `AGE ${formatDuration(plantGrowth.simulation_age_seconds)} · NEXT ${formatDuration(plantGrowth.next_stage_countdown_seconds)}`
                : `AGE ${formatDuration(plantGrowth.simulation_age_seconds)} · MATURE`
              : 'AGE --:--'}
          </span>
          <AdminResetControl
            disabled={isDisconnected}
            isResetting={isResetting}
            resetRequiresAuth={resetRequiresAuth}
            resetError={resetError}
            onClearResetError={onClearResetError}
            onResetSimulation={onResetSimulation}
          />
        </div>
      </div>
    </aside>
  );
}
