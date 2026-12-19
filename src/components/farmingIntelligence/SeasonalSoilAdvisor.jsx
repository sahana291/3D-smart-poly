import React, { useEffect, useMemo, useState } from 'react';
import {
  CROP_CATEGORIES,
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
import CropThumbnail from './CropThumbnail';

const REGION_COORDS = {
  'tn-plains': { lat: 11.0168, lon: 76.9558, label: 'Coimbatore, Tamil Nadu' },
  'semi-arid': { lat: 17.385, lon: 78.4867, label: 'Deccan Plains' },
  coastal: { lat: 13.0827, lon: 80.2707, label: 'Chennai Coast' },
  'hill-cool': { lat: 11.4102, lon: 76.695, label: 'Nilgiris Hill Zone' },
  polyhouse: { lat: 11.0168, lon: 76.9558, label: 'Polyhouse Site' },
};

const TIER_LABELS = {
  RECOMMENDED: { label: 'GOOD MATCH', cls: 'is-olive' },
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
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const {
    connectionState = 'connecting',
    sensorData = null,
    systemStatus = null,
    weatherData = null,
    weatherLoading = false,
    fetchRegionWeather,
  } = telemetry || {};

  const activeCoords = REGION_COORDS[regionId] || REGION_COORDS['tn-plains'];

  useEffect(() => {
    if (!fetchRegionWeather) return;
    fetchRegionWeather(activeCoords.lat, activeCoords.lon, activeCoords.label);
  }, [activeCoords.lat, activeCoords.lon, activeCoords.label, fetchRegionWeather]);

  const handleRetryWeather = () => {
    if (!fetchRegionWeather) return;
    fetchRegionWeather(activeCoords.lat, activeCoords.lon, activeCoords.label, { force: true });
  };

  const hasTelemetry = connectionState === 'connected' && Boolean(sensorData);
  const isHardwareMode = (systemStatus?.mode || sensorData?.mode) === 'HARDWARE';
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
    return {
      temperature: typeof sensorData.temperature === 'number' ? sensorData.temperature : null,
      humidity: typeof sensorData.humidity === 'number' ? sensorData.humidity : null,
      lightIntensity: liveLux,
      sourceLabel: isHardwareMode ? 'Actual Hardware Readings (ESP8266)' : 'Simulated Demo Readings',
    };
  }, [hasTelemetry, sensorData, isHardwareMode, liveLux]);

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

  const visibleMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seasonalMatches.filter(({ crop }) => {
      const catOk = selectedCategory === 'All' || crop.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        crop.name.toLowerCase().includes(q) ||
        crop.category.toLowerCase().includes(q) ||
        crop.botanicalName.toLowerCase().includes(q) ||
        (Array.isArray(crop.aliases) && crop.aliases.some((a) => a.toLowerCase().includes(q)))
      );
    });
  }, [seasonalMatches, selectedCategory, searchQuery]);

  const rainMm = weatherData?.current?.rain_mm;
  const rainProb = weatherData?.current?.rain_probability_pct;
  const providerLabel = weatherData?.provider || 'Live weather';
  let rainNote = `Source: ${providerLabel}`;
  if (typeof rainMm === 'number' && rainMm > 0) {
    rainNote = `Rainfall: ${rainMm} mm · ${providerLabel}`;
  } else if (typeof rainProb === 'number') {
    rainNote = `Rain chance: ${rainProb}% · ${providerLabel}`;
  }

  return (
    <div className="afi-stack" data-testid="afi-seasonal-soil">
      <div className="afi-two-col">
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">CLIMATE &amp; GROWING CONDITIONS</span>
              <h2 className="afi-h2">Seasonal Crop Selector</h2>
            </div>
            <span className="afi-badge is-olive">Auto Season &amp; Light</span>
          </div>

          <div className="afi-form-grid">
            <label className="afi-field">
              <span>Region / Growing Area</span>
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
                <span>Sunlight Condition</span>
                <span className={`afi-mini-chip ${liveLux !== null ? 'is-olive' : 'is-muted'}`}>
                  {liveLux !== null
                    ? `${Math.round(liveLux)} lux (${isHardwareMode ? 'Hardware' : 'Simulated'})`
                    : 'Sensor Offline'}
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

        {/* Live / Simulated Greenhouse Telemetry & Real Outdoor Weather Card */}
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">GREENHOUSE SENSORS &amp; LOCAL WEATHER</span>
              <h2 className="afi-h2">Sensor &amp; Weather Feed</h2>
            </div>

            <div className="afi-head-controls">
              <span className={`afi-badge ${weatherLoading ? 'is-amber' : weatherAvailable ? 'is-olive' : 'is-muted'}`}>
                {weatherLoading ? 'Loading Weather...' : weatherAvailable ? 'Outdoor Weather Live' : 'Weather Unavailable'}
              </span>
              <button
                type="button"
                className="afi-btn-outline"
                onClick={handleRetryWeather}
                disabled={weatherLoading}
              >
                {weatherLoading ? 'Checking...' : 'Retry'}
              </button>
            </div>
          </div>

          <div className="afi-visual-tiles-2x2">
            <div className="afi-vtile is-cream">
              <span>GREENHOUSE LIGHT</span>
              <strong>{liveLux !== null ? `${Math.round(liveLux)} lux` : '--'}</strong>
              <small>
                {hasTelemetry
                  ? isHardwareMode
                    ? 'Actual BH1750 Hardware'
                    : 'Simulated Demo Reading'
                  : 'Sensor offline'}
              </small>
            </div>
            <div className="afi-vtile is-sage">
              <span>GREENHOUSE AIR TEMP</span>
              <strong>{sensorContext?.temperature != null ? `${sensorContext.temperature.toFixed(1)} °C` : '--'}</strong>
              <small>
                {hasTelemetry ? sensorContext.sourceLabel : 'Sensor offline'}
              </small>
            </div>
            <div className="afi-vtile is-citrus">
              <span>OUTDOOR WEATHER</span>
              <strong>
                {weatherLoading
                  ? 'Loading...'
                  : weatherAvailable && typeof weatherData.current.temperature_c === 'number'
                    ? `${weatherData.current.temperature_c.toFixed(1)} °C`
                    : 'Unavailable'}
              </strong>
              <small>
                {weatherLoading
                  ? `Checking ${activeCoords.label}...`
                  : weatherAvailable
                    ? `${weatherData.current.location} · ${weatherData.current.condition}`
                    : 'Outdoor weather is unavailable right now.'}
              </small>
            </div>
            <div className="afi-vtile">
              <span>OUTDOOR HUMIDITY &amp; RAIN</span>
              <strong>
                {weatherLoading
                  ? 'Loading...'
                  : weatherAvailable && typeof weatherData.current.humidity_pct === 'number'
                    ? `${Math.round(weatherData.current.humidity_pct)}%`
                    : 'Unavailable'}
              </strong>
              <small>
                {weatherAvailable
                  ? rainNote
                  : 'Click Retry to check outdoor weather again.'}
              </small>
            </div>
          </div>
        </section>
      </div>

      {/* Category Filter + Search + Expanded Plant Catalogue Cards */}
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <h2 className="afi-h2">Recommended Crops ({visibleMatches.length})</h2>
            <span className="afi-meta-text">
              Browse 35 crops across Vegetables, Fruits, Herbs, Flowers, Cereals &amp; Commercial Crops
            </span>
          </div>

          <div className="afi-search-wrap">
            <input
              type="search"
              className="afi-search-input"
              placeholder="Search crops (e.g. Tomato, Mango, Tulsi, Ragi...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Filter recommended crops"
            />
          </div>
        </div>

        <div className="afi-cat-bar" role="tablist" aria-label="Crop Categories">
          {CROP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              className={`afi-cat-pill ${selectedCategory === cat ? 'is-active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {visibleMatches.length > 0 ? (
          <div className="afi-rec-grid">
            {visibleMatches.map(({ crop, tier, summaryLine }) => {
              const tierMeta = TIER_LABELS[tier] || TIER_LABELS.LOW_FIT;
              return (
                <article key={crop.id} className="afi-rec-card">
                  <div className="afi-rec-media">
                    <CropThumbnail crop={crop} className="afi-crop-img" variant="card" />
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
                      <span>Planting: <strong>{crop.plantingPeriod.split('(')[0].trim()}</strong></span>
                      <span>Harvest: <strong>{crop.growingDuration.split(',')[0].trim()}</strong></span>
                    </div>

                    <div className="afi-card-actions">
                      <button
                        type="button"
                        className="afi-btn-outline"
                        onClick={() => onInspectCrop(crop.id)}
                      >
                        Read Growing Guide →
                      </button>
                      <button
                        type="button"
                        className="afi-btn-terracotta-ghost"
                        onClick={() => onEstimateProfit(crop.id)}
                      >
                        Profit &amp; Price →
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="afi-empty-note">
            No crops match &ldquo;{searchQuery}&rdquo; in <strong>{selectedCategory}</strong>. Try switching to <strong>All</strong> or clearing your search.
          </div>
        )}
      </section>
    </div>
  );
}
