import React, { useEffect, useState } from 'react';
import {
  ArcGauge,
  BotanicalStageSvg,
  FanSchematicVisual,
  HistoryLineChart,
  HysteresisStateDiagram,
  LightSpectrumBar,
  MoistureColumnGauge,
  RevenueBarChart,
} from './visuals/TelemetryCharts';

const SECTION_LINKS = [
  { id: 'tamil-nadu-tulsi', label: '01 · Tamil Nadu' },
  { id: 'traditional-vs-smartpoly', label: '02 · Comparison' },
  { id: 'how-tulsi-grows', label: '03 · Tulsi Growth' },
  { id: 'sensor-visualisation', label: '04 · Live Sensors' },
  { id: 'smartpoly-automation', label: '05 · Automation' },
  { id: 'farmer-economics', label: '06 · Economics' },
  { id: 'agricultural-sources', label: '07 · Sources' },
];

const CLIMATE_TILES = [
  {
    key: 'temp',
    label: 'TEMPERATURE REGIME',
    value: 'Warm Tropical / Subtropical',
    accent: '#E84B87',
    note: 'Suited to Tamil Nadu plains and mid-elevation warmth.',
  },
  {
    key: 'rain',
    label: 'MONSOON & RAINFALL',
    value: 'SW & NE Monsoon Cycles',
    accent: '#3985E8',
    note: 'Field irrigation adapts across wet monsoon and dry spells.',
  },
  {
    key: 'sun',
    label: 'SOLAR EXPOSURE',
    value: 'High Sunlight · Long-Day',
    accent: '#E6A23C',
    note: 'Open solar exposure drives aromatic biomass and oil yield.',
  },
  {
    key: 'soil',
    label: 'SOIL & MOISTURE PROFILE',
    value: 'Well-Drained Organic Loam',
    accent: '#237A45',
    note: 'Requires drainage to avoid standing waterlogging.',
  },
];

const FIELD_TIMELINE = [
  { step: '01', title: 'Land Preparation', accent: '#A5C94A', note: 'Well-drained rich/sandy loam beds with organic matter' },
  { step: '02', title: 'Planting', accent: '#8CC04F', note: 'Transplanting at onset of favorable bed moisture' },
  { step: '03', title: 'Early Growth', accent: '#16A66A', note: 'Irrigation 2×/week in month 1; manual weeding' },
  { step: '04', title: 'Vegetative Growth', accent: '#237A45', note: 'Irrigation ~weekly based on rainfall & soil moisture' },
  { step: '05', title: 'First Harvest', accent: '#E6A23C', note: '~90 days (90–95 days bloom; cut 15–20 cm above soil)' },
  { step: '06', title: 'Subsequent Harvests', accent: '#3985E8', note: '~Every 65–75 days via ratoon regeneration' },
];

const GROWING_REQUIREMENTS = [
  {
    label: 'Temperature',
    spec: 'Warm & high ambient conditions',
    fillPct: 78,
    color: '#E84B87',
    ref: 'Thrives under tropical & subtropical warmth (TNAU)',
  },
  {
    label: 'Soil Moisture',
    spec: 'Moist, well-drained (avoid waterlogging)',
    fillPct: 62,
    color: '#237A45',
    ref: 'Drainage prevents root damage during monsoon rains',
  },
  {
    label: 'Sunlight',
    spec: 'Good open sunlight & long-day conditions',
    fillPct: 86,
    color: '#E6A23C',
    ref: 'Full daylight required for leaf & essential oil development',
  },
  {
    label: 'Humidity',
    spec: 'Balanced tropical airflow',
    fillPct: 64,
    color: '#3985E8',
    ref: 'Stagnant enclosure humidity warrants ventilation monitoring',
  },
  {
    label: 'Irrigation',
    spec: '2×/week (Month 1) → ~Weekly later',
    fillPct: 58,
    color: '#16A66A',
    ref: 'Adjusted dynamically to rainfall and bed moisture',
  },
  {
    label: 'Soil & Drainage',
    spec: 'Rich loam to sandy loam + organic matter',
    fillPct: 82,
    color: '#A5C94A',
    ref: 'Avoid saline, alkaline, or waterlogged clay soils',
  },
];

