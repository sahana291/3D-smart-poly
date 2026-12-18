import React from 'react';

const CROP_META = {
  tulsi: {
    name: 'Tulsi',
    subtitle: 'Tulsi environmental stress overview across temperature, soil moisture, and light',
    lowSummary: 'Greenhouse conditions are within a favorable range for Tulsi.',
    optTempCenter: 26.5,
  },
  rose: {
    name: 'Rose',
    subtitle: 'Rose environmental stress overview across temperature, soil moisture, and light',
    lowSummary: 'Greenhouse conditions are within a favorable range for Rose.',
    optTempCenter: 20.0,
  },
};

function getLevelConfig(cropName, lowSummary) {
  return {
    LOW: {
      label: 'LOW',
      tone: 'low',
      summary: lowSummary,
      barColor: '#237A45',
    },
    MODERATE: {
      label: 'MODERATE',
      tone: 'moderate',
      summary: `One or more monitored readings sit near ${cropName} stress thresholds.`,
      barColor: '#E6A23C',
    },
    HIGH: {
      label: 'HIGH',
      tone: 'high',
      summary: 'Elevated stress conditions detected. Check cooling, watering, or light.',
      barColor: '#D64545',
    },
    UNAVAILABLE: {
      label: 'UNAVAILABLE',
      tone: 'unavailable',
      summary: 'Stress assessment requires live temperature, moisture, and light inputs.',
      barColor: '#B8BEB4',
    },
  };
}

function normalizeStressLevel(rawLevel) {
  if (!rawLevel || typeof rawLevel !== 'string') return 'UNAVAILABLE';
  const upper = rawLevel.trim().toUpperCase();
  if (upper === 'NORMAL' || upper === 'LOW') return 'LOW';
  if (upper === 'MODERATE') return 'MODERATE';
  if (upper === 'HIGH') return 'HIGH';
  return 'UNAVAILABLE';
}

function deriveLocalHeatFallback(temperature, cropKey) {
  if (typeof temperature !== 'number' || Number.isNaN(temperature)) return 'UNAVAILABLE';
  if (cropKey === 'rose') {
    if (temperature >= 35.0 || temperature < 10.0) return 'HIGH';
    if (temperature > 25.0 || temperature < 15.0) return 'MODERATE';
    return 'LOW';
  }
  if (temperature >= 35.0 || temperature < 15.0) return 'HIGH';
  if (temperature >= 31.0 || temperature < 20.0) return 'MODERATE';
  return 'LOW';
}

function deriveLocalWaterFallback(soilMoisture) {
  if (typeof soilMoisture !== 'number' || Number.isNaN(soilMoisture)) return 'UNAVAILABLE';
  if (soilMoisture <= 32.0 || soilMoisture >= 85.0) return 'HIGH';
  if (soilMoisture <= 50.0 || soilMoisture >= 76.0) return 'MODERATE';
  return 'LOW';
}

function deriveLocalLightFallback(lightLux) {
  if (typeof lightLux !== 'number' || Number.isNaN(lightLux)) return 'UNAVAILABLE';
  if (lightLux < 800.0) return 'HIGH';
  if (lightLux < 2800.0) return 'MODERATE';
  return 'LOW';
}

function deriveLocalOverallFallback(levels) {
  if (levels.some((lvl) => lvl === 'UNAVAILABLE')) return 'UNAVAILABLE';
  if (levels.includes('HIGH')) return 'HIGH';
  if (levels.includes('MODERATE')) return 'MODERATE';
  return 'LOW';
}

function clampScore(val, min = 0, max = 100) {
  return Math.min(max, Math.max(min, val));
}

