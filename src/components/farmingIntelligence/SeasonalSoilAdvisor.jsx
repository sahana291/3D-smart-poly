import React, { useEffect, useMemo, useState } from 'react';
import {
  CROP_CATALOG,
  CROP_CATEGORIES,
  LIGHT_EXPOSURE_OPTIONS,
  REGIONS,
  SEASONS,
  WATER_AVAILABILITY_OPTIONS,
} from '../../data/farmingIntelligenceData';
import {
  translateLocationLabel,
  translateWeatherCondition,
} from '../../data/farmingIntelligenceTranslationsTa';
import {
  detectCurrentSeasonFromMonth,
  detectLightExposureFromSensor,
  formatAutoSeasonLabel,
  generateSeasonalRecommendations,
} from '../../utils/farmingDecisionEngine';
import CropThumbnail from './CropThumbnail';
import { useLanguage } from '../../i18n/LanguageContext';

const REGION_COORDS = {
  'tn-plains': { lat: 11.0168, lon: 76.9558, label: 'Coimbatore, Tamil Nadu' },
  'semi-arid': { lat: 17.385, lon: 78.4867, label: 'Deccan Plains' },
  coastal: { lat: 13.0827, lon: 80.2707, label: 'Chennai Coast' },
  'hill-cool': { lat: 11.4102, lon: 76.695, label: 'Nilgiris Hill Zone' },
  polyhouse: { lat: 11.0168, lon: 76.9558, label: 'Polyhouse Site' },
};

const TIER_STYLES = {
  RECOMMENDED: 'is-olive',
  CONDITIONAL: 'is-amber',
  LOW_FIT: 'is-terracotta',
};