const COMPARISON_MATRIX = [
  {
    param: 'Soil moisture monitoring',
    traditional: 'Manual hand-feel checks',
    tradBadge: 'Manual',
    smartpoly: 'Substrate probe telemetry (20–80% sim)',
    smartBadge: 'Monitored (Green)',
    smartTone: 'green',
  },
  {
    param: 'Temperature monitoring',
    traditional: 'Ambient observation / forecast',
    tradBadge: 'Manual',
    smartpoly: 'SHT31 2-second digital logging (°C)',
    smartBadge: 'Auto Trigger (Coral)',
    smartTone: 'coral',
  },
  {
    param: 'Humidity monitoring',
    traditional: 'Unlogged ambient feel',
    tradBadge: 'Unlogged',
    smartpoly: 'SHT31 continuous relative humidity (%)',
    smartBadge: 'Monitored (Blue)',
    smartTone: 'blue',
  },
  {
    param: 'Light monitoring',
    traditional: 'Visual cloud & shade check',
    tradBadge: 'Visual',
    smartpoly: 'BH1750 canopy illuminance sensor (lux)',
    smartBadge: 'Monitored (Amber)',
    smartTone: 'amber',
  },
  {
    param: 'Ventilation',
    traditional: 'Natural wind dispersion only',
    tradBadge: 'Passive',
    smartpoly: 'Exhaust fan hysteresis (≥32°C ON / ≤28°C OFF)',
    smartBadge: 'Automated (Emerald)',
    smartTone: 'emerald',
  },
  {
    param: 'Data recording',
    traditional: 'Periodic manual notebook notes',
    tradBadge: 'Periodic',
    smartpoly: 'Persistent SQLite time-series database',
    smartBadge: 'Continuous',
    smartTone: 'green',
  },
  {
    param: 'Remote visibility',
    traditional: 'Physical farm visit required',
    tradBadge: 'On-Site',
    smartpoly: 'FastAPI + 3D Digital Twin + Streamlit',
    smartBadge: 'Live Digital Twin',
    smartTone: 'blue',
  },
  {
    param: 'Decision support',
    traditional: 'Calendar schedule & intuition',
    tradBadge: 'Heuristic',
    smartpoly: 'Live trend curves & threshold alerts',
    smartBadge: 'Data-Supported',
    smartTone: 'emerald',
  },
];

const BOTANICAL_STAGES = [
  {
    key: 'seedling',
    title: 'Seedling',
    matchStages: [1],
    demoWindow: '0–3 min (Demo)',
    fieldWindow: 'Weeks 1–2 (Field)',
    accent: '#A5C94A',
    caption: 'Initial delicate shoots anchored cleanly at soil level.',
  },
  {
    key: 'early',
    title: 'Early Vegetative Growth',
    matchStages: [2],
    demoWindow: '3–6 min (Demo)',
    fieldWindow: 'Weeks 3–5 (Field)',
    accent: '#16A66A',
    caption: 'Opposite leaf pairs expand under twice-weekly watering.',
  },
  {
    key: 'established',
    title: 'Established Plant',
    matchStages: [3, 4],
    demoWindow: '6–12 min (Demo)',
    fieldWindow: 'Weeks 6–11 (Field)',
    accent: '#237A45',
    caption: 'Multi-node branching develops a dense aromatic canopy.',
  },
  {
    key: 'harvest',
    title: 'Harvest Stage',
    matchStages: [5],
    demoWindow: '12–15 min (Demo)',
    fieldWindow: '~90–95 days · Ratoon ~65–75 days',
    accent: '#E6A23C',
    caption: 'Full-bloom cut 15–20 cm above soil for regeneration.',
  },
];

