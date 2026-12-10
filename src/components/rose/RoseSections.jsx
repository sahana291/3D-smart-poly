import React, { useEffect, useState } from 'react';
import {
  ArcGauge,
  FanSchematicVisual,
  HistoryLineChart,
  LightSpectrumBar,
  MoistureColumnGauge,
} from '../visuals/TelemetryCharts';
import {
  HealthyVsHeatStressedSvg,
  RoseEconomicsChart,
  RoseGrowthSimulatorVisual,
  RoseTemperatureComparisonChart,
} from './RoseVisuals';

const ROSE_SECTIONS = [
  { id: 'rose-sensors', label: '01 · Live Sensors' },
  { id: 'rose-tn-challenge', label: '02 · Tamil Nadu Challenge' },
  { id: 'rose-comparison', label: '03 · Farming vs SMARTPOLY' },
  { id: 'rose-benefits', label: '04 · How SMARTPOLY Helps' },
  { id: 'rose-growth-sim', label: '05 · Growth Sim' },
  { id: 'rose-economics', label: '06 · Economics' },
  { id: 'rose-sources', label: '07 · Sources' },
];

const SEASONAL_TIMELINE = [
  {
    season: 'OCT – NOV',
    label: 'Pruning & Monsoon Onset',
    tempBand: 'Cooler / Moderate',
    accent: '#16A66A',
    note: 'Traditional plains pruning around October; flowering begins ~45 days later.',
  },
  {
    season: 'DEC – FEB',
    label: 'Coolest Growing Window',
    tempBand: 'Favourable Night Coolness',
    accent: '#237A45',
    note: 'Lower night temperatures support firmer buds, longer stems, and fuller petal colour.',
  },
  {
    season: 'MAR – JUN',
    label: 'Plains Peak Summer',
    tempBand: '> 35 °C Daytime Stress',
    accent: '#E84B87',
    note: 'High plains heat raises risk of bud drop, faded petals, shorter stems, and water stress.',
  },
  {
    season: 'JUL – SEP',
    label: 'SW Monsoon & Humidity',
    tempBand: 'Warm + Variable Rain',
    accent: '#3985E8',
    note: 'High moisture and dew elevate fungal/pest vigilance (e.g. black spot, mildew).',
  },
];

const ROSE_COMPARISON_ROWS = [
  {
    param: 'Temperature Exposure',
    trad: 'Direct outdoor exposure to >35 °C plains heat',
    tradBadge: 'Unbuffered',
    sp: 'Continuous SHT31 logging (°C) + threshold tracking',
    spBadge: 'Tracked (Coral)',
    tone: 'coral',
  },
  {
    param: 'Air Humidity',
    trad: 'Unlogged ambient moisture & dew fluctuations',
    tradBadge: 'Unlogged',
    sp: 'Continuous SHT31 relative humidity logging (%)',
    spBadge: 'Monitored (Blue)',
    tone: 'blue',
  },
  {
    param: 'Soil Moisture Checks',
    trad: 'Manual hand-feel & periodic irrigation rounds',
    tradBadge: 'Manual',
    sp: 'Continuous substrate probe telemetry (20–80% sim)',
    spBadge: 'Monitored (Green)',
    tone: 'green',
  },
  {
    param: 'Light Intensity',
    trad: 'Visual judgment of cloud cover and shading',
    tradBadge: 'Visual',
    sp: 'BH1750 canopy illuminance logging (lux)',
    spBadge: 'Monitored (Amber)',
    tone: 'amber',
  },
  {
    param: 'Ventilation Response',
    trad: 'Passive natural wind only',
    tradBadge: 'Passive',
    sp: 'Automatic exhaust fan hysteresis (≥32°C ON / ≤28°C OFF)',
    spBadge: 'Automated (Emerald)',
    tone: 'emerald',
  },
  {
    param: 'Historical Records',
    trad: 'Limited continuous environmental recording',
    tradBadge: 'Sparse',
    sp: 'Persistent SQLite time-series + FastAPI history',
    spBadge: 'SQLite History',
    tone: 'green',
  },
  {
    param: 'Remote Visibility',
    trad: 'Physical inspection required on plot',
    tradBadge: 'On-Site',
    sp: 'Live 3D Digital Twin + Telemetry Dashboard',
    spBadge: 'Digital Twin',
    tone: 'blue',
  },
];

