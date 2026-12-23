import React, { useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';

function buildSmoothCurve(points) {
  if (!points || points.length === 0) return '';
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

function formatClock(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * CANOPY OS Target-Band Temperature Card.
 * Renders exclusively from live `sensorData` and `sensorHistory` — never fabricates data.
 */
export default function CanopyTemperatureCard({
  sensorData,
  sensorHistory = [],
  connectionState = 'connecting',
  isHardware = false,
  targetMin = 20,
  targetMax = 32,
  targetLabel,
  onInspectDetail,
}) {
  const { t } = useLanguage();
  const resolvedTargetLabel = targetLabel || t('sensors.targetRange');
  const hasReading = connectionState === 'connected' && typeof sensorData?.temperature === 'number';
  const currentTemp = hasReading ? sensorData.temperature : null;

  const validSeries = useMemo(
    () =>
      (Array.isArray(sensorHistory) ? sensorHistory : [])
        .filter((d) => d && typeof d.temperature === 'number' && !Number.isNaN(d.temperature))
        .slice(-24),
    [sensorHistory]
  );

  const W = 380;
  const H = 160;
  const padL = 30;
  const padR = 12;
  const padT = 22;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minY = Math.min(14, targetMin - 4);
  const maxY = Math.max(38, targetMax + 6);
  const toY = (val) => padT + plotH - ((Math.min(maxY, Math.max(minY, val)) - minY) / (maxY - minY)) * plotH;

  const bandTopY = toY(targetMax);
  const bandBotY = toY(targetMin);

  const points = useMemo(() => {
    if (validSeries.length === 0) return [];
    const span = Math.max(1, validSeries.length - 1);
    return validSeries.map((pt, i) => ({
      x: validSeries.length === 1 ? padL + plotW * 0.5 : padL + (i / span) * plotW,
      y: toY(pt.temperature),
      val: pt.temperature,
      ts: pt.timestamp,
    }));
  }, [validSeries, plotW, minY, maxY]);

  const curvePath = useMemo(() => buildSmoothCurve(points), [points]);

  // Highlight latest or peak reading in series
  const focusPoint = useMemo(() => {
    if (points.length === 0) return null;
    let peak = points[0];
    for (const p of points) {
      if (p.val >= peak.val) peak = p;
    }
    return peak;
  }, [points]);

  const yTicks = [minY, Math.round((minY + maxY) / 2), maxY];

  const firstClock = points.length > 0 ? formatClock(points[0].ts) : '--:--';
  const midClock = points.length > 2 ? formatClock(points[Math.floor(points.length / 2)].ts) : '';
  const lastClock = points.length > 0 ? formatClock(points[points.length - 1].ts) : '--:--';

  return (
    <div className="canopy-temp-card" aria-label="Live Temperature Target Band">
      <div className="canopy-temp-top">
        <div className="canopy-temp-title-wrap">
          <span className="canopy-mini-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M10 3a2 2 0 0 0-2 2v6.2a3.5 3.5 0 1 0 4 0V5a2 2 0 0 0-2-2Z" />
              <circle cx="10" cy="14" r="1.2" fill="currentColor" />
            </svg>
          </span>
          <span className="canopy-card-label">{t('sensors.temperature')}</span>
        </div>

        <button
          type="button"
          className="canopy-period-pill"
          onClick={onInspectDetail}
          title={t('sensors.tempAnalyticsTitle')}
        >
          <span>
            {connectionState === 'disconnected'
              ? t('status.offline')
              : connectionState !== 'connected' || !hasReading
                ? t('status.waiting')
                : isHardware
                  ? t('status.hardwareLive')
                  : t('status.simulatedDemo')}
          </span>
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="canopy-temp-metric-row">
        <div>
          <div className="canopy-temp-big">
            {currentTemp !== null ? `${currentTemp.toFixed(1)}°C` : '--°C'}
          </div>
          <span className="canopy-temp-sub">
            {hasReading ? t('status.current') : connectionState === 'disconnected' ? t('status.connectionLost') : t('status.connecting')}
          </span>
        </div>

        <div className="canopy-legend-row">
          <span className="canopy-legend-item">
            <span className="canopy-dot is-inside" />
            {t('sensors.inside')}
          </span>
          <span className="canopy-legend-item">
            <span className="canopy-dot is-band" />
            {resolvedTargetLabel} ({targetMin}–{targetMax}°C)
          </span>
        </div>
      </div>

      <div className="canopy-temp-chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="canopy-temp-svg" role="img" aria-label="Temperature vs Target Band">
          {/* Horizontal hairline gridlines & Y ticks */}
          {yTicks.map((tv) => {
            const ty = toY(tv);
            return (
              <g key={tv}>
                <line x1={padL} y1={ty} x2={W - padR} y2={ty} stroke="#ECEEE8" strokeWidth="1" />
                <text x={padL - 7} y={ty + 3.5} textAnchor="end" className="canopy-axis-txt">
                  {tv}
                </text>
              </g>
            );
          })}

          {/* Shaded Target Range Band (CANOPY OS signature soft citrus-cream band) */}
          <rect
            x={padL}
            y={bandTopY}
            width={plotW}
            height={Math.max(4, bandBotY - bandTopY)}
            rx="6"
            fill="#F2F7CE"
            fillOpacity="0.62"
          />

          {/* Live Curve */}
          {curvePath && (
            <path
              d={curvePath}
              fill="none"
              stroke="#1A221B"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Peak / Callout marker when live points exist */}
          {focusPoint && (
            <g>
              <line
                x1={focusPoint.x}
                y1={padT + 2}
                x2={focusPoint.x}
                y2={H - padB}
                stroke="#B5BDB3"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={focusPoint.x}
                cy={focusPoint.y}
                r="4.2"
                fill="#22864B"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <g
                transform={`translate(${Math.min(W - 76, Math.max(padL, focusPoint.x - 32))}, 2)`}
              >
                <rect width="64" height="26" rx="7" fill="#FFFFFF" stroke="#E5E8DF" />
                <text x="32" y="12.5" textAnchor="middle" className="canopy-call-val">
                  {focusPoint.val.toFixed(1)}°C
                </text>
                <text x="32" y="22.5" textAnchor="middle" className="canopy-call-ts">
                  {formatClock(focusPoint.ts) || t('status.peak')}
                </text>
              </g>
            </g>
          )}

          {points.length === 0 && (
            <text x={padL + plotW / 2} y={padT + plotH / 2 + 4} textAnchor="middle" className="canopy-axis-txt">
              {connectionState === 'disconnected' ? t('sensors.backendDisconnected') : t('sensors.waitingTempReadings')}
            </text>
          )}

          {/* X Axis Time Stamps */}
          <text x={padL} y={H - 6} textAnchor="start" className="canopy-axis-txt">
            {firstClock}
          </text>
          {midClock && (
            <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" className="canopy-axis-txt">
              {midClock}
            </text>
          )}
          <text x={W - padR} y={H - 6} textAnchor="end" className="canopy-axis-txt">
            {lastClock}
          </text>
        </svg>
      </div>
    </div>
  );
}