const AGRICULTURAL_SOURCES = [
  {
    institution: 'Tamil Nadu Agricultural University (TNAU)',
    title: 'Agritech Portal — Horticulture :: Medicinal Crops :: Tulsi (Ocimum sanctum)',
    used: 'Climate & sandy loam drainage, irrigation (2×/week month 1, ~weekly later), 10–20 t/ha yield benchmark, 90/75-day harvest cycle, 1-acre historical case study (15,000 kg @ ₹6/kg, ₹84,575 net).',
    url: 'https://agritech.tnau.ac.in/horticulture/horti_medicinal_crops_tulsi.html',
    urlLabel: 'agritech.tnau.ac.in/.../tulsi',
  },
  {
    institution: 'ICAR – Directorate of Medicinal & Aromatic Plants Research (DMAPR)',
    title: 'Technical Cultivation Guidelines for Ocimum Species',
    used: '90–95 day first bloom harvest timing, 15–20 cm cutting height, and 65–75 day ratoon harvest intervals.',
    url: 'https://dmapr.icar.gov.in/',
    urlLabel: 'dmapr.icar.gov.in',
  },
  {
    institution: 'National Medicinal Plants Board (NMPB), Govt. of India',
    title: 'Medicinal Plant Agro-Techniques & Reference Portal',
    used: 'National medicinal crop cultivation standards and soil-climate suitability context.',
    url: 'https://nmpb.nic.in/',
    urlLabel: 'nmpb.nic.in',
  },
];