function computeLocalCompositeScore(sensorData, levels, cropKey) {
  if (!sensorData || levels.some((lvl) => lvl === 'UNAVAILABLE')) return null;
  const t = sensorData.temperature;
  const s = sensorData.soil_moisture;
  const l = sensorData.light_intensity;
  if ([t, s, l].some((v) => typeof v !== 'number' || Number.isNaN(v))) return null;

  let tScore;
  if (cropKey === 'rose') {
    tScore =
      t >= 35 ? clampScore(70 + (t - 35) * 5, 67, 100)
        : t < 10 ? clampScore(72 + (10 - t) * 4.5, 67, 100)
          : t > 25 ? clampScore(35 + ((t - 25) / 10) * 30, 34, 66)
            : t < 15 ? clampScore(35 + ((15 - t) / 5) * 30, 34, 66)
              : clampScore(Math.abs(t - 20) * 4.2 + 5, 5, 28);
  } else {
    tScore =
      t >= 35 ? clampScore(70 + (t - 35) * 5, 67, 100)
        : t < 15 ? clampScore(72 + (15 - t) * 4.5, 67, 100)
          : t >= 30.5 ? clampScore(35 + ((t - 30.5) / 4.5) * 30, 34, 66)
            : t < 20 ? clampScore(35 + ((20 - t) / 5) * 30, 34, 66)
              : clampScore(Math.abs(t - 26.5) * 4 + 4, 4, 30);
  }

  const wScore =
    s <= 32 ? clampScore(70 + ((32 - s) / 32) * 30, 67, 100)
      : s >= 85 ? clampScore(70 + ((s - 85) / 15) * 30, 67, 100)
        : s <= 50 ? clampScore(35 + ((50 - s) / 18) * 30, 34, 66)
          : s >= 76 ? clampScore(35 + ((s - 76) / 9) * 30, 34, 66)
            : clampScore(Math.abs(s - 63) * 1.6 + 5, 5, 30);

  const lScore =
    l < 800 ? clampScore(70 + ((800 - l) / 800) * 30, 67, 100)
      : l < 2800 ? clampScore(35 + ((2800 - l) / 2000) * 30, 34, 66)
        : clampScore(Math.max(4, 26 - Math.min(22, (l - 2800) / 500)), 4, 28);

  const mean = (tScore + wScore + lScore) / 3;
  const worst = Math.max(tScore, wScore, lScore);
  return Math.round(0.45 * mean + 0.55 * worst);
}

/**
 * Custom illustrated vector visualization representing plant stress status:
 * - LOW: Calm smiling green emblem with sprout accent
 * - MODERATE: Neutral warm amber emblem
 * - HIGH: Concerned red alert emblem
 * - UNAVAILABLE: Dashed grey emblem
 */
function StressStatusVisual({ level, levelConfig }) {
  const palettes = {
    low: { bg: '#E9F6ED', stroke: '#237A45', accent: '#16A66A', face: '#204832' },
    moderate: { bg: '#FEF6E8', stroke: '#D48817', accent: '#E6A23C', face: '#6D4508' },
    high: { bg: '#FDECEC', stroke: '#D64545', accent: '#E84B4B', face: '#6E1D1D' },
    unavailable: { bg: '#F2F4EF', stroke: '#9BA298', accent: '#B8BEB4', face: '#737B73' },
  };
  const cfg = levelConfig[level] || levelConfig.UNAVAILABLE;
  const p = palettes[cfg.tone];

  return (
    <div className={`sp-stress-visual is-${cfg.tone}`} aria-label={`Visual stress status: ${cfg.label}`}>
      <svg viewBox="0 0 76 76" width="68" height="68" role="img" aria-hidden="true">
        <circle
          cx="38"
          cy="40"
          r="28"
          fill={p.bg}
          stroke={p.stroke}
          strokeWidth="2.5"
          strokeDasharray={cfg.tone === 'unavailable' ? '5 4' : undefined}
        />

        <path
          d="M38 12 C34 6, 26 7, 27 13 C31 15, 36 14, 38 12 Z"
          fill={cfg.tone === 'unavailable' ? '#CFD4CC' : p.accent}
          opacity="0.9"
        />
        <path
          d="M38 12 C42 6, 50 7, 49 13 C45 15, 40 14, 38 12 Z"
          fill={cfg.tone === 'unavailable' ? '#B8BEB4' : p.stroke}
          opacity="0.9"
        />

        {cfg.tone === 'unavailable' ? (
          <>
            <circle cx="29" cy="36" r="2.2" fill={p.face} opacity="0.55" />
            <circle cx="47" cy="36" r="2.2" fill={p.face} opacity="0.55" />
            <line x1="29" y1="48" x2="47" y2="48" stroke={p.face} strokeWidth="2.6" strokeLinecap="round" opacity="0.65" />
          </>
        ) : (
          <>
            <circle cx="29" cy="36" r="2.7" fill={p.face} />
            <circle cx="47" cy="36" r="2.7" fill={p.face} />
            {cfg.tone === 'low' && (
              <path d="M28 45 C31 51, 45 51, 48 45" fill="none" stroke={p.face} strokeWidth="2.8" strokeLinecap="round" />
            )}
            {cfg.tone === 'moderate' && (
              <line x1="29" y1="47" x2="47" y2="47" stroke={p.face} strokeWidth="2.8" strokeLinecap="round" />
            )}
            {cfg.tone === 'high' && (
              <path d="M28 50 C32 44, 44 44, 48 50" fill="none" stroke={p.face} strokeWidth="2.8" strokeLinecap="round" />
            )}
          </>
        )}
      </svg>
    </div>
  );
}

