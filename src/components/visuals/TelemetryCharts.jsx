import React, { useId, useMemo, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** Builds a smooth Catmull-Rom cubic Bezier SVG path through points. */
function buildSmoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Colourful Semi-Circular Gauge with gradient stroke, optional threshold ticks, and hover tooltip.
 */
export function ArcGauge({
  label,
  value,
  unit,
  min,
  max,
  decimals = 1,
  color = '#237A45',
  colorEnd,
  markers = [],
  tooltipText = '',
  hasData = true,
}) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(false);
  const gradId = useId();

  const startAngle = -120;
  const endAngle = 120;
  const spanAngle = endAngle - startAngle;
  const ratio =
    hasData && typeof value === 'number' && !Number.isNaN(value)
      ? clamp((value - min) / (max - min), 0, 1)
      : 0;
  const activeAngle = startAngle + spanAngle * ratio;

  const trackPath = describeArc(90, 84, 58, startAngle, endAngle);
  const valuePath = ratio > 0.005 ? describeArc(90, 84, 58, startAngle, activeAngle) : '';

  return (
    <div
      className="sp-gauge-wrap"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <svg viewBox="0 0 180 128" className="sp-gauge-svg" role="img" aria-label={`${label} gauge`}>
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={color} stopOpacity="0.82" />
            <stop offset="100%" stopColor={colorEnd || color} />
          </linearGradient>
        </defs>

        <path d={trackPath} fill="none" stroke="#ECEFE7" strokeWidth="11" strokeLinecap="round" />
        {valuePath && (
          <path
            d={valuePath}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="11"
            strokeLinecap="round"
            className="sp-gauge-arc"
          />
        )}

        {markers.map((m) => {
          const mRatio = clamp((m.value - min) / (max - min), 0, 1);
          const mAngle = startAngle + spanAngle * mRatio;
          const pInner = polarToCartesian(90, 84, 48, mAngle);
          const pOuter = polarToCartesian(90, 84, 68, mAngle);
          const pTxt = polarToCartesian(90, 84, 79, mAngle);
          return (
            <g key={m.label}>
              <line
                x1={pInner.x}
                y1={pInner.y}
                x2={pOuter.x}
                y2={pOuter.y}
                stroke={m.color || '#E6A23C'}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <text x={pTxt.x} y={pTxt.y + 3} textAnchor="middle" fill={m.color || '#737B73'} className="sp-gauge-tick">
                {m.short || m.value}
              </text>
            </g>
          );
        })}

        <text x="90" y="80" textAnchor="middle" className="sp-gauge-num">
          {hasData && typeof value === 'number' ? value.toFixed(decimals) : '--'}
        </text>
        <text x="90" y="98" textAnchor="middle" className="sp-gauge-unit">
          {unit}
        </text>
        <text x="26" y="122" textAnchor="middle" className="sp-gauge-minmax">
          {min}
        </text>
        <text x="154" y="122" textAnchor="middle" className="sp-gauge-minmax">
          {max}
        </text>
      </svg>

        {hovered && tooltipText && (
        <div className="sp-tooltip" role="status">
          <strong>{label}:</strong>{' '}
          {hasData && typeof value === 'number' ? `${value.toFixed(decimals)} ${unit}` : t('status.unavailable')} —{' '}
          {tooltipText}
        </div>
      )}
    </div>
  );
}

/**
 * Vertical Moisture Column Gauge for Soil Moisture Probe.
 */
export function MoistureColumnGauge({ value, hasData }) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(false);
  const pct = hasData && typeof value === 'number' ? clamp(value, 0, 100) : 0;

  return (
    <div
      className="sp-col-gauge-wrap"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="sp-col-gauge-visual">
        <div className="sp-col-scale">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className="sp-col-track" role="img" aria-label={`${t('sensors.soilMoisture')} ${pct.toFixed(1)}%`}>
          <div className="sp-col-fill" style={{ height: `${pct}%` }} />
          <div className="sp-col-line" style={{ bottom: '30%' }} title="30%" />
          <div className="sp-col-line" style={{ bottom: '70%' }} title="70%" />
        </div>
      </div>
      {hovered && (
        <div className="sp-tooltip">
          <strong>{t('sensors.soilMoisture')}:</strong> {hasData ? `${pct.toFixed(1)} %` : t('status.unavailable')} — {t('charts.soilTooltip')}
        </div>
      )}
    </div>
  );
}