export default function AgriculturalSections({ telemetry }) {
  const {
    connectionState = 'connecting',
    sensorData = null,
    sensorHistory = [],
    systemStatus = null,
    plantGrowth = null,
    fanStatus = 'OFF',
  } = telemetry || {};

  const [activeSection, setActiveSection] = useState('tamil-nadu-tulsi');

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target?.id) {
          setActiveSection(visible.target.id);
        }
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: 0.05 }
    );

    SECTION_LINKS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const hasLiveSensor = connectionState === 'connected' && Boolean(sensorData);
  const dataMode = systemStatus?.mode || sensorData?.mode || 'SIMULATION';
  const isHardware = dataMode === 'HARDWARE';
  const currentStageNumber = plantGrowth?.stage_number || 1;
  const fanControlActive = Boolean(sensorData?.fan_control_active ?? systemStatus?.fan_control_active);

  return (
    <>
      <nav className="sp-jumpbar" aria-label="SMARTPOLY Workspace Navigation">
        <div className="sp-jumpbar-links">
          {SECTION_LINKS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={`sp-jumpbar-link ${activeSection === sec.id ? 'is-current' : ''}`}
            >
              {sec.label}
            </a>
          ))}
        </div>
        <div className="sp-jumpbar-actions">
          <a
            href="#top"
            className="sp-jumpbar-link"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            ↑ 3D Twin
          </a>
          <a href="#sensor-visualisation" className="sp-jumpbar-cta">
            Live Sensors ↓
          </a>
        </div>
      </nav>

      <main className="sp-workspace">
        {/* SECTION 1 – TULSI CULTIVATION IN TAMIL NADU */}
        <section className="sp-section" id="tamil-nadu-tulsi">
          <div className="sp-container">
            <div className="sp-editorial-split">
              <div className="sp-split-intro">
                <span className="sp-eyebrow">01 · REGIONAL AGRONOMIC PROFILE</span>
                <h2 className="sp-h2">Tulsi Cultivation in Tamil Nadu</h2>
                <p className="sp-lead">
                  Across Tamil Nadu&apos;s tropical plains, <em>Ocimum sanctum</em> is cultivated
                  in warm, sunlit open fields shaped by monsoon rain and bed drainage. Manual checks
                  alone leave blind spots in soil drying and midday heat between visits.
                </p>
                <div className="sp-info-pill">
                  Regional climate reference · Distinct from live greenhouse telemetry
                </div>
              </div>

              <div className="sp-climate-grid">
                {CLIMATE_TILES.map((tile) => (
                  <div
                    key={tile.key}
                    className="sp-climate-tile"
                    style={{ borderTopColor: tile.accent }}
                  >
                    <span className="sp-tile-kicker" style={{ color: tile.accent }}>
                      {tile.label}
                    </span>
                    <div className="sp-tile-val">{tile.value}</div>
                    <p className="sp-tile-note">{tile.note}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Illustrated Field Timeline */}
            <div className="sp-panel">
              <div className="sp-panel-head">
                <h3 className="sp-h3">Field Cultivation &amp; Harvest Timeline</h3>
                <span className="sp-panel-meta">TNAU &amp; ICAR Guidance · Subject to Growing Conditions</span>
              </div>
              <div className="sp-timeline-track">
                {FIELD_TIMELINE.map((step) => (
                  <div key={step.step} className="sp-tl-step">
                    <div className="sp-tl-dot" style={{ backgroundColor: step.accent }}>
                      {step.step}
                    </div>
                    <div className="sp-tl-title">{step.title}</div>
                    <div className="sp-tl-note">{step.note}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Growing Requirements Scales */}
            <div className="sp-panel">
              <div className="sp-panel-head">
                <h3 className="sp-h3">Published Growing Requirements</h3>
                <span className="sp-panel-meta">Qualitative Indicator Scales · Verified TNAU / ICAR Guidance</span>
              </div>
              <div className="sp-req-grid">
                {GROWING_REQUIREMENTS.map((req) => (
                  <div key={req.label} className="sp-req-item">
                    <div className="sp-req-top">
                      <span className="sp-req-name">{req.label}</span>
                      <span className="sp-req-spec" style={{ color: req.color }}>
                        {req.spec}
                      </span>
                    </div>
                    <div className="sp-req-bar-bg">
                      <div
                        className="sp-req-bar-fill"
                        style={{ width: `${req.fillPct}%`, backgroundColor: req.color }}
                      />
                    </div>
                    <div className="sp-req-ref">{req.ref}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2 – TRADITIONAL FARMING VS SMARTPOLY */}
        <section className="sp-section" id="traditional-vs-smartpoly">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">02 · SYSTEM WORKFLOW &amp; COMPARISON</span>
                <h2 className="sp-h2">Traditional Farming vs SMARTPOLY</h2>
              </div>
              <span className="sp-pill-badge">60 × 40 cm Prototype · Field Trials Needed for Yield Claims</span>
            </div>

            {/* Workflow Pipeline */}
            <div className="sp-panel sp-flows">
              <div className="sp-flow-row">
                <span className="sp-flow-label">TRADITIONAL</span>
                <div className="sp-flow-chain">
                  <span className="sp-flow-chip">Traditional cultivation</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip">Manual observation</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-end-muted">Farmer decision</span>
                </div>
              </div>
              <div className="sp-flow-row">
                <span className="sp-flow-label is-emerald">SMARTPOLY</span>
                <div className="sp-flow-chain">
                  <span className="sp-flow-chip is-green">Sensor readings</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-blue">Backend processing</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-emerald">Fan automation</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-amber">Digital Twin visibility</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-end-green">Farmer decision</span>
                </div>
              </div>
            </div>

            {/* Colourful Comparison Matrix */}
            <div className="sp-panel sp-table-panel">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>PARAMETER</th>
                    <th>TRADITIONAL CULTIVATION</th>
                    <th>SMARTPOLY PROTOTYPE</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON_MATRIX.map((row) => (
                    <tr key={row.param}>
                      <td className="sp-td-key">{row.param}</td>
                      <td>
                        <span className="sp-matrix-cell">
                          <span className="sp-badge-muted">{row.tradBadge}</span>
                          <span>{row.traditional}</span>
                        </span>
                      </td>
                      <td>
                        <span className="sp-matrix-cell">
                          <span className={`sp-badge-tone is-${row.smartTone}`}>{row.smartBadge}</span>
                          <span>{row.smartpoly}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* SECTION 3 – HOW TULSI GROWS */}
        <section className="sp-section" id="how-tulsi-grows">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">03 · BOTANICAL DEVELOPMENT STAGES</span>
                <h2 className="sp-h2">How Tulsi Grows</h2>
              </div>
              <span className="sp-pill-badge is-emerald">
                {plantGrowth
                  ? `Active 3D Stage: ${plantGrowth.current_stage} (${plantGrowth.growth_percentage}%)`
                  : 'Synchronized with 3D Digital Twin'}
              </span>
            </div>

            <div className="sp-botanical-grid">
              {BOTANICAL_STAGES.map((stage, idx) => {
                const isActive = Boolean(plantGrowth && stage.matchStages.includes(currentStageNumber));
                return (
                  <div
                    key={stage.key}
                    className={`sp-botanical-card ${isActive ? 'is-active' : ''}`}
                    style={{ borderTopColor: stage.accent }}
                  >
                    <div className="sp-botanical-head">
                      <span className="sp-botanical-step" style={{ color: stage.accent }}>
                        STAGE 0{idx + 1}
                      </span>
                      {isActive && <span className="sp-active-tag">ACTIVE IN 3D</span>}
                    </div>
                    <BotanicalStageSvg stageIndex={idx} />
                    <h3 className="sp-botanical-title">{stage.title}</h3>
                    <div className="sp-botanical-windows">
                      <span>{stage.demoWindow}</span>
                      <span>{stage.fieldWindow}</span>
                    </div>
                    <p className="sp-botanical-desc">{stage.caption}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 4 – SMARTPOLY SENSOR VISUALISATION */}
        <section className="sp-section" id="sensor-visualisation">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">04 · REAL-TIME MONITORING CONSOLE</span>
                <h2 className="sp-h2">SMARTPOLY Sensor Visualisation</h2>
              </div>
              <span
                className={`sp-pill-badge ${
                  connectionState === 'disconnected'
                    ? 'is-coral'
                    : isHardware
                      ? 'is-emerald'
                      : 'is-amber'
                }`}
              >
                {connectionState === 'disconnected'
                  ? 'CONNECTION LOST'
                  : isHardware
                    ? 'ESP32 HARDWARE · MEASURED DATA'
                    : 'SIMULATED DATA · NOT FIELD MEASUREMENTS'}
              </span>
            </div>

            {/* Live KPI Strip — Distinct Semantic Colours per Parameter */}
            <div className="sp-kpi-ribbon">
              <div className="sp-kpi-tile is-green">
                <span className="sp-kpi-kicker">SOIL MOISTURE</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
                  <span className="sp-kpi-unit">%</span>
                </div>
                <span className="sp-kpi-status">Monitoring Only · 20–80% sim</span>
              </div>

              <div className="sp-kpi-tile is-coral">
                <span className="sp-kpi-kicker">TEMPERATURE (SHT31)</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
                  <span className="sp-kpi-unit">°C</span>
                </div>
                <span className="sp-kpi-status">Fan Trigger ≥ 32 °C / ≤ 28 °C</span>
              </div>

              <div className="sp-kpi-tile is-blue">
                <span className="sp-kpi-kicker">AIR HUMIDITY (SHT31)</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
                  <span className="sp-kpi-unit">%</span>
                </div>
                <span className="sp-kpi-status">Monitoring Only · 45–85% sim</span>
              </div>

              <div className="sp-kpi-tile is-amber">
                <span className="sp-kpi-kicker">LIGHT INTENSITY (BH1750)</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? Math.round(sensorData.light_intensity) : '--'}
                  <span className="sp-kpi-unit">lux</span>
                </div>
                <span className="sp-kpi-status">Monitoring Only · 500–3000 lux</span>
              </div>
            </div>

            {/* SHT31 Full-Width Dual Temperature (Coral) & Humidity (Sky Blue) Panel */}
            <div className="sp-panel sp-sht-panel">
              <div className="sp-panel-head">
                <div>
                  <h3 className="sp-h3">SHT31 Temperature &amp; Relative Humidity</h3>
                  <span className="sp-panel-meta">
                    Temperature controls exhaust fan hysteresis · Humidity is monitored continuously
                  </span>
                </div>
                <span className="sp-badge-tone is-coral">TEMP: AUTO FAN · RH: MONITOR</span>
              </div>

              <div className="sp-sht-grid">
                <div className="sp-sht-col">
                  <div className="sp-sht-gauge-row">
                    <ArcGauge
                      label="Temperature"
                      value={sensorData?.temperature}
                      unit="°C"
                      min={20}
                      max={42}
                      decimals={2}
                      color="#E84B87"
                      colorEnd="#E6A23C"
                      markers={[
                        { value: 28, short: '28°', label: '28°C OFF', color: '#3985E8' },
                        { value: 32, short: '32°', label: '32°C ON', color: '#E84B87' },
                      ]}
                      hasData={hasLiveSensor}
                      tooltipText="Triggers exhaust fan ON at ≥ 32 °C and OFF at ≤ 28 °C."
                    />
                    <div className="sp-sht-big">
                      <span className="sp-sht-label" style={{ color: '#E84B87' }}>TEMPERATURE</span>
                      <span className="sp-sht-num">
                        {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
                        <small>°C</small>
                      </span>
                      <span className="sp-sht-tag">Hysteresis Controlled</span>
                    </div>
                  </div>
                  <HistoryLineChart
                    data={sensorHistory}
                    dataKey="temperature"
                    unit="°C"
                    title="TEMPERATURE TREND (°C)"
                    minY={22}
                    maxY={40}
                    color="#E84B87"
                    thresholds={[
                      { value: 32, label: '32°C ON', color: '#16A66A' },
                      { value: 28, label: '28°C OFF', color: '#3985E8' },
                    ]}
                    connectionState={connectionState}
                    height={180}
                  />
                </div>

                <div className="sp-sht-col">
                  <div className="sp-sht-gauge-row">
                    <ArcGauge
                      label="Air Humidity"
                      value={sensorData?.humidity}
                      unit="%"
                      min={30}
                      max={100}
                      decimals={1}
                      color="#3985E8"
                      colorEnd="#62A3F5"
                      hasData={hasLiveSensor}
                      tooltipText="Relative humidity (45–85 % simulated); monitoring only."
                    />
                    <div className="sp-sht-big">
                      <span className="sp-sht-label" style={{ color: '#3985E8' }}>AIR HUMIDITY</span>
                      <span className="sp-sht-num">
                        {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
                        <small>%</small>
                      </span>
                      <span className="sp-sht-tag">Monitoring Only</span>
                    </div>
                  </div>
                  <HistoryLineChart
                    data={sensorHistory}
                    dataKey="humidity"
                    unit="%"
                    title="AIR HUMIDITY TREND (%)"
                    minY={35}
                    maxY={95}
                    color="#3985E8"
                    connectionState={connectionState}
                    height={180}
                  />
                </div>
              </div>
            </div>

            {/* Soil Moisture (Green) + BH1750 Light (Amber) + Exhaust Fan (Emerald) */}
            <div className="sp-sensor-trio">
              <div className="sp-panel sp-sensor-card">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Soil Moisture Probe</h3>
                  <span className="sp-badge-tone is-green">MONITORING ONLY</span>
                </div>
                <div className="sp-soil-top">
                  <MoistureColumnGauge value={sensorData?.soil_moisture} hasData={hasLiveSensor} />
                  <div>
                    <div className="sp-big-val" style={{ color: '#237A45' }}>
                      {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
                      <span>%</span>
                    </div>
                    <p className="sp-card-note">
                      Simulated bed moisture (20–80%). Observed without pump actuation.
                    </p>
                  </div>
                </div>
                <HistoryLineChart
                  data={sensorHistory}
                  dataKey="soil_moisture"
                  unit="%"
                  title="SOIL MOISTURE TREND (%)"
                  minY={0}
                  maxY={100}
                  color="#237A45"
                  connectionState={connectionState}
                  height={165}
                />
              </div>

              <div className="sp-panel sp-sensor-card">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">BH1750 Light Sensor</h3>
                  <span className="sp-badge-tone is-amber">MONITORING ONLY</span>
                </div>
                <div className="sp-light-top">
                  <div className="sp-big-val" style={{ color: '#E6A23C' }}>
                    {hasLiveSensor ? Math.round(sensorData.light_intensity) : '--'}
                    <span>lux</span>
                  </div>
                  <LightSpectrumBar value={sensorData?.light_intensity} hasData={hasLiveSensor} />
                </div>
                <HistoryLineChart
                  data={sensorHistory}
                  dataKey="light_intensity"
                  unit="lux"
                  title="LIGHT INTENSITY TREND (LUX)"
                  minY={0}
                  maxY={3500}
                  color="#E6A23C"
                  connectionState={connectionState}
                  height={165}
                />
              </div>

              <div className="sp-panel sp-sensor-card">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Exhaust Fan Automation</h3>
                  <span className={`sp-badge-tone ${hasLiveSensor && fanStatus === 'ON' ? 'is-emerald' : ''}`}>
                    {hasLiveSensor ? fanStatus : 'OFF'}
                  </span>
                </div>
                <FanSchematicVisual
                  fanStatus={hasLiveSensor ? fanStatus : 'OFF'}
                  temperature={sensorData?.temperature}
                  fanControlActive={fanControlActive}
                />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5 – SMARTPOLY AUTOMATION */}
        <section className="sp-section" id="smartpoly-automation">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">05 · HYSTERESIS STATE MACHINE (receiver.py)</span>
                <h2 className="sp-h2">SMARTPOLY Automation Logic</h2>
              </div>
              <span className="sp-pill-badge is-amber">
                Prototype Control Thresholds · Not Universal Tulsi Limits
              </span>
            </div>

            <HysteresisStateDiagram
              liveTemp={sensorData?.temperature}
              liveFanStatus={fanStatus}
              fanControlActive={fanControlActive}
              connectionState={connectionState}
            />

            <div className="sp-param-strip">
              <div className="sp-param-pill is-coral">
                <strong>Temperature</strong>
                <span>≥ 32 °C → Fan ON · ≤ 28 °C → Fan OFF · 28–32 °C → Hold (after 60 s)</span>
              </div>
              <div className="sp-param-pill is-blue">
                <strong>Air Humidity</strong>
                <span>Monitored Parameter (No humidifier actuation threshold)</span>
              </div>
              <div className="sp-param-pill is-green">
                <strong>Soil Moisture</strong>
                <span>Monitored Parameter (Alerts in Streamlit UI only)</span>
              </div>
              <div className="sp-param-pill is-amber">
                <strong>Light Intensity</strong>
                <span>Monitored Parameter (No supplemental lighting rule)</span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6 – FARMER ECONOMICS (Read-Only Sample Reference Data) */}
        <section className="sp-section" id="farmer-economics">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">06 · SAMPLE REVENUE &amp; EXPENSE BENCHMARK</span>
                <h2 className="sp-h2">Cultivation Economics</h2>
              </div>
              <span className="sp-pill-badge is-amber">
                Sample Historical Data (TNAU 1-Acre Case) · Not Guaranteed Income
              </span>
            </div>

            <div className="sp-econ-grid">
              <div className="sp-panel sp-econ-left">
                <div className="sp-panel-head">
                  <div>
                    <h3 className="sp-h3">Sample 1-Acre Tulsi Economics</h3>
                    <span className="sp-panel-meta">Published historical TNAU reference figures</span>
                  </div>
                  <span className="sp-badge-tone is-amber">SAMPLE DATA</span>
                </div>

                <div className="sp-econ-kpis">
                  <div className="sp-econ-kpi is-green">
                    <span className="sp-econ-lbl">GROSS REVENUE</span>
                    <span className="sp-econ-num">₹90,000</span>
                    <span className="sp-econ-sub">15,000 kg × ₹6 / kg</span>
                  </div>

                  <div className="sp-econ-kpi is-coral">
                    <span className="sp-econ-lbl">CULTIVATION EXPENSES</span>
                    <span className="sp-econ-num">₹5,425</span>
                    <span className="sp-econ-sub">Reported annual expenses</span>
                  </div>

                  <div className="sp-econ-kpi is-emerald">
                    <span className="sp-econ-lbl">REPORTED NET INCOME</span>
                    <span className="sp-econ-num">₹84,575</span>
                    <span className="sp-econ-sub">15,000 kg / acre / year</span>
                  </div>
                </div>

                <div className="sp-sample-ledger">
                  <div className="sp-sample-row">
                    <span>Cultivation Area</span>
                    <strong>1 acre</strong>
                  </div>
                  <div className="sp-sample-row">
                    <span>Average Field Yield (TNAU Reference)</span>
                    <strong>10,000 – 20,000 kg / ha / year</strong>
                  </div>
                  <div className="sp-sample-row">
                    <span>Sample Fresh Leaf Yield (1-Acre Case)</span>
                    <strong>15,000 kg / year</strong>
                  </div>
                  <div className="sp-sample-row">
                    <span>Historical Selling Price</span>
                    <strong>₹6 / kg</strong>
                  </div>
                  <div className="sp-sample-row">
                    <span>First &amp; Subsequent Harvests</span>
                    <strong>~90 days · Every ~65–75 days</strong>
                  </div>
                </div>

                <div className="sp-historical-banner">
                  <strong>Historical Reference Only:</strong> Values reflect a documented TNAU
                  1-acre case record for educational context and do not guarantee current prices or
                  commercial greenhouse profit.
                </div>
              </div>

              <div className="sp-panel sp-econ-right">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Revenue vs Expenses Bar Chart</h3>
                  <span className="sp-badge-tone is-green">TNAU 1-ACRE SAMPLE</span>
                </div>

                <RevenueBarChart
                  grossRevenue={90000}
                  expenses={5425}
                  netProfit={84575}
                  showHistoricalOverlay={false}
                />

                <p className="sp-econ-note">
                  Monitoring and ventilation automation may support better-informed cultivation
                  decisions, but SMARTPOLY does not automatically increase crop yield or profit.
                  Actual outcomes depend on weather, field management, buyer pricing, and trials.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 7 – AGRICULTURAL SOURCES */}
        <footer className="sp-section sp-footer" id="agricultural-sources">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">07 · PRIMARY REFERENCES &amp; PROVENANCE</span>
                <h2 className="sp-h2">Agricultural Sources</h2>
              </div>
            </div>

            <div className="sp-panel sp-table-panel">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>INSTITUTION</th>
                    <th>PUBLICATION / REFERENCE TITLE</th>
                    <th>RELEVANT INFORMATION USED</th>
                    <th>SOURCE LINK</th>
                  </tr>
                </thead>
                <tbody>
                  {AGRICULTURAL_SOURCES.map((src) => (
                    <tr key={src.url}>
                      <td className="sp-td-key">{src.institution}</td>
                      <td>{src.title}</td>
                      <td>{src.used}</td>
                      <td>
                        <a href={src.url} target="_blank" rel="noreferrer" className="sp-link">
                          {src.urlLabel} ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="sp-provenance">
              <span><strong>Agronomic Data:</strong> TNAU &amp; ICAR guidelines</span>
              <span><strong>Historical Case:</strong> TNAU 1-acre record (non-guaranteed)</span>
              <span><strong>Control Rules:</strong> receiver.py ≥32°C / ≤28°C hysteresis</span>
              <span><strong>Simulated Data:</strong> 2 s sensors &amp; 15-min plant growth</span>
              <span><strong>Projected Estimates:</strong> Editable revenue calculator</span>
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}