export default function SeasonalSoilAdvisor({
  telemetry,
  onInspectCrop,
  onEstimateProfit,
}) {
  const { t, lang } = useLanguage();
  const autoSeason = useMemo(() => detectCurrentSeasonFromMonth(), []);
  const autoSeasonDisplay = useMemo(() => formatAutoSeasonLabel(new Date(), lang), [lang]);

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
      sourceLabel: isHardwareMode ? t('status.actualHardware') : t('status.simulatedReadings'),
    };
  }, [hasTelemetry, sensorData, isHardwareMode, liveLux, t]);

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
        lang,
      }),
    [regionId, seasonId, waterAvailability, effectiveLight, weatherData, sensorContext, lang]
  );

  const visibleMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return seasonalMatches.filter(({ crop }) => {
      const catOk = selectedCategory === 'All' || crop.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      const baseName = CROP_CATALOG[crop.id]?.name || '';
      return (
        crop.name.toLowerCase().includes(q) ||
        baseName.toLowerCase().includes(q) ||
        crop.category.toLowerCase().includes(q) ||
        crop.botanicalName.toLowerCase().includes(q) ||
        (Array.isArray(crop.aliases) && crop.aliases.some((a) => a.toLowerCase().includes(q)))
      );
    });
  }, [seasonalMatches, selectedCategory, searchQuery]);

  const rainMm = weatherData?.current?.rain_mm;
  const rainProb = weatherData?.current?.rain_probability_pct;
  const providerLabel = weatherData?.provider || t('farming.weatherLive');
  let rainNote = t('farming.sourceNote', { provider: providerLabel });
  if (typeof rainMm === 'number' && rainMm > 0) {
    rainNote = t('farming.rainfallNote', { mm: rainMm, provider: providerLabel });
  } else if (typeof rainProb === 'number') {
    rainNote = t('farming.rainChanceNote', { pct: rainProb, provider: providerLabel });
  }

  return (
    <div className="afi-stack" data-testid="afi-seasonal-soil">
      <div className="afi-two-col">
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">{t('farming.climateEyebrow')}</span>
              <h2 className="afi-h2">{t('farming.seasonalTitle')}</h2>
            </div>
            <span className="afi-badge is-olive">{t('farming.autoSeasonLight')}</span>
          </div>

          <div className="afi-form-grid">
            <label className="afi-field">
              <span>{t('farming.regionArea')}</span>
              <select value={regionId} onChange={(e) => setRegionId(e.target.value)}>
                {REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {t(`farming.options.regions.${r.id}`) || r.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="afi-field">
              <div className="afi-field-head-inline">
                <span>{t('farming.currentSeason')}</span>
                <span className="afi-mini-chip is-olive">
                  {seasonAutoMode ? t('farming.autoLabel', { val: autoSeasonDisplay }) : t('farming.manualLabel')}
                </span>
              </div>
              <select
                value={seasonId}
                onChange={(e) => {
                  setSeasonAutoMode(false);
                  setSeasonId(e.target.value);
                }}
                aria-label={t('farming.currentSeason')}
              >
                {SEASONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {t(`farming.options.seasons.${s.id}`) || `${s.label} (${s.months})`}
                  </option>
                ))}
              </select>
            </div>

            <label className="afi-field">
              <span>{t('farming.waterSupply')}</span>
              <select value={waterAvailability} onChange={(e) => setWaterAvailability(e.target.value)}>
                {WATER_AVAILABILITY_OPTIONS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {t(`farming.options.water.${w.id}`) || w.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="afi-field">
              <div className="afi-field-head-inline">
                <span>{t('farming.sunlightCond')}</span>
                <span className={`afi-mini-chip ${liveLux !== null ? 'is-olive' : 'is-muted'}`}>
                  {liveLux !== null
                    ? `${Math.round(liveLux)} lux (${isHardwareMode ? t('status.hardwareLive') : t('status.simulatedDemo')})`
                    : t('farming.sensorOffline')}
                </span>
              </div>
              <select
                value={effectiveLight}
                onChange={(e) => {
                  setLightAutoMode(false);
                  setManualLight(e.target.value);
                }}
                aria-label={t('farming.sunlightCond')}
              >
                {LIGHT_EXPOSURE_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {t(`farming.options.light.${l.id}`) || l.label}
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
                {t('farming.restoreAuto')}
              </button>
            </div>
          )}
        </section>

        {/* Live / Simulated Greenhouse Telemetry & Real Outdoor Weather Card */}
        <section className="afi-card">
          <div className="afi-card-head">
            <div>
              <span className="afi-eyebrow">{t('farming.weatherEyebrow')}</span>
              <h2 className="afi-h2">{t('farming.sensorWeatherTitle')}</h2>
            </div>

            <div className="afi-head-controls">
              <span className={`afi-badge ${weatherLoading ? 'is-amber' : weatherAvailable ? 'is-olive' : 'is-muted'}`}>
                {weatherLoading ? t('farming.weatherLoading') : weatherAvailable ? t('farming.weatherLive') : t('farming.weatherUnavailable')}
              </span>
              <button
                type="button"
                className="afi-btn-outline"
                onClick={handleRetryWeather}
                disabled={weatherLoading}
              >
                {weatherLoading ? t('status.checking') : t('farming.retry')}
              </button>
            </div>
          </div>

          <div className="afi-visual-tiles-2x2">
            <div className="afi-vtile is-cream">
              <span>{t('farming.ghLight')}</span>
              <strong>{liveLux !== null ? `${Math.round(liveLux)} lux` : '--'}</strong>
              <small>
                {hasTelemetry
                  ? isHardwareMode
                    ? t('farming.actualBh1750')
                    : t('farming.simDemoReading')
                  : t('farming.sensorOffline')}
              </small>
            </div>
            <div className="afi-vtile is-sage">
              <span>{t('farming.ghAirTemp')}</span>
              <strong>{sensorContext?.temperature != null ? `${sensorContext.temperature.toFixed(1)} °C` : '--'}</strong>
              <small>
                {hasTelemetry ? sensorContext.sourceLabel : t('farming.sensorOffline')}
              </small>
            </div>
            <div className="afi-vtile is-citrus">
              <span>{t('farming.outdoorWeather')}</span>
              <strong>
                {weatherLoading
                  ? t('status.loading')
                  : weatherAvailable && typeof weatherData.current.temperature_c === 'number'
                    ? `${weatherData.current.temperature_c.toFixed(1)} °C`
                    : t('status.unavailable')}
              </strong>
              <small>
                {weatherLoading
                  ? t('farming.checkingRegionWeather', { label: translateLocationLabel(activeCoords.label, lang) })
                  : weatherAvailable
                    ? `${translateLocationLabel(weatherData.current.location, lang)} · ${translateWeatherCondition(weatherData.current.condition, lang)}`
                    : t('farming.outdoorUnavailMsg')}
              </small>
            </div>
            <div className="afi-vtile">
              <span>{t('farming.outdoorHumRain')}</span>
              <strong>
                {weatherLoading
                  ? t('status.loading')
                  : weatherAvailable && typeof weatherData.current.humidity_pct === 'number'
                    ? `${Math.round(weatherData.current.humidity_pct)}%`
                    : t('status.unavailable')}
              </strong>
              <small>
                {weatherAvailable
                  ? rainNote
                  : t('farming.outdoorRetryHint')}
              </small>
            </div>
          </div>
        </section>
      </div>

      {/* Category Filter + Search + Expanded Plant Catalogue Cards */}
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <h2 className="afi-h2">{t('farming.recCropsTitle', { count: visibleMatches.length })}</h2>
            <span className="afi-meta-text">
              {t('farming.recCropsSub')}
            </span>
          </div>

          <div className="afi-search-wrap">
            <input
              type="search"
              className="afi-search-input"
              placeholder={t('farming.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t('farming.searchPlaceholder')}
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
              {t(`farming.categories.${cat}`) || cat}
            </button>
          ))}
        </div>

        {visibleMatches.length > 0 ? (
          <div className="afi-rec-grid">
            {visibleMatches.map(({ crop, tier, summaryLine }) => {
              const tierCls = TIER_STYLES[tier] || TIER_STYLES.LOW_FIT;
              const tierLabel = t(`farming.tiers.${tier}`) || t('farming.tiers.LOW_FIT');
              return (
                <article key={crop.id} className="afi-rec-card">
                  <div className="afi-rec-media">
                    <CropThumbnail crop={crop} className="afi-crop-img" variant="card" />
                    <span className={`afi-badge afi-rec-badge ${tierCls}`}>{tierLabel}</span>
                  </div>

                  <div className="afi-rec-body">
                    <div className="afi-rec-title-row">
                      <div>
                        <h3 className="afi-h3">{crop.name}</h3>
                        <span className="afi-botanical">{t(`farming.categories.${crop.category}`) || crop.category}</span>
                      </div>
                      <span className="afi-pill-subtle">{crop.waterDemandLevel}</span>
                    </div>

                    <p className="afi-concise-line">{summaryLine}</p>

                    <div className="afi-mini-metrics">
                      <span>{t('farming.planting')} <strong>{crop.plantingPeriod.split('(')[0].trim()}</strong></span>
                      <span>{t('farming.harvest')} <strong>{crop.growingDuration.split(/[;,]/)[0].trim()}</strong></span>
                    </div>

                    <div className="afi-card-actions">
                      <button
                        type="button"
                        className="afi-btn-outline"
                        onClick={() => onInspectCrop(crop.id)}
                      >
                        {t('farming.readGuideBtn')}
                      </button>
                      <button
                        type="button"
                        className="afi-btn-terracotta-ghost"
                        onClick={() => onEstimateProfit(crop.id)}
                      >
                        {t('farming.profitPriceBtn')}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="afi-empty-note">
            {t('farming.noCropMatches', { q: searchQuery, cat: t(`farming.categories.${selectedCategory}`) || selectedCategory })}
          </div>
        )}
      </section>
    </div>
  );
}