/** Compact vector glyph for each individual stress category card. */
function CategoryStatusGlyph({ level, levelConfig }) {
  const tone = (levelConfig[level] || levelConfig.UNAVAILABLE).tone;
  const strokeMap = {
    low: '#237A45',
    moderate: '#D48817',
    high: '#D64545',
    unavailable: '#9BA298',
  };
  const fillMap = {
    low: '#E9F6ED',
    moderate: '#FEF6E8',
    high: '#FDECEC',
    unavailable: '#F2F4EF',
  };
  const stroke = strokeMap[tone];
  const fill = fillMap[tone];

  return (
    <svg viewBox="0 0 28 28" width="24" height="24" className="sp-stress-mini-svg" aria-hidden="true">
      <circle
        cx="14"
        cy="14"
        r="11"
        fill={fill}
        stroke={stroke}
        strokeWidth="2"
        strokeDasharray={tone === 'unavailable' ? '3 2.5' : undefined}
      />
      {tone === 'low' && (
        <path d="M9.5 14.3 L12.6 17.3 L18.8 11.1" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {tone === 'moderate' && (
        <path d="M9.5 14 L18.5 14" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      )}
      {tone === 'high' && (
        <>
          <line x1="14" y1="8.8" x2="14" y2="15.2" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="14" cy="18.6" r="1.3" fill={stroke} />
        </>
      )}
      {tone === 'unavailable' && <circle cx="14" cy="14" r="3.2" fill="#B8BEB4" />}
    </svg>
  );
}

function buildCategoryItems(advisory, sensorData, hasLiveSensor, isSimulated, cropKey, levelConfig) {
  const assessments = advisory?.assessments;

  const heatLevel = hasLiveSensor
    ? normalizeStressLevel(assessments?.heat_stress?.risk_level || deriveLocalHeatFallback(sensorData?.temperature, cropKey))
    : 'UNAVAILABLE';

  const waterFallback = isSimulated ? deriveLocalWaterFallback(sensorData?.soil_moisture) : 'UNAVAILABLE';
  const waterLevel = hasLiveSensor
    ? normalizeStressLevel(assessments?.water_stress?.risk_level || waterFallback)
    : 'UNAVAILABLE';

  const lightFallback = isSimulated ? deriveLocalLightFallback(sensorData?.light_intensity) : 'UNAVAILABLE';
  const lightLevel = hasLiveSensor
    ? normalizeStressLevel(assessments?.light_stress?.risk_level || lightFallback)
    : 'UNAVAILABLE';

  const overallFallback = deriveLocalOverallFallback([heatLevel, waterLevel, lightLevel]);
  const overallLevel = hasLiveSensor
    ? normalizeStressLevel(assessments?.overall_plant_stress?.risk_level || overallFallback)
    : 'UNAVAILABLE';

  const heatReason = !hasLiveSensor || typeof sensorData?.temperature !== 'number'
    ? 'Temperature reading unavailable'
    : `${sensorData.temperature.toFixed(1)} °C`;

  const waterReason = !hasLiveSensor || typeof sensorData?.soil_moisture !== 'number'
    ? 'Soil moisture unavailable'
    : waterLevel === 'UNAVAILABLE'
      ? 'Sensor calibration pending'
      : `${sensorData.soil_moisture.toFixed(1)}% moisture`;

  const lightReason = !hasLiveSensor || typeof sensorData?.light_intensity !== 'number'
    ? 'Light sensor unavailable'
    : lightLevel === 'UNAVAILABLE'
      ? 'Sensor validation pending'
      : `${Math.round(sensorData.light_intensity)} lux`;

  const overallReason = overallLevel === 'UNAVAILABLE'
    ? 'Waiting for complete sensor inputs'
    : levelConfig[overallLevel].summary;

  return [
    { key: 'heat', title: 'Heat Stress', sensor: 'Temperature', level: heatLevel, detail: heatReason },
    { key: 'water', title: 'Water Stress', sensor: 'Soil Moisture', level: waterLevel, detail: waterReason },
    { key: 'light', title: 'Light Stress', sensor: 'BH1750 Lux', level: lightLevel, detail: lightReason },
    { key: 'overall', title: 'Overall Plant Stress', sensor: 'Combined Health', level: overallLevel, detail: overallReason },
  ];
}

export default function PlantStressMonitor({ telemetry, crop = 'tulsi' }) {
  const cropKey = crop === 'rose' ? 'rose' : 'tulsi';
  const meta = CROP_META[cropKey];
  const levelConfig = getLevelConfig(meta.name, meta.lowSummary);

  const {
    connectionState = 'connecting',
    sensorData = null,
    systemStatus = null,
    tulsiAdvisory = null,
    roseAdvisory = null,
  } = telemetry || {};

  const activeAdvisory = cropKey === 'rose' ? roseAdvisory : tulsiAdvisory;
  const hasLiveSensor = connectionState === 'connected' && Boolean(sensorData);
  const mode = systemStatus?.mode || sensorData?.mode || activeAdvisory?.telemetry_mode || 'SIMULATION';
  const isSimulated = activeAdvisory?.is_simulated_telemetry ?? mode !== 'HARDWARE';

  const categories = buildCategoryItems(activeAdvisory, sensorData, hasLiveSensor, isSimulated, cropKey, levelConfig);
  const overallCategory = categories.find((c) => c.key === 'overall') || categories[3];
  const overallLevel = overallCategory.level;
  const overallConfig = levelConfig[overallLevel] || levelConfig.UNAVAILABLE;

  const advType = String(activeAdvisory?.advisory_type || '').toUpperCase();
  const advStatus = String(activeAdvisory?.advisory_status || '').toUpperCase();
  const isExperimentalSynthetic =
    hasLiveSensor &&
    ((advType.includes('SYNTHETIC') && !advType.includes('NO_SYNTHETIC')) ||
      advStatus.includes('EXPERIMENTAL'));

  const apiRawScore = activeAdvisory?.stress_score ?? activeAdvisory?.assessments?.overall_plant_stress?.score;
  const computedFallbackScore =
    hasLiveSensor && overallLevel !== 'UNAVAILABLE'
      ? computeLocalCompositeScore(sensorData, [categories[0].level, categories[1].level, categories[2].level], cropKey)
      : null;

  const candidateScore =
    typeof apiRawScore === 'number' && Number.isFinite(apiRawScore)
      ? apiRawScore
      : computedFallbackScore;

  const validScore =
    hasLiveSensor &&
    overallLevel !== 'UNAVAILABLE' &&
    typeof candidateScore === 'number' &&
    Number.isFinite(candidateScore) &&
    candidateScore >= 0 &&
    candidateScore <= 100
      ? Math.round(candidateScore)
      : null;

  return (
    <div className="sp-panel sp-stress-monitor" data-testid={`plant-stress-monitor-${cropKey}`}>
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">Plant Stress Monitor</h3>
          <span className="sp-panel-meta">{meta.subtitle}</span>
        </div>
      </div>

      {isExperimentalSynthetic && (
        <div className="sp-stress-notice">
          <strong>EXPERIMENTAL – SYNTHETIC-DATA MODEL:</strong> Advisory estimates are experimental and not biologically validated.
        </div>
      )}

      {/* Main Summary Row: Custom Vector Visualization + Overall Stress Level + Score */}
      <div className="sp-stress-hero">
        <StressStatusVisual level={overallLevel} levelConfig={levelConfig} />

        <div className="sp-stress-summary">
          <div className="sp-stress-level-row">
            <span className="sp-stress-kicker">OVERALL PLANT STRESS</span>
            <span className={`sp-stress-level-pill is-${overallConfig.tone}`}>
              {overallConfig.label}
            </span>
          </div>

          <p className="sp-stress-desc">{overallConfig.summary}</p>

          <div className="sp-stress-score-wrap">
            {validScore !== null ? (
              <>
                <div className="sp-stress-score-head">
                  <span>Stress Score</span>
                  <strong>{validScore} / 100</strong>
                </div>
                <div
                  className="sp-stress-bar-track"
                  role="progressbar"
                  aria-valuenow={validScore}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="sp-stress-bar-fill"
                    style={{ width: `${validScore}%`, backgroundColor: overallConfig.barColor }}
                  />
                </div>
              </>
            ) : (
              <div className="sp-stress-score-unavailable">
                Stress Score: <strong>Unavailable</strong> — waiting for live sensor inputs.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Four Compact Individual Stress Category Indicators */}
      <div className="sp-stress-grid">
        {categories.map((cat) => {
          const catCfg = levelConfig[cat.level] || levelConfig.UNAVAILABLE;
          return (
            <div key={cat.key} className={`sp-stress-cat-card is-${catCfg.tone}`}>
              <div className="sp-stress-cat-top">
                <CategoryStatusGlyph level={cat.level} levelConfig={levelConfig} />
                <span className={`sp-stress-cat-status is-${catCfg.tone}`}>{catCfg.label}</span>
              </div>
              <div className="sp-stress-cat-title">{cat.title}</div>
              <div className="sp-stress-cat-sensor">{cat.sensor}</div>
              <div className="sp-stress-cat-detail">{cat.detail}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