const ROSE_BENEFITS = [
  'Early awareness of high-temperature conditions (>32 °C)',
  'Better visibility of soil moisture between watering cycles',
  'Continuous relative humidity tracking for fungal vigilance',
  'Canopy light monitoring in lux for shading decisions',
  'Automated exhaust ventilation via temperature hysteresis',
  'Timestamped historical records for seasonal comparison',
  'Data-supported irrigation & crop management timing',
  'Reusable monitoring & Digital Twin platform across crops',
];

const ROSE_SOURCES = [
  {
    institution: 'Tamil Nadu Agricultural University (TNAU)',
    title: 'Agritech Portal — Floriculture :: Rose Cultivation',
    used: '15–26 °C / 25–30 °C temperature guidance, ≥6 h sunlight, sandy loam pH 6.0–7.0, plains varieties (Edward, Andra Red, Button Rose), Oct pruning, and 10 lakh flowers/ha/yr loose rose benchmark.',
    url: 'https://agritech.tnau.ac.in/horticulture/horti_flower_crops_rose.html',
    label: 'agritech.tnau.ac.in/.../rose',
  },
  {
    institution: 'National Horticulture Board (NHB), Govt. of India',
    title: 'Cost Norms for Protected Cultivation (NVPH Dutch Rose)',
    used: 'Indicative 1-acre NVPH structure norm (₹844/sq.m ≈ ₹33.76L) and planting material norm (₹426/sq.m ≈ ₹17.04L), India (2023–24 cost-norm reference).',
    url: 'https://nhb.gov.in/',
    label: 'nhb.gov.in',
  },
  {
    institution: 'ICAR – Indian Institute of Horticultural Research (IIHR)',
    title: 'Protected & Open-Field Floriculture Research (Arka Varieties)',
    used: 'Heat-stress flower quality effects, stem length grading, and humidity-disease pressure considerations.',
    url: 'https://www.iihr.res.in/',
    label: 'iihr.res.in',
  },
];

const SAMPLE_ROSE_ECONOMICS = {
  openField: {
    setup: 150000,
    opex: 120000,
    yieldLabel: '4,00,000 loose flowers / yr',
    priceLabel: '₹1.00 / flower (indicative)',
    gross: 400000,
    net: 280000,
  },
  polyhouse: {
    setup: 5080000,
    opex: 550000,
    yieldLabel: '4,80,000 cut stems / yr',
    priceLabel: '₹4.50 / stem (indicative)',
    gross: 2160000,
    net: 1610000,
  },
};

