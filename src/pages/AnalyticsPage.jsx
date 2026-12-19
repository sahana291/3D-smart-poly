import React from 'react';
import AdminResetControl from '../components/AdminResetControl';
import {
  ArcGauge,
  BotanicalStageSvg,
  FanSchematicVisual,
  HistoryLineChart,
  LightSpectrumBar,
  MoistureColumnGauge,
} from '../components/visuals/TelemetryCharts';
import {
  HealthyVsHeatStressedSvg,
  RoseGrowthSimulatorVisual,
  RoseTemperatureComparisonChart,
} from '../components/rose/RoseVisuals';

const TULSI_STAGES = [
  { key: 'seedling', title: 'Seedling', matchStages: [1], demoWindow: '0–3 min', fieldWindow: 'Wks 1–2', accent: '#A5C94A' },
  { key: 'early', title: 'Early Vegetative', matchStages: [2], demoWindow: '3–6 min', fieldWindow: 'Wks 3–5', accent: '#16A66A' },
  { key: 'established', title: 'Established', matchStages: [3, 4], demoWindow: '6–12 min', fieldWindow: 'Wks 6–11', accent: '#22864B' },
  { key: 'harvest', title: 'Harvest Stage', matchStages: [5], demoWindow: '12–15 min', fieldWindow: '~90 days', accent: '#E6A23C' },
];

const GROWING_REQUIREMENTS = [
  { label: 'Temperature', spec: 'Warm Tropical', fillPct: 78, color: '#E84B87' },
  { label: 'Soil Moisture', spec: 'Well-Drained Moist', fillPct: 62, color: '#22864B' },
  { label: 'Sunlight (BH1750)', spec: 'Full Daylight', fillPct: 86, color: '#E6A23C' },
  { label: 'Humidity', spec: 'Balanced Airflow', fillPct: 64, color: '#3985E8' },
];

const COMPARISON_MATRIX = [
  {
    param: 'Soil Moisture',
    traditional: 'Checking soil by hand',
    smartpoly: 'Automatically monitors soil moisture',
  },
  {
    param: 'Temperature',
    traditional: 'Estimating temperature',
    smartpoly: 'Measures temperature using sensors',
  },
  {
    param: 'Humidity',
    traditional: 'No continuous monitoring',
    smartpoly: 'Continuously monitors air humidity',
  },
  {
    param: 'Light',
    traditional: 'Checking sunlight visually',
    smartpoly: 'Measures light intensity automatically',
  },
  {
    param: 'Ventilation',
    traditional: 'Depends on natural wind',
    smartpoly: 'Automatically controls the exhaust fan',
  },
];

function formatDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function AnalyticsPage({ telemetry, crop = 'tulsi' }) {
  const {
    connectionState = 'connecting',
    sensorData = null,
    sensorHistory = [],
    systemStatus = null,
    plantGrowth = null,
    fanStatus = 'OFF',
    isResetting = false,
    resetRequiresAuth = false,
    resetError = '',
    clearResetError,
    resetSimulation,
  } = telemetry || {};

  const isRose = crop === 'rose';
  const hasLiveSensor = connectionState === 'connected' && Boolean(sensorData);
  const isHardwareMode = (systemStatus?.mode || sensorData?.mode) === 'HARDWARE';
  const dataSourceBadge =
    connectionState === 'disconnected'
      ? 'Offline'
      : !hasLiveSensor
        ? 'Waiting for Sensors'
        : isHardwareMode
          ? 'Actual Hardware Readings (ESP8266)'
          : 'Simulated Demo Readings';
  const hasGrowth = connectionState === 'connected' && Boolean(plantGrowth);
  const fanControlActive = Boolean(sensorData?.fan_control_active ?? systemStatus?.fan_control_active);
  const currentStageNumber = plantGrowth?.stage_number || 1;
  const growthPct = hasGrowth ? Math.min(100, Math.max(0, plantGrowth.growth_percentage)) : 0;

  return (
    <main className="canopy-subpage" aria-label="SMARTPOLY Sensor Analytics">
      <div className="sp-container">
        <div className="canopy-page-head">
          <div>
            <span className="sp-eyebrow">
              {isRose ? 'ROSE GREENHOUSE MONITORING & THERMAL PROFILE' : 'TULSI GREENHOUSE MONITORING & TRENDS'}
              {' · '}
              {dataSourceBadge}
            </span>
            <h1 className="canopy-sub-h1">{isRose ? 'Rose Analytics' : 'Tulsi Analytics'}</h1>
          </div>

          <div className="canopy-growth-toolbar">
            <div className="canopy-growth-pill-info">
              <span>{isRose ? '3D ROSE GROWTH' : 'TULSI GROWTH'}</span>
              <strong>
                {hasGrowth
                  ? `${plantGrowth.current_stage} · ${plantGrowth.simulated_height_cm.toFixed(1)} cm (${Math.round(growthPct)}%)`
                  : '--'}
              </strong>
              <small>
                {hasGrowth ? `Age ${formatDuration(plantGrowth.simulation_age_seconds)}` : 'Offline'}
              </small>
            </div>
            <AdminResetControl
              disabled={connectionState === 'disconnected'}
              isResetting={isResetting}
              resetRequiresAuth={resetRequiresAuth}
              resetError={resetError}
              onClearResetError={clearResetError}
              onResetSimulation={resetSimulation}
            />
          </div>
        </div>

        {/* 4 Live Sensor KPI Tiles */}
        <div className="sp-kpi-ribbon">
          <div className="sp-kpi-tile is-green">
            <span className="sp-kpi-kicker">SOIL MOISTURE</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
              <span className="sp-kpi-unit">%</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-coral">
            <span className="sp-kpi-kicker">TEMPERATURE (SHT31)</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
              <span className="sp-kpi-unit">°C</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-blue">
            <span className="sp-kpi-kicker">AIR HUMIDITY (SHT31)</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
              <span className="sp-kpi-unit">%</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-amber">
            <span className="sp-kpi-kicker">LIGHT INTENSITY (BH1750)</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? Math.round(sensorData.light_intensity) : '--'}
              <span className="sp-kpi-unit">lux</span>
            </div>
          </div>
        </div>

        {/* SHT31 Gauges & History Trends */}
        <div className="sp-panel sp-sht-panel">
          <div className="sp-panel-head">
            <h2 className="sp-h3">SHT31 Temperature &amp; Relative Humidity</h2>
            <span className="sp-badge-tone is-emerald">FAN: {hasLiveSensor ? fanStatus : '--'}</span>
          </div>

          <div className="sp-sht-grid">
            <div className="sp-sht-col">
              <div className="sp-sht-gauge-row">
                <ArcGauge
                  label="Temperature"
                  value={sensorData?.temperature}
                  unit="°C"
                  min={15}
                  max={45}
                  decimals={2}
                  color="#E84B87"
                  colorEnd="#E6A23C"
                  markers={
                    isRose
                      ? [
                          { value: 25, short: '25°', label: 'Rose Optimum ≤25°C', color: '#22864B' },
                          { value: 32, short: '32°', label: 'Fan ON ≥32°C', color: '#E84B87' },
                        ]
                      : [
                          { value: 28, short: '28°', label: 'Fan OFF ≤28°C', color: '#3985E8' },
                          { value: 32, short: '32°', label: 'Fan ON ≥32°C', color: '#E84B87' },
                        ]
                  }
                  hasData={hasLiveSensor}
                />
                <div className="sp-sht-big">
                  <span className="sp-sht-label" style={{ color: '#E84B87' }}>TEMPERATURE</span>
                  <span className="sp-sht-num">
                    {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
                    <small>°C</small>
                  </span>
                </div>
              </div>
              <HistoryLineChart
                data={sensorHistory}
                dataKey="temperature"
                unit="°C"
                title="TEMPERATURE TREND (°C)"
                minY={20}
                maxY={42}
                color="#E84B87"
                thresholds={
                  isRose
                    ? [
                        { value: 32, label: '32°C ON', color: '#E84B87' },
                        { value: 25, label: '25°C ROSE REF', color: '#22864B' },
                      ]
                    : [
                        { value: 32, label: '32°C ON', color: '#E84B87' },
                        { value: 28, label: '28°C OFF', color: '#16A66A' },
                      ]
                }
                connectionState={connectionState}
                height={170}
              />
            </div>

            <div className="sp-sht-col">
              <div className="sp-sht-gauge-row">
                <ArcGauge
                  label="Humidity"
                  value={sensorData?.humidity}
                  unit="%"
                  min={25}
                  max={100}
                  decimals={1}
                  color="#3985E8"
                  colorEnd="#16A66A"
                  hasData={hasLiveSensor}
                />
                <div className="sp-sht-big">
                  <span className="sp-sht-label" style={{ color: '#3985E8' }}>HUMIDITY</span>
                  <span className="sp-sht-num">
                    {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
                    <small>%</small>
                  </span>
                </div>
              </div>
              <HistoryLineChart
                data={sensorHistory}
                dataKey="humidity"
                unit="%"
                title="HUMIDITY TREND (%)"
                minY={35}
                maxY={95}
                color="#3985E8"
                connectionState={connectionState}
                height={170}
              />
            </div>
          </div>
        </div>

        {/* Soil Moisture + BH1750 Light + Fan Schematic */}
        <div className="sp-sensor-trio">
          <div className="sp-panel sp-sensor-card">
            <div className="sp-panel-head">
              <h3 className="sp-h3">Soil Moisture Probe</h3>
              <span className="sp-badge-tone is-green">FC-28</span>
            </div>
            <div className="sp-soil-top">
              <MoistureColumnGauge value={sensorData?.soil_moisture} hasData={hasLiveSensor} />
              <div className="sp-big-val" style={{ color: '#22864B' }}>
                {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
                <span>%</span>
              </div>
            </div>
            <HistoryLineChart
              data={sensorHistory}
              dataKey="soil_moisture"
              unit="%"
              title="SOIL MOISTURE TREND (%)"
              minY={0}
              maxY={100}
              color="#22864B"
              connectionState={connectionState}
              height={160}
            />
          </div>

          <div className="sp-panel sp-sensor-card">
            <div className="sp-panel-head">
              <h3 className="sp-h3">BH1750 Light Sensor</h3>
              <span className="sp-badge-tone is-amber">LUX</span>
            </div>
            <div className="sp-light-top">
              <div className="sp-big-val" style={{ color: '#D99B26' }}>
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
              <h3 className="sp-h3">Exhaust Fan</h3>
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

        {/* Crop-Specific Visual Analytics Block */}
        {isRose ? (
          <>
            <div className="rp-challenge-split">
              <div className="sp-panel">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Tamil Nadu Thermal Profile</h3>
                </div>
                <RoseTemperatureComparisonChart
                  liveTemp={hasLiveSensor ? sensorData.temperature : null}
                  fanOn={hasLiveSensor && fanStatus === 'ON'}
                />
              </div>
              <div className="sp-panel">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">Optimal vs Heat-Stressed Morphology</h3>
                </div>
                <HealthyVsHeatStressedSvg />
              </div>
            </div>
            <RoseGrowthSimulatorVisual />
          </>
        ) : (
          <>
            <div className="sp-panel">
              <div className="sp-panel-head">
                <h2 className="sp-h3">Tulsi Growth Stages</h2>
              </div>
              <div className="sp-botanical-grid">
                {TULSI_STAGES.map((stage, idx) => {
                  const isActive = Boolean(plantGrowth && stage.matchStages.includes(currentStageNumber));
                  return (
                    <div
                      key={stage.key}
                      className={`sp-botanical-card ${isActive ? 'is-active' : ''}`}
                      style={{ borderTopColor: stage.accent }}
                    >
                      <div className="sp-botanical-head">
                        <span className="sp-botanical-step" style={{ color: stage.accent }}>
                          0{idx + 1}
                        </span>
                        {isActive && <span className="sp-active-tag">ACTIVE</span>}
                      </div>
                      <BotanicalStageSvg stageIndex={idx} />
                      <h3 className="sp-botanical-title">{stage.title}</h3>
                      <div className="sp-botanical-windows">
                        <span>{stage.demoWindow}</span>
                        <span>{stage.fieldWindow}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="sp-panel">
              <div className="sp-panel-head">
                <h3 className="sp-h3">Tulsi Growing Conditions</h3>
              </div>
              <div className="sp-req-grid">
                {GROWING_REQUIREMENTS.map((req) => (
                  <div key={req.label} className="sp-req-item">
                    <div className="sp-req-top">
                      <span className="sp-req-name">{req.label}</span>
                      <span className="sp-req-spec" style={{ color: req.color }}>{req.spec}</span>
                    </div>
                    <div className="sp-req-bar-bg">
                      <div className="sp-req-bar-fill" style={{ width: `${req.fillPct}%`, backgroundColor: req.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Shared Traditional Farming vs SMARTPOLY Comparison (Shown for BOTH Tulsi and Rose) */}
        <div className="sp-panel sp-table-panel">
          <div className="sp-panel-head">
            <div>
              <h3 className="sp-h3">Traditional Farming vs SMARTPOLY</h3>
              <span className="sp-panel-meta">
                Simple comparison for {isRose ? 'Rose' : 'Tulsi'} greenhouse monitoring
              </span>
            </div>
          </div>
          <table className="sp-table">
            <thead>
              <tr>
                <th>PARAMETER</th>
                <th>TRADITIONAL FARMING</th>
                <th>SMARTPOLY</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_MATRIX.map((row) => (
                <tr key={row.param}>
                  <td className="sp-td-key">{row.param}</td>
                  <td>{row.traditional}</td>
                  <td>{row.smartpoly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
