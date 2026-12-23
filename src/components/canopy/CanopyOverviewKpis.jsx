import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext';

/**
 * CANOPY OS bottom pastel KPI strip:
 * Surfaces all 4 SMARTPOLY telemetry sensors (Temperature, Humidity, BH1750 Light, Soil Moisture & Fan)
 * using live backend readings only.
 */
export default function CanopyOverviewKpis({
  sensorData,
  connectionState = 'connecting',
  fanStatus = 'OFF',
  onJumpToSection,
}) {
  const { t } = useLanguage();
  const hasReading = connectionState === 'connected' && Boolean(sensorData);
  const fanActive = hasReading && fanStatus === 'ON';

  const cards = [
    {
      key: 'temp',
      tone: 'is-cream',
      label: t('sensors.temperature'),
      value: hasReading && typeof sensorData.temperature === 'number'
        ? `${sensorData.temperature.toFixed(1)}°C`
        : '--',
      sub: t('sensors.sht31AirTemp'),
      icon: (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 3a2 2 0 0 0-2 2v6.2a3.5 3.5 0 1 0 4 0V5a2 2 0 0 0-2-2Z" />
          <circle cx="10" cy="14" r="1.2" fill="currentColor" />
        </svg>
      ),
    },
    {
      key: 'humidity',
      tone: 'is-sage',
      label: t('sensors.humidity'),
      value: hasReading && typeof sensorData.humidity === 'number'
        ? `${Math.round(sensorData.humidity)}%`
        : '--',
      sub: t('sensors.sht31Relative'),
      icon: (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 3.2S5.2 8.7 5.2 12.2a4.8 4.8 0 0 0 9.6 0C14.8 8.7 10 3.2 10 3.2Z" />
        </svg>
      ),
    },
    {
      key: 'light',
      tone: 'is-citrus',
      label: t('sensors.lightBh1750'),
      value: hasReading && typeof sensorData.light_intensity === 'number'
        ? `${Math.round(sensorData.light_intensity)} lux`
        : '--',
      sub: t('sensors.photosyntheticFlux'),
      icon: (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="3.2" />
          <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      key: 'moisture',
      tone: 'is-mist',
      label: t('sensors.soilAndFan'),
      value: hasReading && typeof sensorData.soil_moisture === 'number'
        ? `${Math.round(sensorData.soil_moisture)}%`
        : '--',
      sub: hasReading
        ? t('sensors.fanLabel', { state: fanActive ? t('status.on') : t('status.off') })
        : t('sensors.fc28Probe'),
      icon: (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 16V9m0 0C10 6.2 12.2 4.5 15 4.5c0 2.8-1.7 4.5-5 4.5Zm0 2C10 8.2 7.8 6.5 5 6.5c0 2.8 1.7 4.5 5 4.5Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  return (
    <div className="canopy-kpi-grid" aria-label="Primary Greenhouse Telemetry Cards">
      {cards.map((c) => (
        <button
          key={c.key}
          type="button"
          className={`canopy-kpi-card ${c.tone}`}
          onClick={() => onJumpToSection?.()}
        >
          <div className="canopy-kpi-icon" aria-hidden="true">
            {c.icon}
          </div>
          <div className="canopy-kpi-body">
            <span className="canopy-kpi-label">{c.label}</span>
            <strong className="canopy-kpi-val">{c.value}</strong>
            <span className="canopy-kpi-sub">{c.sub}</span>
          </div>
          <span className="canopy-chevron-btn" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
      ))}
    </div>
  );
}
