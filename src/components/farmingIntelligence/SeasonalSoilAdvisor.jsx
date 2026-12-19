import React, { useEffect, useMemo, useState } from 'react';
import {
  LIGHT_EXPOSURE_OPTIONS,
  REGIONS,
  SEASONS,
  WATER_AVAILABILITY_OPTIONS,
} from '../../data/farmingIntelligenceData';
import {
  detectCurrentSeasonFromMonth,
  detectLightExposureFromSensor,
  formatAutoSeasonLabel,
  generateSeasonalRecommendations,
} from '../../utils/farmingDecisionEngine';

const REGION_COORDS = {
  'tn-plains': { lat: 11.0168, lon: 76.9558, label: 'Coimbatore, Tamil Nadu' },
  'semi-arid': { lat: 17.385, lon: 78.4867, label: 'Deccan Plains' },
  coastal: { lat: 13.0827, lon: 80.2707, label: 'Chennai Coast' },
  'hill-cool': { lat: 11.4102, lon: 76.695, label: 'Nilgiris Hill Zone' },
  polyhouse: { lat: 11.0168, lon: 76.9558, label: 'Polyhouse Site' },
};

const TIER_LABELS = {
  RECOMMENDED: { label: 'BEST MATCH', cls: 'is-olive' },
  CONDITIONAL: { label: 'MODERATE FIT', cls: 'is-amber' },
  LOW_FIT: { label: 'OFF-SEASON', cls: 'is-terracotta' },
};

