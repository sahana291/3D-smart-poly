import React, { useState } from 'react';
import AdminResetControl from '../AdminResetControl';
import { useLanguage } from '../../i18n/LanguageContext';

function formatNumber(value, decimals = 2) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--';
  return value.toFixed(decimals);
}

function formatInteger(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--';
  return Math.round(value).toString();
}

function getRoseStageName(progress01) {
  if (progress01 < 0.2) return 'SEEDLING';
  if (progress01 < 0.45) return 'VEGETATIVE GROWTH';
  if (progress01 < 0.7) return 'BUD FORMATION';
  if (progress01 < 0.9) return 'FLOWERING';
  return 'HARVEST / MATURE';
}

export default function RoseTelemetryPanel({
  connectionState,
  sensorData,
  systemStatus,
  fanControl,
  fanStatus,
  growthProgress01,
  isPreviewMode,
  onTogglePreviewMode,
  onScrubProgress,
  isResetting,
  resetRequiresAuth,
  resetError,
  onClearResetError,
  onResetSimulation,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { t } = useLanguage();

  const isDisconnected = connectionState === 'disconnected';
  const isConnecting = connectionState === 'connecting';
  const mode = systemStatus?.mode || sensorData?.mode || 'SIMULATION';
  const simStatus = systemStatus?.simulation_status;

  let statusLabel = t('twin.statusTag.connecting');
  let statusVariant = 'is-connecting';

  if (isDisconnected) {
    statusLabel = t('twin.statusTag.lost');
    statusVariant = 'is-lost';
  } else if (!isConnecting) {
    if (mode === 'HARDWARE') {
      statusLabel = t('twin.statusTag.hardware');
      statusVariant = 'is-live';
    } else if (simStatus === 'STALE') {
      statusLabel = t('twin.statusTag.paused');
      statusVariant = 'is-stale';
    } else {
      statusLabel = t('twin.statusTag.simulated');
      statusVariant = 'is-simulated';
    }
  }

  const hasReading = connectionState === 'connected' && Boolean(sensorData);
  const fanActive = hasReading && fanStatus === 'ON';
  const pct = Math.round(Math.min(100, Math.max(0, growthProgress01 * 100)));
  const rawStageName = getRoseStageName(growthProgress01);
  const stageName = t(`twin.stages.${rawStageName}`) || rawStageName;

  return (
    <aside className="canopy-overlay-wrap" aria-label="SMARTPOLY Rose Digital Twin Telemetry">
      <div className="canopy-glass-pill">
        <div className="canopy-pill-copy">
          <span className="canopy-pill-title">{t('twin.roseGreenhouse')}</span>
          <span className={`canopy-pill-status ${statusVariant}`}>
            <span className="telemetry-dot" aria-hidden="true" />
            {statusLabel} · {stageName} ({pct}%)
          </span>
        </div>

        <button
          type="button"
          className={`canopy-pill-chevron ${drawerOpen ? 'is-open' : ''}`}
          onClick={() => setDrawerOpen((v) => !v)}
          aria-expanded={drawerOpen}
          aria-label="Toggle Rose live telemetry and growth controls"
          title="Inspect Rose telemetry & growth stage slider"
        >
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9">
            <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {drawerOpen && (
        <div className="telemetry-panel canopy-glass-drawer">
          <dl className="telemetry-grid">
            <div className="telemetry-row">
              <dt className="telemetry-label">{t('sensors.temperature')}</dt>
              <dd className="telemetry-value">
                {hasReading ? formatNumber(sensorData.temperature, 2) : '--'}
                <span className="telemetry-unit">°C</span>
              </dd>
            </div>

            <div className="telemetry-row">
              <dt className="telemetry-label">{t('sensors.airHumidity')}</dt>
              <dd className="telemetry-value">
                {hasReading ? formatNumber(sensorData.humidity, 2) : '--'}
                <span className="telemetry-unit">%</span>
              </dd>
            </div>

            <div className="telemetry-row">
              <dt className="telemetry-label">{t('sensors.lightIntensity')}</dt>
              <dd className="telemetry-value">
                {hasReading ? formatInteger(sensorData.light_intensity) : '--'}
                <span className="telemetry-unit">lux</span>
              </dd>
            </div>

            <div className="telemetry-row">
              <dt className="telemetry-label">{t('sensors.soilMoisture')}</dt>
              <dd className="telemetry-value">
                {hasReading ? formatNumber(sensorData.soil_moisture, 2) : '--'}
                <span className="telemetry-unit">%</span>
              </dd>
            </div>

            <div className="telemetry-row telemetry-row-fan">
              <dt className="telemetry-label">
                {t('sensors.exhaustFan')}
                <span className="telemetry-sublabel">
                  {isDisconnected
                    ? t('twin.connUnavailable')
                    : !hasReading
                      ? '--'
                      : fanControl?.prediction === 'ON' && !fanActive
                        ? t('twin.pendingRelay')
                        : fanActive
                          ? t('twin.ventActive')
                          : t('twin.ventInactive')}
                </span>
              </dt>
              <dd className={`telemetry-fan-state ${fanActive ? 'is-on' : 'is-off'}`}>
                {hasReading ? (fanStatus === 'ON' ? t('status.on') : t('status.off')) : '--'}
              </dd>
            </div>
          </dl>

          <div className="growth-section">
            <div className="growth-header">
              <span className="telemetry-label">{t('twin.roseGrowthLabel')}</span>
              <span className="growth-sim-tag">
                {isPreviewMode ? t('twin.roseStagePreview') : t('twin.roseLiveSimulated')}
              </span>
            </div>

            <div className="growth-stage-row">
              <span className="growth-stage-name">{stageName}</span>
              <span className="growth-metrics">{pct}%</span>
            </div>

            <div className="growth-bar-track" aria-hidden="true">
              <div className="growth-bar-fill" style={{ width: `${pct}%` }} />
            </div>

            <input
              type="range"
              min="0"
              max="100"
              value={pct}
              onChange={(e) => {
                if (!isPreviewMode) onTogglePreviewMode(true);
                onScrubProgress(Number(e.target.value) / 100);
              }}
              className="rp-hud-slider"
              aria-label="Preview 3D Rose Growth Stage"
              title="Drag to inspect real-life Rose stages in 3D (Seedling → Vegetative → Bud → Flowering → Harvest)"
            />

            <div className="growth-footer">
              <button
                type="button"
                className="growth-reset-btn"
                onClick={() => onTogglePreviewMode(!isPreviewMode)}
              >
                {isPreviewMode ? t('twin.syncLive') : t('twin.previewStages')}
              </button>
              <AdminResetControl
                disabled={isDisconnected}
                isResetting={isResetting}
                resetRequiresAuth={resetRequiresAuth}
                resetError={resetError}
                onClearResetError={onClearResetError}
                onBeforeReset={() => onTogglePreviewMode(false)}
                onResetSimulation={onResetSimulation}
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