/**
 * Horizontal Illuminance Spectrum Bar for BH1750 Light Sensor.
 */
export function LightSpectrumBar({ value, hasData }) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(false);
  const maxLux = 3500;
  const lux = hasData && typeof value === 'number' ? clamp(value, 0, maxLux) : 0;
  const pct = (lux / maxLux) * 100;

  return (
    <div
      className="sp-lux-wrap"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="sp-lux-track" role="img" aria-label={`${t('sensors.lightIntensity')} ${Math.round(lux)} lux`}>
        <div className="sp-lux-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="sp-lux-ticks">
        <span>0 lux</span>
        <span>500</span>
        <span>1750</span>
        <span>3000</span>
        <span>3500 lux</span>
      </div>
      {hovered && (
        <div className="sp-tooltip">
          <strong>{t('sensors.lightBh1750')}:</strong> {hasData ? `${Math.round(lux)} lux` : t('status.unavailable')} — {t('charts.luxTooltip')}
        </div>
      )}
    </div>
  );
}

/**
 * Smooth Curved Historical Line Chart with soft SVG linear gradient area fill and interactive crosshair tooltip.
 */
export function HistoryLineChart({
  data = [],
  dataKey,
  unit,
  title,
  minY,
  maxY,
  color = '#237A45',
  thresholds = [],
  connectionState,
  height = 178,
  wide = false,
}) {
  const { t } = useLanguage();
  const [hoverIdx, setHoverIdx] = useState(null);
  const gradId = useId();

  const validPoints = useMemo(() => {
    return data
      .map((row, idx) => ({
        idx,
        val: typeof row[dataKey] === 'number' ? row[dataKey] : null,
        ts: row.timestamp,
      }))
      .filter((p) => p.val !== null);
  }, [data, dataKey]);

  const width = wide ? 560 : 440;
  const padL = 46;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const coords = useMemo(() => {
    if (validPoints.length === 0) return [];
    const denom = Math.max(1, validPoints.length - 1);
    return validPoints.map((pt, i) => {
      const x = padL + (validPoints.length === 1 ? plotW * 0.5 : (i / denom) * plotW);
      const normY = clamp((pt.val - minY) / (maxY - minY), 0, 1);
      const y = padT + (1 - normY) * plotH;
      return { ...pt, x, y };
    });
  }, [validPoints, plotW, plotH, minY, maxY]);

  if (connectionState === 'disconnected') {
    return (
      <div className="sp-chart-empty is-lost">
        {t('charts.connLostHistory')}
      </div>
    );
  }

  if (coords.length === 0) {
    return (
      <div className="sp-chart-empty">
        {t('charts.waitingDb')}
      </div>
    );
  }

  const smoothLine = buildSmoothPath(coords);
  const areaPath =
    coords.length > 1
      ? `${smoothLine} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const activePoint =
    hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[coords.length - 1];

  const formatShortTime = (iso) => {
    if (!iso) return '--:--:--';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '--:--:--' : d.toLocaleTimeString([], { hour12: false });
  };

  return (
    <div className="sp-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <div className="sp-chart-head">
        <span className="sp-chart-title">{title}</span>
        <span className="sp-chart-live-read" style={{ color }}>
          {activePoint.val} {unit} <span className="sp-chart-time">· {formatShortTime(activePoint.ts)}</span>
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="sp-chart-svg">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.26" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((t) => {
          const gy = padT + (1 - t) * plotH;
          const gv = Math.round(minY + t * (maxY - minY));
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={width - padR} y2={gy} stroke="#EAECE4" strokeWidth="1" />
              <text x={padL - 8} y={gy + 4} textAnchor="end" className="sp-axis-txt">
                {gv}
              </text>
            </g>
          );
        })}

        {thresholds.map((th) => {
          const norm = clamp((th.value - minY) / (maxY - minY), 0, 1);
          const ty = padT + (1 - norm) * plotH;
          return (
            <g key={th.label}>
              <line
                x1={padL}
                y1={ty}
                x2={width - padR}
                y2={ty}
                stroke={th.color}
                strokeWidth="1.3"
                strokeDasharray="5 4"
              />
              <text x={width - padR} y={ty - 5} textAnchor="end" fill={th.color} className="sp-th-txt">
                {th.label}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {coords.length > 1 && (
          <path
            d={smoothLine}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padT}
            x2={activePoint.x}
            y2={padT + plotH}
            stroke={color}
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
        )}

        {coords.map((c, i) => {
          const isCurrent = hoverIdx === i || (hoverIdx === null && i === coords.length - 1);
          return (
            <g key={c.idx}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isCurrent ? 5 : 2.2}
                fill={isCurrent ? color : '#FFFFFF'}
                stroke={color}
                strokeWidth="1.8"
              />
              <rect
                x={c.x - plotW / Math.max(coords.length * 2, 8)}
                y={padT}
                width={plotW / Math.max(coords.length, 4)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}

        <text x={padL} y={height - 6} textAnchor="start" className="sp-axis-txt">
          {formatShortTime(coords[0].ts)}
        </text>
        <text x={width - padR} y={height - 6} textAnchor="end" className="sp-axis-txt">
          {formatShortTime(coords[coords.length - 1].ts)}
        </text>
      </svg>
    </div>
  );
}

/**
 * Animated Emerald Exhaust Fan Schematic matching the 7-blade impeller in the 3D GLB model.
 */
export function FanSchematicVisual({ fanStatus = 'OFF', temperature, fanControlActive }) {
  const { t } = useLanguage();
  const isOn = fanStatus === 'ON';
  const bladeAngles = [0, 51.4, 102.8, 154.3, 205.7, 257.1, 308.6];

  return (
    <div className="sp-fan-schematic">
      <svg viewBox="0 0 160 160" className="sp-fan-svg" role="img" aria-label={`Exhaust fan ${fanStatus}`}>
        <rect
          x="10"
          y="10"
          width="140"
          height="140"
          rx="14"
          fill="#F9FAF6"
          stroke={isOn ? '#16A66A' : '#D5DACF'}
          strokeWidth="2.5"
        />
        <circle cx="24" cy="24" r="3.5" fill="#D5DACF" />
        <circle cx="136" cy="24" r="3.5" fill="#D5DACF" />
        <circle cx="24" cy="136" r="3.5" fill="#D5DACF" />
        <circle cx="136" cy="136" r="3.5" fill="#D5DACF" />
        <circle
          cx="80"
          cy="80"
          r="56"
          fill={isOn ? '#ECF9F3' : '#F5F6F1'}
          stroke={isOn ? '#16A66A' : '#D5DACF'}
          strokeWidth="1.5"
        />

        <g className={`sp-fan-rotor ${isOn ? 'is-spinning' : 'is-stopped'}`}>
          {bladeAngles.map((deg) => (
            <path
              key={deg}
              d="M 80 80 C 89 50, 110 41, 117 55 C 122 66, 105 78, 80 80 Z"
              fill={isOn ? '#16A66A' : '#8A938A'}
              fillOpacity="0.92"
              transform={`rotate(${deg} 80 80)`}
            />
          ))}
        </g>

        <circle cx="80" cy="80" r="16" fill="#202820" />
        <circle cx="80" cy="80" r="6" fill={isOn ? '#A5C94A' : '#D5DACF'} />
      </svg>

      <div className="sp-fan-readout">
        <div className="sp-fan-status-line">
          <span className={`sp-fan-badge ${isOn ? 'is-on' : 'is-off'}`}>{isOn ? t('status.on') : t('status.off')}</span>
          <span className="sp-fan-label">
            {isOn ? t('charts.ventActive') : t('charts.ventStandby')}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Colourful Interactive Hysteresis Automation State Diagram for Section 5.
 */
export function HysteresisStateDiagram({ liveTemp, liveFanStatus, fanControlActive, connectionState }) {
  const { t } = useLanguage();
  const [previewMode, setPreviewMode] = useState(false);
  const [probeTemp, setProbeTemp] = useState(30.0);
  const [probeFan, setProbeFan] = useState('OFF');

  const handleProbeChange = (nextVal) => {
    const numT = Number(nextVal);
    setProbeTemp(numT);
    if (numT >= 32) {
      setProbeFan('ON');
    } else if (numT <= 28) {
      setProbeFan('OFF');
    }
  };

  const activeTemp = previewMode
    ? probeTemp
    : connectionState === 'connected' && typeof liveTemp === 'number'
      ? liveTemp
      : null;

  const activeFan = previewMode ? probeFan : liveFanStatus;
  const localizedActiveFan = activeFan === 'ON' ? t('status.on') : t('status.off');
  const inHoldBand = activeTemp !== null && activeTemp > 28 && activeTemp < 32;

  const minScale = 24;
  const maxScale = 40;
  const tempPct =
    activeTemp !== null ? clamp(((activeTemp - minScale) / (maxScale - minScale)) * 100, 0, 100) : null;

  return (
    <div className="sp-hyst-panel">
      {/* Pipeline */}
      <div className="sp-ctrl-flow">
        <div className="sp-ctrl-chip is-coral">
          <span className="sp-ctrl-idx">01</span> {t('charts.step1')}
        </div>
        <span className="sp-ctrl-arrow">→</span>
        <div className="sp-ctrl-chip">
          <span className="sp-ctrl-idx">02</span> {t('charts.step2')}
        </div>
        <span className="sp-ctrl-arrow">→</span>
        <div className="sp-ctrl-chip is-amber">
          <span className="sp-ctrl-idx">03</span> {t('charts.step3')}
        </div>
        <span className="sp-ctrl-arrow">→</span>
        <div className={`sp-ctrl-chip is-outcome ${activeFan === 'ON' ? 'is-on' : 'is-off'}`}>
          <span className="sp-ctrl-idx">04</span> {t('charts.step4', { state: localizedActiveFan })}
        </div>
      </div>

      <div className="sp-hyst-toolbar">
        <div className="sp-tab-group" role="group" aria-label="Control Diagram Mode">
          <button
            type="button"
            className={`sp-tab-btn ${!previewMode ? 'is-active' : ''}`}
            onClick={() => setPreviewMode(false)}
          >
            {t('charts.liveBackendState')}
          </button>
          <button
            type="button"
            className={`sp-tab-btn ${previewMode ? 'is-active' : ''}`}
            onClick={() => setPreviewMode(true)}
          >
            {t('charts.interactiveExplorer')}
          </button>
        </div>

        <span className="sp-hyst-readout">
          {previewMode
            ? t('charts.probeReadout', { temp: probeTemp.toFixed(1), state: localizedActiveFan })
            : connectionState === 'connected' && activeTemp !== null
              ? t(fanControlActive ? 'charts.autoActiveReadout' : 'charts.armingReadout', {
                  temp: activeTemp.toFixed(2),
                  state: localizedActiveFan,
                })
              : t('charts.waitingLive')}
        </span>
      </div>

      {previewMode && (
        <div className="sp-probe-box">
          <label htmlFor="sp-hyst-probe" className="sp-probe-lbl">
            {t('charts.probeLabel')} <strong>{probeTemp.toFixed(1)} °C</strong>
          </label>
          <input
            id="sp-hyst-probe"
            type="range"
            min="25"
            max="38"
            step="0.5"
            value={probeTemp}
            onChange={(e) => handleProbeChange(e.target.value)}
            className="sp-range"
          />
          <span className="sp-probe-hint">
            {t('charts.probeHint')}
          </span>
        </div>
      )}

      {/* Spectrum Bar */}
      <div className="sp-spectrum-wrap">
        <div className="sp-spectrum-bar">
          <div className="sp-zone is-blue" style={{ width: '25%' }}>
            {t('charts.zoneOff')}
          </div>
          <div className="sp-zone is-amber" style={{ width: '25%' }}>
            {t('charts.zoneHold')}
          </div>
          <div className="sp-zone is-coral" style={{ width: '50%' }}>
            {t('charts.zoneOn')}
          </div>
          {tempPct !== null && (
            <div className="sp-temp-pin" style={{ left: `${tempPct}%` }}>
              <span className="sp-pin-badge">{activeTemp.toFixed(1)}°C</span>
            </div>
          )}
        </div>
        <div className="sp-spectrum-ticks">
          <span>24 °C</span>
          <span>{t('charts.offThreshold')}</span>
          <span>{t('charts.onThreshold')}</span>
          <span>40 °C</span>
        </div>
      </div>

      {/* State Transition SVG */}
      <svg viewBox="0 0 680 184" className="sp-fsm-svg" role="img" aria-label="Fan Hysteresis State Diagram">
        <defs>
          <marker id="sp-arr-em" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto">
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#16A66A" />
          </marker>
          <marker id="sp-arr-co" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto">
            <path d="M0,1 L8,4.5 L0,8 Z" fill="#3985E8" />
          </marker>
        </defs>

        <rect
          x="44"
          y="48"
          width="178"
          height="80"
          rx="10"
          fill={activeFan === 'OFF' ? '#202820' : '#FFFFFF'}
          stroke={activeFan === 'OFF' ? '#202820' : '#D5DACF'}
          strokeWidth="2"
        />
        <text x="133" y="82" textAnchor="middle" className="sp-fsm-title" fill={activeFan === 'OFF' ? '#FFFFFF' : '#202820'}>
          {t('charts.fanOffTitle')}
        </text>
        <text x="133" y="105" textAnchor="middle" className="sp-fsm-sub" fill={activeFan === 'OFF' ? '#C7CEC7' : '#737B73'}>
          {t('charts.bladesStopped')}
        </text>

        <rect
          x="458"
          y="48"
          width="178"
          height="80"
          rx="10"
          fill={activeFan === 'ON' ? '#16A66A' : '#FFFFFF'}
          stroke={activeFan === 'ON' ? '#16A66A' : '#D5DACF'}
          strokeWidth="2"
        />
        <text x="547" y="82" textAnchor="middle" className="sp-fsm-title" fill={activeFan === 'ON' ? '#FFFFFF' : '#237A45'}>
          {t('charts.fanOnTitle')}
        </text>
        <text x="547" y="105" textAnchor="middle" className="sp-fsm-sub" fill={activeFan === 'ON' ? '#EBF9F2' : '#737B73'}>
          {t('charts.activeCooling')}
        </text>

        <path d="M 226 66 Q 340 18 452 66" fill="none" stroke="#16A66A" strokeWidth="2.4" markerEnd="url(#sp-arr-em)" />
        <text x="340" y="32" textAnchor="middle" fill="#237A45" className="sp-fsm-edge">
          {t('charts.turnOnEdge')}
        </text>

        <path d="M 454 110 Q 340 158 228 110" fill="none" stroke="#3985E8" strokeWidth="2.4" markerEnd="url(#sp-arr-co)" />
        <text x="340" y="156" textAnchor="middle" fill="#2A6AC2" className="sp-fsm-edge">
          {t('charts.turnOffEdge')}
        </text>

        <rect
          x="246"
          y="72"
          width="188"
          height="34"
          rx="8"
          fill={inHoldBand ? '#FFF6E6' : '#F5F6F1'}
          stroke={inHoldBand ? '#E6A23C' : '#D5DACF'}
          strokeWidth="1.6"
        />
        <text x="340" y="93" textAnchor="middle" fill="#202820" className="sp-fsm-hold">
          {t('charts.holdEdge', { state: localizedActiveFan })}
        </text>
      </svg>
    </div>
  );
}

/**
 * Multi-tone Botanical Illustrations for Section 3 (How Tulsi Grows).
 */
export function BotanicalStageSvg({ stageIndex }) {
  return (
    <svg viewBox="0 0 150 130" className="sp-botanical-svg" aria-hidden="true">
      <line x1="16" y1="108" x2="134" y2="108" stroke="#A5C94A" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M 68 108 Q 64 117 56 123 M 75 108 L 75 125 M 82 108 Q 86 117 94 123" stroke="#8E9E7A" strokeWidth="1.5" fill="none" strokeLinecap="round" />

      {stageIndex === 0 && (
        <g>
          <path d="M 75 108 L 75 80" stroke="#237A45" strokeWidth="2.8" strokeLinecap="round" />
          <ellipse cx="64" cy="80" rx="9" ry="5" transform="rotate(-22 64 80)" fill="#A5C94A" />
          <ellipse cx="86" cy="80" rx="9" ry="5" transform="rotate(22 86 80)" fill="#16A66A" />
        </g>
      )}

      {stageIndex === 1 && (
        <g>
          <path d="M 75 108 L 75 54" stroke="#237A45" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="59" cy="87" rx="13" ry="6.5" transform="rotate(-24 59 87)" fill="#A5C94A" />
          <ellipse cx="91" cy="87" rx="13" ry="6.5" transform="rotate(24 91 87)" fill="#A5C94A" />
          <ellipse cx="62" cy="62" rx="12" ry="6" transform="rotate(-18 62 62)" fill="#16A66A" />
          <ellipse cx="88" cy="62" rx="12" ry="6" transform="rotate(18 88 62)" fill="#237A45" />
          <ellipse cx="75" cy="48" rx="6" ry="9.5" fill="#16A66A" />
        </g>
      )}

      {stageIndex === 2 && (
        <g>
          <path d="M 75 108 L 75 34 M 75 80 L 50 60 M 75 70 L 100 50" stroke="#237A45" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <ellipse cx="56" cy="88" rx="14" ry="6.5" transform="rotate(-20 56 88)" fill="#A5C94A" />
          <ellipse cx="94" cy="88" rx="14" ry="6.5" transform="rotate(20 94 88)" fill="#A5C94A" />
          <ellipse cx="45" cy="59" rx="13" ry="6.5" transform="rotate(-30 45 59)" fill="#16A66A" />
          <ellipse cx="105" cy="49" rx="13" ry="6.5" transform="rotate(28 105 49)" fill="#16A66A" />
          <ellipse cx="60" cy="45" rx="13" ry="6" transform="rotate(-18 60 45)" fill="#237A45" />
          <ellipse cx="90" cy="43" rx="13" ry="6" transform="rotate(18 90 43)" fill="#237A4A" />
          <ellipse cx="75" cy="28" rx="6.5" ry="10.5" fill="#16A66A" />
        </g>
      )}

      {stageIndex === 3 && (
        <g>
          <path
            d="M 75 108 L 75 22 M 75 84 L 44 60 M 75 76 L 106 52 M 75 54 L 54 32 M 75 52 L 96 30"
            stroke="#237A45"
            strokeWidth="3.2"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cx="54" cy="88" rx="15" ry="7" transform="rotate(-20 54 88)" fill="#A5C94A" />
          <ellipse cx="96" cy="88" rx="15" ry="7" transform="rotate(20 96 88)" fill="#A5C94A" />
          <ellipse cx="39" cy="58" rx="14" ry="6.5" transform="rotate(-28 39 58)" fill="#16A66A" />
          <ellipse cx="111" cy="50" rx="14" ry="6.5" transform="rotate(28 111 50)" fill="#16A66A" />
          <ellipse cx="51" cy="34" rx="12" ry="5.8" transform="rotate(-24 51 34)" fill="#237A45" />
          <ellipse cx="99" cy="32" rx="12" ry="5.8" transform="rotate(24 99 32)" fill="#237A45" />
          <circle cx="75" cy="17" r="4.2" fill="#E84B87" />
          <circle cx="54" cy="26" r="3.2" fill="#E6A23C" />
          <circle cx="96" cy="24" r="3.2" fill="#E6A23C" />
          <line x1="22" y1="88" x2="128" y2="88" stroke="#E6A23C" strokeWidth="1.6" strokeDasharray="4 3" />
        </g>
      )}
    </svg>
  );
}

/**
 * Dynamic Colourful Bar Chart for Farmer Economics (Green Revenue, Coral Expenses, Emerald Net Income).
 */
export function RevenueBarChart({
  grossRevenue,
  expenses,
  netProfit,
  showHistoricalOverlay,
}) {
  const { t } = useLanguage();
  const [hoveredKey, setHoveredKey] = useState(null);
  const gradIdGross = useId();
  const gradIdExp = useId();
  const gradIdNet = useId();

  const bars = [
    {
      key: 'gross',
      label: t('charts.revGross'),
      value: grossRevenue,
      histValue: 90000,
      color: '#237A45',
      colorTop: '#2D9B58',
      grad: gradIdGross,
      note: t('charts.revGross'),
    },
    {
      key: 'expenses',
      label: t('charts.revExpenses'),
      value: expenses,
      histValue: 5425,
      color: '#E84B87',
      colorTop: '#F06A9D',
      grad: gradIdExp,
      note: t('charts.revExpenses'),
    },
    {
      key: 'net',
      label: t('charts.revNet'),
      value: netProfit,
      histValue: 84575,
      color: netProfit >= 0 ? '#16A66A' : '#C43868',
      colorTop: netProfit >= 0 ? '#2AC182' : '#E84B87',
      grad: gradIdNet,
      note: t('charts.revNet'),
    },
  ];

  const maxAbs = Math.max(
    1000,
    ...bars.map((b) => Math.abs(b.value)),
    ...(showHistoricalOverlay ? bars.map((b) => b.histValue) : [0])
  );

  const width = 520;
  const height = 260;
  const padL = 72;
  const padR = 20;
  const padT = 26;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const baselineY = padT + plotH * (netProfit < 0 ? 0.72 : 1.0);
  const scalePos = (val) => (val / maxAbs) * (baselineY - padT);

  const colW = plotW / bars.length;
  const activeBar = bars.find((b) => b.key === hoveredKey) || null;

  return (
    <div className="sp-rev-chart-wrap" onMouseLeave={() => setHoveredKey(null)}>
      <div className="sp-chart-head">
        <span className="sp-chart-title">{t('charts.revTitle')}</span>
        <span className="sp-chart-live-read">
          {activeBar
            ? `${activeBar.label}: ₹${Math.round(activeBar.value).toLocaleString('en-IN')}`
            : showHistoricalOverlay
              ? t('charts.revOverlayPrompt')
              : t('charts.revHoverPrompt')}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="sp-rev-svg" role="img" aria-label="Revenue vs Expense Bar Chart">
        <defs>
          {bars.map((b) => (
            <linearGradient key={b.grad} id={b.grad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={b.colorTop} />
              <stop offset="100%" stopColor={b.color} />
            </linearGradient>
          ))}
        </defs>

        {[0, 0.5, 1].map((t) => {
          const gy = baselineY - t * (baselineY - padT);
          const gv = Math.round(t * maxAbs);
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={width - padR} y2={gy} stroke="#EAECE4" strokeWidth="1" />
              <text x={padL - 8} y={gy + 4} textAnchor="end" className="sp-axis-txt">
                ₹{gv >= 1000 ? `${Math.round(gv / 1000)}k` : gv}
              </text>
            </g>
          );
        })}

        <line x1={padL} y1={baselineY} x2={width - padR} y2={baselineY} stroke="#202820" strokeWidth="1.4" />

        {bars.map((b, i) => {
          const cx = padL + colW * (i + 0.5);
          const barW = showHistoricalOverlay ? 40 : 62;
          const barX = showHistoricalOverlay ? cx - barW - 4 : cx - barW / 2;
          const barH = Math.abs(scalePos(b.value));
          const barY = b.value >= 0 ? baselineY - barH : baselineY;

          const histH = Math.abs(scalePos(b.histValue));
          const histY = baselineY - histH;

          return (
            <g
              key={b.key}
              onMouseEnter={() => setHoveredKey(b.key)}
              className="sp-rev-bar-group"
            >
              <rect
                x={barX}
                y={barY}
                width={barW}
                height={Math.max(4, barH)}
                rx="4"
                fill={`url(#${b.grad})`}
                className="sp-rev-bar"
              />
              {showHistoricalOverlay && (
                <rect
                  x={cx + 4}
                  y={histY}
                  width={barW}
                  height={Math.max(4, histH)}
                  rx="4"
                  fill="#ECEFE7"
                  stroke="#737B73"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
              )}
              <text x={cx} y={height - 14} textAnchor="middle" className="sp-rev-lbl">
                {b.label}
              </text>
              <text
                x={barX + barW / 2}
                y={b.value >= 0 ? barY - 7 : barY + barH + 15}
                textAnchor="middle"
                fill={b.color}
                className="sp-rev-val"
              >
                {b.value < 0 ? '-' : ''}₹{Math.abs(Math.round(b.value)).toLocaleString('en-IN')}
              </text>
            </g>
          );
        })}
      </svg>

      {activeBar && (
        <div className="sp-tooltip">
          <strong>{activeBar.label}:</strong> ₹{Math.round(activeBar.value).toLocaleString('en-IN')} —{' '}
          {activeBar.note}
        </div>
      )}
    </div>
  );
}