export default function SeasonalSoilAdvisor({
  telemetry,
  onInspectCrop,
  onEstimateProfit,
}) {
  const autoSeason = useMemo(() => detectCurrentSeasonFromMonth(), []);
  const autoSeasonDisplay = useMemo(() => formatAutoSeasonLabel(), []);

  const [regionId, setRegionId] = useState('tn-plains');
  const [seasonId, setSeasonId] = useState(autoSeason);
  const [seasonAutoMode, setSeasonAutoMode] = useState(true);
  const [waterAvailability, setWaterAvailability] = useState('moderate');
  const [manualLight, setManualLight] = useState('full-sun');
  const [lightAutoMode, setLightAutoMode] = useState(true);

  const {
    connectionState = 'connecting',
    sensorData = null,
    systemStatus = null,
    weatherData = null,
    fetchRegionWeather,
  } = telemetry || {};

  useEffect(() => {
    if (!fetchRegionWeather) return;
    const coords = REGION_COORDS[regionId] || REGION_COORDS['tn-plains'];
    fetchRegionWeather(coords.lat, coords.lon, coords.label);
  }, [regionId, fetchRegionWeather]);

  const hasTelemetry = connectionState === 'connected' && Boolean(sensorData);
  const liveLux =
    hasTelemetry && typeof sensorData?.light_intensity === 'number' && !Number.isNaN(sensorData.light_intensity)
      ? sensorData.light_intensity
      : null;

  const autoLightOption = detectLightExposureFromSensor(liveLux);
  const effectiveLight = lightAutoMode && autoLightOption ? autoLightOption : manualLight;

  useEffect(() => {
    if (seasonAutoMode) {
      setSeasonId(detectCurrentSeasonFromMonth());
    }
  }, [seasonAutoMode]);

  const sensorContext = useMemo(() => {
    if (!hasTelemetry) return null;
    const isHardware = (systemStatus?.mode || sensorData?.mode) === 'HARDWARE';
    return {
      temperature: typeof sensorData.temperature === 'number' ? sensorData.temperature : null,
      humidity: typeof sensorData.humidity === 'number' ? sensorData.humidity : null,
      lightIntensity: liveLux,
      sourceLabel: isHardware ? 'Hardware' : 'Simulated Feed',
    };
  }, [hasTelemetry, sensorData, systemStatus, liveLux]);

  const weatherAvailable = Boolean(
    weatherData && weatherData.configured && weatherData.status === 'OK' && weatherData.current
  );

  const seasonalMatches = useMemo(
    () =>
      generateSeasonalRecommendations({
        regionId,
        seasonId,
        waterAvailability,
        lightExposure: effectiveLight,
        weatherData,
        sensorContext,
      }),
    [regionId, seasonId, waterAvailability, effectiveLight, weatherData, sensorContext]
  );

  return (
    <div className="afi-stack" data-testid="afi-seasonal-soil">
      <div className="afi-two-col">
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">CLIMATE &amp; AUTO-DETECTED INPUTS</span>
              <h2 className="afi-h2">Seasonal Crop Selector</h2>
            </div>
            <span className="afi-badge is-olive">AUTO SEASON · SENSOR LIGHT</span>
          </div>

          <div className="afi-form-grid">
            <label className="afi-field">
              <span>Region / Polyhouse</span>
              <select value={regionId} onChange={(e) => setRegionId(e.target.value)}>
                {REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="afi-field">
              <div className="afi-field-head-inline">
                <span>Current Season</span>
                <span className="afi-mini-chip is-olive">
                  {seasonAutoMode ? `Auto (${autoSeasonDisplay})` : 'Manual'}
                </span>
              </div>
              <select
                value={seasonId}
                onChange={(e) => {
                  setSeasonAutoMode(false);
                  setSeasonId(e.target.value);
                }}
                aria-label="Current Season"
              >
                {SEASONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.months})
                  </option>
                ))}
              </select>
            </div>

            <label className="afi-field">
              <span>Water Supply</span>
              <select value={waterAvailability} onChange={(e) => setWaterAvailability(e.target.value)}>
                {WATER_AVAILABILITY_OPTIONS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="afi-field">
              <div className="afi-field-head-inline">
                <span>Light Condition</span>
                <span className={`afi-mini-chip ${liveLux !== null ? 'is-olive' : 'is-muted'}`}>
                  {liveLux !== null ? `BH1750: ${Math.round(liveLux)} lux` : 'Sensor Offline'}
                </span>
              </div>
              <select
                value={effectiveLight}
                onChange={(e) => {
                  setLightAutoMode(false);
                  setManualLight(e.target.value);
                }}
                aria-label="Light Condition"
              >
                {LIGHT_EXPOSURE_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(!seasonAutoMode || !lightAutoMode) && (
            <div className="afi-auto-reset-bar">
              <button
                type="button"
                className="afi-btn-outline"
                onClick={() => {
                  setSeasonAutoMode(true);
                  setSeasonId(detectCurrentSeasonFromMonth());
                  setLightAutoMode(true);
                }}
              >
                Restore Auto Month &amp; Sensor Light
              </button>
            </div>
          )}
        </section>

        {/* Live Telemetry & Free Open-Meteo Weather Card */}
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">LIVE TELEMETRY &amp; OUTDOOR WEATHER</span>
              <h2 className="afi-h2">Sensor &amp; Weather Feed</h2>
            </div>
            <span className={`afi-badge ${weatherAvailable ? 'is-olive' : 'is-muted'}`}>
              {weatherAvailable ? 'OPEN-METEO LIVE' : 'WEATHER UNREACHABLE'}
            </span>
          </div>

          <div className="afi-visual-tiles-2x2">
            <div className="afi-vtile is-cream">
              <span>BH1750 LIGHT</span>
              <strong>{liveLux !== null ? `${Math.round(liveLux)} lux` : '--'}</strong>
              <small>{effectiveLight === 'full-sun' ? 'Full Sun Band' : 'Partial Shade Band'}</small>
            </div>
            <div className="afi-vtile is-sage">
              <span>AIR TEMP (SHT31)</span>
              <strong>{sensorContext?.temperature != null ? `${sensorContext.temperature.toFixed(1)} °C` : '--'}</strong>
              <small>{hasTelemetry ? sensorContext.sourceLabel : 'Sensor offline'}</small>
            </div>
            <div className="afi-vtile is-citrus">
              <span>OUTDOOR WEATHER</span>
              <strong>
                {weatherAvailable && typeof weatherData.current.temperature_c === 'number'
                  ? `${weatherData.current.temperature_c.toFixed(1)} °C`
                  : 'UNAVAILABLE'}
              </strong>
              <small>
                {weatherAvailable
                  ? `${weatherData.current.location} · ${weatherData.current.condition}`
                  : 'Needs internet for Open-Meteo'}
              </small>
            </div>
            <div className="afi-vtile">
              <span>OUTDOOR RH / RAIN</span>
              <strong>
                {weatherAvailable && typeof weatherData.current.humidity_pct === 'number'
                  ? `${Math.round(weatherData.current.humidity_pct)}%`
                  : '--'}
              </strong>
              <small>
                {weatherAvailable && typeof weatherData.current.rain_probability_pct === 'number'
                  ? `Rain prob: ${weatherData.current.rain_probability_pct}%`
                  : 'Free Open-Meteo (No API key)'}
              </small>
            </div>
          </div>
        </section>
      </div>

      {/* Visual Crop Recommendation Cards */}
      <section className="afi-card">
        <div className="afi-card-head">
          <h2 className="afi-h2">Recommended Crops</h2>
          <span className="afi-meta-text">{seasonalMatches.filter((m) => m.tier === 'RECOMMENDED').length} strong matches</span>
        </div>

        <div className="afi-rec-grid">
          {seasonalMatches.map(({ crop, tier, summaryLine }) => {
            const tierMeta = TIER_LABELS[tier] || TIER_LABELS.LOW_FIT;
            return (
              <article key={crop.id} className="afi-rec-card">
                <div className="afi-rec-media">
                  <img src={crop.image} alt={crop.name} className="afi-crop-img" loading="lazy" />
                  <span className={`afi-badge afi-rec-badge ${tierMeta.cls}`}>{tierMeta.label}</span>
                </div>

                <div className="afi-rec-body">
                  <div className="afi-rec-title-row">
                    <div>
                      <h3 className="afi-h3">{crop.name}</h3>
                      <span className="afi-botanical">{crop.category}</span>
                    </div>
                    <span className="afi-pill-subtle">{crop.waterDemandLevel}</span>
                  </div>

                  <p className="afi-concise-line">{summaryLine}</p>

                  <div className="afi-mini-metrics">
                    <span>Sowing: <strong>{crop.plantingPeriod.split('(')[0].trim()}</strong></span>
                    <span>Cycle: <strong>{crop.growingDuration.split(';')[0].trim()}</strong></span>
                  </div>

                  <div className="afi-card-actions">
                    <button
                      type="button"
                      className="afi-btn-outline"
                      onClick={() => onInspectCrop(crop.id)}
                    >
                      Guide →
                    </button>
                    <button
                      type="button"
                      className="afi-btn-terracotta-ghost"
                      onClick={() => onEstimateProfit(crop.id)}
                    >
                      Profit →
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
