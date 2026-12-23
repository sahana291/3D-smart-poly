import React from 'react';
import AdminResetControl from '../components/AdminResetControl';
import { useLanguage } from '../i18n/LanguageContext';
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
  { key: 'seedling', matchStages: [1], demoWindow: '0–3 min', fieldWindow: 'Wks 1–2', accent: '#A5C94A' },
  { key: 'early', matchStages: [2], demoWindow: '3–6 min', fieldWindow: 'Wks 3–5', accent: '#16A66A' },
  { key: 'established', matchStages: [3, 4], demoWindow: '6–12 min', fieldWindow: 'Wks 6–11', accent: '#22864B' },
  { key: 'harvest', matchStages: [5], demoWindow: '12–15 min', fieldWindow: '~90 days', accent: '#E6A23C' },
];

const GROWING_REQUIREMENTS = [
  { labelKey: 'analytics.growReqs.tempLabel', specKey: 'analytics.growReqs.tempSpec', fillPct: 78, color: '#E84B87' },
  { labelKey: 'analytics.growReqs.soilLabel', specKey: 'analytics.growReqs.soilSpec', fillPct: 62, color: '#22864B' },
  { labelKey: 'analytics.growReqs.lightLabel', specKey: 'analytics.growReqs.lightSpec', fillPct: 86, color: '#E6A23C' },
  { labelKey: 'analytics.growReqs.humLabel', specKey: 'analytics.growReqs.humSpec', fillPct: 64, color: '#3985E8' },
];

function formatDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function AnalyticsPage({ telemetry, crop = 'tulsi' }) {
  const { t } = useLanguage();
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
      ? t('status.offline')
      : !hasLiveSensor
        ? t('status.waitingSensors')
        : isHardwareMode
          ? t('status.actualHardware')
          : t('status.simulatedReadings');
  const hasGrowth = connectionState === 'connected' && Boolean(plantGrowth);
  const fanControlActive = Boolean(sensorData?.fan_control_active ?? systemStatus?.fan_control_active);
  const currentStageNumber = plantGrowth?.stage_number || 1;
  const growthPct = hasGrowth ? Math.min(100, Math.max(0, plantGrowth.growth_percentage)) : 0;
  const localizedFanState = fanStatus === 'ON' ? t('status.on') : t('status.off');
  const localizedStageName = hasGrowth
    ? t(`twin.stages.${plantGrowth.current_stage}`) || plantGrowth.current_stage
    : '';
  const comparisonMatrix = Array.isArray(t('analytics.compRows')) ? t('analytics.compRows') : [];

  return (
    <main className="canopy-subpage" aria-label={isRose ? t('analytics.roseHeading') : t('analytics.tulsiHeading')}>
      <div className="sp-container">
        <div className="canopy-page-head">
          <div>
            <span className="sp-eyebrow">
              {isRose ? t('analytics.roseEyebrow') : t('analytics.tulsiEyebrow')}
              {' · '}
              {dataSourceBadge}
            </span>
            <h1 className="canopy-sub-h1">{isRose ? t('analytics.roseHeading') : t('analytics.tulsiHeading')}</h1>
          </div>

          <div className="canopy-growth-toolbar">
            <div className="canopy-growth-pill-info">
              <span>{isRose ? t('analytics.roseGrowth') : t('analytics.tulsiGrowth')}</span>
              <strong>
                {hasGrowth
                  ? `${localizedStageName} · ${plantGrowth.simulated_height_cm.toFixed(1)} cm (${Math.round(growthPct)}%)`
                  : '--'}
              </strong>
              <small>
                {hasGrowth ? t('analytics.age', { time: formatDuration(plantGrowth.simulation_age_seconds) }) : t('status.offline')}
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
            <span className="sp-kpi-kicker">{t('analytics.kpiSoil')}</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.soil_moisture.toFixed(1) : '--'}
              <span className="sp-kpi-unit">%</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-coral">
            <span className="sp-kpi-kicker">{t('analytics.kpiTemp')}</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.temperature.toFixed(2) : '--'}
              <span className="sp-kpi-unit">°C</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-blue">
            <span className="sp-kpi-kicker">{t('analytics.kpiHumidity')}</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? sensorData.humidity.toFixed(1) : '--'}
              <span className="sp-kpi-unit">%</span>
            </div>
          </div>

          <div className="sp-kpi-tile is-amber">
            <span className="sp-kpi-kicker">{t('analytics.kpiLight')}</span>
            <div className="sp-kpi-val">
              {hasLiveSensor ? Math.round(sensorData.light_intensity) : '--'}
              <span className="sp-kpi-unit">lux</span>
            </div>
          </div>
        </div>

        {/* SHT31 Gauges & History Trends */}
        <div className="sp-panel sp-sht-panel">
          <div className="sp-panel-head">
            <h2 className="sp-h3">{t('analytics.shtPanelTitle')}</h2>
            <span className="sp-badge-tone is-emerald">{t('analytics.fanBadge', { state: hasLiveSensor ? localizedFanState : '--' })}</span>
          </div>

          <div className="sp-sht-grid">
            <div className="sp-sht-col">
              <div className="sp-sht-gauge-row">
                <ArcGauge
                  label={t('sensors.temperature')}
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
                          { value: 25, short: '25°', label: t('analytics.markerRoseOpt'), color: '#22864B' },
                          { value: 32, short: '32°', label: t('analytics.markerFanOn'), color: '#E84B87' },
                        ]
                      : [
                          { value: 28, short: '28°', label: t('analytics.markerFanOff'), color: '#3985E8' },
                          { value: 32, short: '32°', label: t('analytics.markerFanOn'), color: '#E84B87' },
                        ]
                  }
                  hasData={hasLiveSensor}
                />
                <div className="sp-sht-big">
                  <span className="sp-sht-label" style={{ color: '#E84B87' }}>{t('analytics.tempUpper')}</span>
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
                title={t('analytics.tempTrendTitle')}
                minY={20}
                maxY={42}
                color="#E84B87"
                thresholds={
                  isRose
                    ? [
                        { value: 32, label: t('analytics.lineOn'), color: '#E84B87' },
                        { value: 25, label: t('analytics.lineRoseRef'), color: '#22864B' },
                      ]
                    : [
                        { value: 32, label: t('analytics.lineOn'), color: '#E84B87' },
                        { value: 28, label: t('analytics.lineOff'), color: '#16A66A' },
                      ]
                }
                connectionState={connectionState}
                height={170}
              />
            </div>

            <div className="sp-sht-col">
              <div className="sp-sht-gauge-row">
                <ArcGauge
                  label={t('sensors.humidity')}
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
                  <span className="sp-sht-label" style={{ color: '#3985E8' }}>{t('analytics.humidityUpper')}</span>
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
                title={t('analytics.humTrendTitle')}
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
              <h3 className="sp-h3">{t('sensors.soilProbeTitle')}</h3>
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
              title={t('analytics.soilTrendTitle')}
              minY={0}
              maxY={100}
              color="#22864B"
              connectionState={connectionState}
              height={160}
            />
          </div>

          <div className="sp-panel sp-sensor-card">
            <div className="sp-panel-head">
              <h3 className="sp-h3">{t('sensors.lightSensorTitle')}</h3>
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
              title={t('analytics.lightTrendTitle')}
              minY={0}
              maxY={3500}
              color="#E6A23C"
              connectionState={connectionState}
              height={160}
            />
          </div>

          <div className="sp-panel sp-sensor-card">
            <div className="sp-panel-head">
              <h3 className="sp-h3">{t('sensors.exhaustFan')}</h3>
              <span className={`sp-badge-tone ${hasLiveSensor && fanStatus === 'ON' ? 'is-emerald' : ''}`}>
                {hasLiveSensor ? localizedFanState : t('status.off')}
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
                  <h3 className="sp-h3">{t('analytics.tnThermalProfile')}</h3>
                </div>
                <RoseTemperatureComparisonChart
                  liveTemp={hasLiveSensor ? sensorData.temperature : null}
                  fanOn={hasLiveSensor && fanStatus === 'ON'}
                />
              </div>
              <div className="sp-panel">
                <div className="sp-panel-head">
                  <h3 className="sp-h3">{t('analytics.optimalVsHeat')}</h3>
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
                <h2 className="sp-h3">{t('analytics.tulsiGrowthStages')}</h2>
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
                        {isActive && <span className="sp-active-tag">{t('status.active')}</span>}
                      </div>
                      <BotanicalStageSvg stageIndex={idx} />
                      <h3 className="sp-botanical-title">{t(`analytics.stageNames.${stage.key}`)}</h3>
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
                <h3 className="sp-h3">{t('analytics.tulsiGrowingConditions')}</h3>
              </div>
              <div className="sp-req-grid">
                {GROWING_REQUIREMENTS.map((req) => (
                  <div key={req.labelKey} className="sp-req-item">
                    <div className="sp-req-top">
                      <span className="sp-req-name">{t(req.labelKey)}</span>
                      <span className="sp-req-spec" style={{ color: req.color }}>{t(req.specKey)}</span>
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
              <h3 className="sp-h3">{t('analytics.comparisonTitle')}</h3>
              <span className="sp-panel-meta">
                {isRose ? t('analytics.comparisonSubRose') : t('analytics.comparisonSubTulsi')}
              </span>
            </div>
          </div>
          <table className="sp-table">
            <thead>
              <tr>
                <th>{t('analytics.thParameter')}</th>
                <th>{t('analytics.thTraditional')}</th>
                <th>{t('analytics.thSmartpoly')}</th>
              </tr>
            </thead>
            <tbody>
              {comparisonMatrix.map((row) => (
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