export default function RoseSections({ telemetry }) {
  const {
    connectionState = 'connecting',
    sensorData = null,
    sensorHistory = [],
    systemStatus = null,
    fanStatus = 'OFF',
  } = telemetry || {};

  const [activeSec, setActiveSec] = useState('rose-sensors');

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target?.id) setActiveSec(visible.target.id);
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: 0.05 }
    );

    ROSE_SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const hasLiveSensor = connectionState === 'connected' && Boolean(sensorData);
  const dataMode = systemStatus?.mode || sensorData?.mode || 'SIMULATION';
  const isHardware = dataMode === 'HARDWARE';
  const fanControlActive = Boolean(sensorData?.fan_control_active ?? systemStatus?.fan_control_active);

  return (
    <>
      <nav className="sp-jumpbar" aria-label="SMARTPOLY Rose Sections Navigation">
        <div className="sp-jumpbar-links">
          {ROSE_SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={`sp-jumpbar-link ${activeSec === sec.id ? 'is-current' : ''}`}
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
            ↑ Rose 3D Twin
          </a>
        </div>
      </nav>

      <main className="sp-workspace">
        {/* SECTION 2: ROSE ENVIRONMENT MONITORING DASHBOARD */}
        <section className="sp-section" id="rose-sensors">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">01 · SHARED SMARTPOLY SENSOR TELEMETRY</span>
                <h2 className="sp-h2">Rose Environment Monitoring Dashboard</h2>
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
                    : 'SIMULATED DATA · REUSING SMARTPOLY SQLITE BACKEND'}
              </span>
            </div>

            <div className="sp-kpi-ribbon">
              <div className="sp-kpi-tile is-coral">
                <span className="sp-kpi-kicker">TEMPERATURE (SHT31)</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
                  <span className="sp-kpi-unit">°C</span>
                </div>
                <span className="sp-kpi-status">Rose Optimum Ref: 15–25 °C</span>
              </div>

              <div className="sp-kpi-tile is-blue">
                <span className="sp-kpi-kicker">AIR HUMIDITY (SHT31)</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
                  <span className="sp-kpi-unit">%</span>
                </div>
                <span className="sp-kpi-status">Monitoring Only · 45–85% sim</span>
              </div>

              <div className="sp-kpi-tile is-green">
                <span className="sp-kpi-kicker">SOIL MOISTURE</span>
                <div className="sp-kpi-val">
                  {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
                  <span className="sp-kpi-unit">%</span>
                </div>
                <span className="sp-kpi-status">Monitoring Only · 20–80% sim</span>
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

            {/* SHT31 Temperature & Humidity History */}
            <div className="sp-panel sp-sht-panel">
              <div className="sp-panel-head">
                <div>
                  <h3 className="sp-h3">Temperature &amp; Humidity Trends</h3>
                  <span className="sp-panel-meta">Live 2-second readings from SQLite (/api/sensors/history)</span>
                </div>
                <span className="sp-badge-tone is-emerald">
                  EXHAUST FAN: {hasLiveSensor ? fanStatus : 'OFF'}
                </span>
              </div>

              <div className="sp-sht-grid">
                <div className="sp-sht-col">
                  <div className="sp-sht-gauge-row">
                    <ArcGauge
                      label="Temperature"
                      value={sensorData?.temperature}
                      unit="°C"
                      min={15}
                      max={42}
                      decimals={2}
                      color="#E84B87"
                      colorEnd="#E6A23C"
                      markers={[
                        { value: 25, short: '25°', label: '25°C Rose Max', color: '#16A66A' },
                        { value: 32, short: '32°', label: '32°C Fan ON', color: '#E84B87' },
                      ]}
                      hasData={hasLiveSensor}
                      tooltipText="Rose optimum ~15–25°C; SMARTPOLY fan activates at ≥32°C."
                    />
                    <div className="sp-sht-big">
                      <span className="sp-sht-label" style={{ color: '#E84B87' }}>ENCLOSURE TEMP</span>
                      <span className="sp-sht-num">
                        {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
                        <small>°C</small>
                      </span>
                      <span className="sp-sht-tag">
                        {hasLiveSensor && sensorData.temperature > 25 ? 'Above 25°C Rose Optimum' : 'Within Moderate Band'}
                      </span>
                    </div>
                  </div>
                  <HistoryLineChart
                    data={sensorHistory}
                    dataKey="temperature"
                    unit="°C"
                    title="TEMPERATURE TREND (°C)"
                    minY={20}
                    maxY={40}
                    color="#E84B87"
                    thresholds={[
                      { value: 32, label: '32°C FAN ON', color: '#16A66A' },
                      { value: 25, label: '25°C ROSE REF', color: '#3985E8' },
                    ]}
                    connectionState={connectionState}
                    height={175}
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
                      tooltipText="Relative humidity monitoring only (45–85% simulated)."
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
                    height={175}
                  />
                </div>
              </div>
            </div>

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
                    <p className="sp-card-note">Well-drained moisture prevents root &amp; bud stress.</p>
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
                  height={160}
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
                  height={160}
                />
              </div>

              <div className="sp-panel sp-sensor-card">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Exhaust Fan Status</h3>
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

        {/* SECTION 3: WHY ROSES ARE CHALLENGING IN TAMIL NADU */}
        <section className="sp-section" id="rose-tn-challenge">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">02 · COOL-CLIMATE VARIETY STRESS IN HOT PLAINS</span>
                <h2 className="sp-h2">Why Roses Are Challenging in Tamil Nadu</h2>
              </div>
              <span className="sp-pill-badge">
                Suitability Depends on Variety, Location &amp; Management
              </span>
            </div>

            <div className="rp-challenge-split">
              <div className="sp-panel">
                <RoseTemperatureComparisonChart
                  liveTemp={sensorData?.temperature}
                  hasLiveSensor={hasLiveSensor}
                />
              </div>

              <div className="sp-panel">
                <div className="sp-panel-head">
                  <div>
                    <h3 className="sp-h3">Healthy vs Heat-Stressed Rose Morphology</h3>
                    <span className="sp-panel-meta">
                      Plains-adapted loose roses (e.g., Edward Rose) tolerate warmer regions better than cool-climate cut roses
                    </span>
                  </div>
                </div>
                <HealthyVsHeatStressedSvg />
              </div>
            </div>

            {/* Seasonal Timeline in Tamil Nadu */}
            <div className="sp-panel">
              <div className="sp-panel-head">
                <h3 className="sp-h3">Tamil Nadu Seasonal Rose Calendar</h3>
                <span className="sp-panel-meta">Cooler winter window vs &gt;35 °C plains summer challenge</span>
              </div>
              <div className="rp-season-grid">
                {SEASONAL_TIMELINE.map((item) => (
                  <div
                    key={item.season}
                    className="rp-season-card"
                    style={{ borderTopColor: item.accent }}
                  >
                    <span className="rp-season-months" style={{ color: item.accent }}>
                      {item.season}
                    </span>
                    <div className="rp-season-title">{item.label}</div>
                    <div className="rp-season-band">{item.tempBand}</div>
                    <p className="rp-season-note">{item.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: TRADITIONAL FARMING VS SMARTPOLY */}
        <section className="sp-section" id="rose-comparison">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">03 · OPEN-FIELD VS DIGITAL TWIN MONITORING</span>
                <h2 className="sp-h2">Traditional Rose Farming vs SMARTPOLY</h2>
              </div>
              <span className="sp-pill-badge is-coral">
                Exhaust Fan Provides Ventilation — Not Refrigeration
              </span>
            </div>

            <div className="sp-panel sp-table-panel">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>CONDITION / CAPABILITY</th>
                    <th>TRADITIONAL OPEN-FIELD ROSE</th>
                    <th>SMARTPOLY MONITORED CULTIVATION</th>
                  </tr>
                </thead>
                <tbody>
                  {ROSE_COMPARISON_ROWS.map((row) => (
                    <tr key={row.param}>
                      <td className="sp-td-key">{row.param}</td>
                      <td>
                        <span className="sp-matrix-cell">
                          <span className="sp-badge-muted">{row.tradBadge}</span>
                          <span>{row.trad}</span>
                        </span>
                      </td>
                      <td>
                        <span className="sp-matrix-cell">
                          <span className={`sp-badge-tone is-${row.tone}`}>{row.spBadge}</span>
                          <span>{row.sp}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rp-honesty-note">
              <strong>Engineering Boundary:</strong> SMARTPOLY&apos;s exhaust fan exchanges enclosed air
              when temperature exceeds 32 °C—it does <strong>not</strong> actively chill air down to a
              constant 15–25 °C during &gt;35 °C plains afternoons. Cooling pads or fogging would be
              required for active evaporative cooling.
            </div>
          </div>
        </section>

        {/* SECTION 5: HOW SMARTPOLY HELPS ROSE CULTIVATION */}
        <section className="sp-section" id="rose-benefits">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">04 · DECISION SUPPORT &amp; PLATFORM REUSABILITY</span>
                <h2 className="sp-h2">How SMARTPOLY Helps Rose Cultivation</h2>
              </div>
              <span className="sp-pill-badge is-emerald">
                Reusable Multi-Crop Monitoring Architecture
              </span>
            </div>

            {/* Workflow */}
            <div className="sp-panel sp-flows">
              <div className="sp-flow-row">
                <span className="sp-flow-label is-emerald">PIPELINE</span>
                <div className="sp-flow-chain">
                  <span className="sp-flow-chip is-amber">Environmental changes</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-green">Sensor readings</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-blue">Backend processing</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-emerald">Fan automation</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-green">Digital Twin visualisation</span>
                  <span className="sp-flow-arr">→</span>
                  <span className="sp-flow-chip is-end-green">Farmer decision</span>
                </div>
              </div>
            </div>

            <div className="rp-benefits-grid">
              {ROSE_BENEFITS.map((b, i) => (
                <div key={b} className="rp-benefit-item">
                  <span className="rp-benefit-num">0{i + 1}</span>
                  <span>{b}</span>
                </div>
              ))}
            </div>

            <div className="rp-scope-split">
              <div className="sp-panel">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Existing Implemented Features</h3>
                  <span className="sp-badge-tone is-emerald">LIVE NOW</span>
                </div>
                <ul className="rp-clean-list">
                  <li>SHT31 Temp/Humidity, Soil Moisture &amp; BH1750 Light monitoring</li>
                  <li>Automatic exhaust fan hysteresis (≥32 °C ON / ≤28 °C OFF)</li>
                  <li>Persistent SQLite historical records &amp; FastAPI endpoints</li>
                  <li>Dual-crop 3D Digital Twin (Tulsi &amp; Rose) with live fan blades</li>
                </ul>
              </div>

              <div className="sp-panel">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Future Cooling &amp; Control Roadmap</h3>
                  <span className="sp-badge-tone is-amber">FUTURE POSSIBILITIES</span>
                </div>
                <ul className="rp-clean-list">
                  <li>Evaporative cooling pads for active plains temperature reduction</li>
                  <li>Automated fogging &amp; misting nozzles tied to humidity targets</li>
                  <li>Solenoid drip irrigation driven by soil moisture thresholds</li>
                  <li>Multi-zone microclimate control for commercial rose polyhouses</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: ROSE GROWTH SIMULATION */}
        <section className="sp-section" id="rose-growth-sim">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">05 · FAVOURABLE VS EXCESSIVE HEAT SCENARIOS</span>
                <h2 className="sp-h2">Rose Growth Simulation</h2>
              </div>
            </div>

            <RoseGrowthSimulatorVisual />
          </div>
        </section>

        {/* SECTION 7: FARMER ECONOMICS (Read-Only Sample Reference Comparison) */}
        <section className="sp-section" id="rose-economics">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">06 · INDICATIVE 1-ACRE SAMPLE COMPARISON (OPEN FIELD VS POLYHOUSE)</span>
                <h2 className="sp-h2">Cultivation Economics</h2>
              </div>
              <span className="sp-pill-badge is-amber">
                Indicative Sample Data Only · Not Commercial Prototype Yield
              </span>
            </div>

            <div className="sp-econ-grid">
              <div className="sp-panel sp-econ-left">
                <div className="sp-panel-head">
                  <div>
                    <h3 className="sp-h3">1-Acre Sample Reference Figures</h3>
                    <span className="sp-panel-meta">Sources: TNAU (Open Field) &amp; NHB 2023–24 Cost Norms (India)</span>
                  </div>
                  <span className="sp-badge-tone is-amber">SAMPLE DATA</span>
                </div>

                <div className="rp-econ-compare-kpis">
                  <div className="rp-econ-col-kpi is-blue">
                    <span className="sp-econ-lbl">OPEN-FIELD EST. ANNUAL NET</span>
                    <span className="sp-econ-num">₹2.80 L</span>
                    <span className="sp-econ-sub">Setup ₹1.50 L · Gross ₹4.00 L</span>
                  </div>
                  <div className="rp-econ-col-kpi is-emerald">
                    <span className="sp-econ-lbl">POLYHOUSE EST. ANNUAL NET</span>
                    <span className="sp-econ-num">₹16.10 L</span>
                    <span className="sp-econ-sub">Setup ₹50.80 L · Gross ₹21.60 L</span>
                  </div>
                </div>

                <div className="rp-dual-inputs">
                  <div className="rp-input-col">
                    <div className="rp-col-title is-blue">Open-Field Loose Rose (1 Acre)</div>
                    <div className="sp-sample-ledger">
                      <div className="sp-sample-row">
                        <span>Initial Setup Cost</span>
                        <strong>₹1,50,000</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Annual Operating Cost</span>
                        <strong>₹1,20,000</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Sample Annual Yield</span>
                        <strong>{SAMPLE_ROSE_ECONOMICS.openField.yieldLabel}</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Indicative Price</span>
                        <strong>{SAMPLE_ROSE_ECONOMICS.openField.priceLabel}</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Gross / Net Annual</span>
                        <strong>₹4,00,000 / ₹2,80,000</strong>
                      </div>
                    </div>
                  </div>

                  <div className="rp-input-col">
                    <div className="rp-col-title is-emerald">Protected Polyhouse Cut Rose (1 Acre)</div>
                    <div className="sp-sample-ledger">
                      <div className="sp-sample-row">
                        <span>Initial Setup (NHB Norm)</span>
                        <strong>₹50,80,000</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Annual Operating Cost</span>
                        <strong>₹5,50,000</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Sample Annual Yield</span>
                        <strong>{SAMPLE_ROSE_ECONOMICS.polyhouse.yieldLabel}</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Indicative Price</span>
                        <strong>{SAMPLE_ROSE_ECONOMICS.polyhouse.priceLabel}</strong>
                      </div>
                      <div className="sp-sample-row">
                        <span>Gross / Net Annual</span>
                        <strong>₹21,60,000 / ₹16,10,000</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="sp-panel sp-econ-right">
                <RoseEconomicsChart
                  openField={SAMPLE_ROSE_ECONOMICS.openField}
                  polyhouse={SAMPLE_ROSE_ECONOMICS.polyhouse}
                />
                <div className="sp-historical-banner">
                  <strong>Source &amp; Assumption Scope (India, 2023–24 Indicative Norms):</strong>{' '}
                  Polyhouse baseline reflects NHB NVPH structure (₹844/sq.m) + planting norm (₹426/sq.m)
                  for 4,000 sq.m (~1 acre); Open-field reflects TNAU loose-flower yield (~10 lakh/ha ≈ 4
                  lakh/acre). Figures exclude loan interest/depreciation and subsidies, vary by
                  seasonal price, and do not imply the miniature 60×40 cm SMARTPOLY prototype produces
                  commercial yields.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 8: SOURCES */}
        <footer className="sp-section sp-footer" id="rose-sources">
          <div className="sp-container">
            <div className="sp-section-head">
              <div>
                <span className="sp-eyebrow">07 · VERIFIED AGRICULTURAL REFERENCES</span>
                <h2 className="sp-h2">Sources &amp; Research Provenance</h2>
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
                  {ROSE_SOURCES.map((src) => (
                    <tr key={src.url}>
                      <td className="sp-td-key">{src.institution}</td>
                      <td>{src.title}</td>
                      <td>{src.used}</td>
                      <td>
                        <a href={src.url} target="_blank" rel="noreferrer" className="sp-link">
                          {src.label} ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="sp-provenance">
              <span><strong>Verified Agronomic Data:</strong> TNAU, ICAR-IIHR &amp; NHB publications</span>
              <span><strong>Illustrative Simulation:</strong> 5-stage rose heat-stress comparison</span>
              <span><strong>Programmed Thresholds:</strong> receiver.py ≥32°C / ≤28°C exhaust fan hysteresis</span>
              <span><strong>Telemetry Feed:</strong> 2 s SQLite sensor stream shared across Digital Twins</span>
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}
