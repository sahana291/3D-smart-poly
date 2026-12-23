import React, { useId, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/**
 * Thermal Comparison Chart: Cool-Climate Rose Optimum (15–25°C) vs SMARTPOLY Fan Band (28–32°C)
 * vs Tamil Nadu Plains Summer (>35°C), overlaid with live backend temperature.
 */
export function RoseTemperatureComparisonChart({ liveTemp, hasLiveSensor }) {
  const { t } = useLanguage();
  const minT = 10;
  const maxT = 42;
  const toPct = (tVal) => clamp(((tVal - minT) / (maxT - minT)) * 100, 0, 100);

  const translatedBands = Array.isArray(t('charts.roseBands')) ? t('charts.roseBands') : [];
  const bandGeometry = [
    { start: 15, end: 25, color: '#16A66A' },
    { start: 25, end: 30, color: '#3985E8' },
    { start: 28, end: 32, color: '#E6A23C' },
    { start: 35, end: 41, color: '#E84B87' },
  ];
  const bands = bandGeometry.map((geom, idx) => ({
    ...geom,
    ...(translatedBands[idx] || {}),
  }));

  const livePct = hasLiveSensor && typeof liveTemp === 'number' ? toPct(liveTemp) : null;

  return (
    <div className="rp-thermal-chart">
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">{t('charts.roseTempCompare')}</h3>
        </div>
        {hasLiveSensor && typeof liveTemp === 'number' && (
          <span className={`sp-badge-tone ${liveTemp >= 35 ? 'is-coral' : liveTemp <= 25 ? 'is-emerald' : 'is-amber'}`}>
            {t('charts.roseLiveBackend', { temp: liveTemp.toFixed(2) })}
          </span>
        )}
      </div>

      <div className="rp-thermal-rows">
        {bands.map((b) => {
          const left = toPct(b.start);
          const width = toPct(b.end) - left;
          return (
            <div key={b.label} className="rp-thermal-row">
              <div className="rp-thermal-meta">
                <span className="rp-thermal-name">{b.label}</span>
                <span className="rp-thermal-range" style={{ color: b.color }}>
                  {b.range}
                </span>
              </div>
              <div className="rp-thermal-track">
                <div
                  className="rp-thermal-bar"
                  style={{ left: `${left}%`, width: `${width}%`, backgroundColor: b.color }}
                />
                {livePct !== null && (
                  <div
                    className="rp-thermal-live-line"
                    style={{ left: `${livePct}%` }}
                    title={`Live backend temperature: ${liveTemp.toFixed(2)} °C`}
                  />
                )}
              </div>
              <div className="rp-thermal-note">{b.note}</div>
            </div>
          );
        })}
      </div>

      <div className="rp-thermal-axis">
        <span>10°C</span>
        <span>15°C</span>
        <span>20°C</span>
        <span>25°C</span>
        <span>30°C</span>
        <span>35°C</span>
        <span>40°C</span>
      </div>
    </div>
  );
}

/**
 * Healthy vs Heat-Stressed Rose Botanical SVG Comparison (Section 3).
 */
export function HealthyVsHeatStressedSvg() {
  const { t } = useLanguage();
  const healthyBullets = Array.isArray(t('charts.roseHealthyBullets')) ? t('charts.roseHealthyBullets') : [];
  const stressBullets = Array.isArray(t('charts.roseStressBullets')) ? t('charts.roseStressBullets') : [];

  return (
    <div className="rp-stress-compare">
      <div className="rp-stress-half is-healthy">
        <span className="rp-stress-badge is-green">{t('charts.roseModRange')}</span>
        <svg viewBox="0 0 180 155" className="rp-stress-svg" aria-hidden="true">
          <line x1="20" y1="138" x2="160" y2="138" stroke="#A5C94A" strokeWidth="2.5" />
          {/* Tall vigorous stem */}
          <path d="M 90 138 L 90 42" stroke="#237A45" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M 90 96 L 62 76" stroke="#237A45" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M 90 82 L 118 64" stroke="#237A45" strokeWidth="2.4" strokeLinecap="round" />
          {/* Healthy leaves */}
          <ellipse cx="64" cy="106" rx="14" ry="6.5" transform="rotate(-22 64 106)" fill="#237A45" />
          <ellipse cx="116" cy="100" rx="14" ry="6.5" transform="rotate(22 116 100)" fill="#16A66A" />
          <ellipse cx="56" cy="74" rx="12" ry="5.5" transform="rotate(-25 56 74)" fill="#16A66A" />
          {/* Firm upright side bud */}
          <ellipse cx="122" cy="58" rx="6" ry="9" fill="#E84B87" />
          <path d="M 116 62 L 122 66 L 128 62" stroke="#237A45" strokeWidth="2" fill="none" />
          {/* Full layered bloom */}
          <circle cx="90" cy="34" r="18" fill="#E84B87" />
          <circle cx="90" cy="33" r="12" fill="#D12C6C" />
          <circle cx="90" cy="32" r="6" fill="#A61C51" />
          <circle cx="90" cy="32" r="2.2" fill="#E6A23C" />
        </svg>
        <div className="rp-stress-title">{t('charts.roseHealthyTitle')}</div>
        <ul className="rp-stress-bullets">
          {healthyBullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </div>

      <div className="rp-stress-half is-stressed">
        <span className="rp-stress-badge is-coral">{t('charts.roseHeatRange')}</span>
        <svg viewBox="0 0 180 155" className="rp-stress-svg" aria-hidden="true">
          <line x1="20" y1="138" x2="160" y2="138" stroke="#E6A23C" strokeWidth="2.5" />
          {/* Shorter drooping stem */}
          <path d="M 90 138 Q 92 104 82 78" stroke="#87977C" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M 88 106 Q 108 100 116 112" stroke="#87977C" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          {/* Drooping wilted leaves */}
          <ellipse cx="68" cy="112" rx="11" ry="4.5" transform="rotate(18 68 112)" fill="#A5C94A" />
          <ellipse cx="114" cy="116" rx="10" ry="4.2" transform="rotate(-14 114 116)" fill="#E6A23C" fillOpacity="0.7" />
          {/* Dropped / aborted bud */}
          <ellipse cx="122" cy="133" rx="5.5" ry="3.8" transform="rotate(24 122 133)" fill="#D98BA7" />
          {/* Smaller faded flower head */}
          <circle cx="80" cy="70" r="11" fill="#F09CB9" />
          <circle cx="80" cy="70" r="5.5" fill="#E84B87" />
        </svg>
        <div className="rp-stress-title">{t('charts.roseStressTitle')}</div>
        <ul className="rp-stress-bullets">
          {stressBullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Interactive 5-Stage Rose Growth Visual Simulator (Section 6: Favourable vs Excessive Heat Stress).
 */
export function RoseGrowthSimulatorVisual() {
  const { t } = useLanguage();
  const [scenario, setScenario] = useState('favourable'); // 'favourable' | 'heat'
  const [selectedStage, setSelectedStage] = useState(3); // 0..4

  const isFavourable = scenario === 'favourable';
  const stageTexts = Array.isArray(t('charts.roseStages')) ? t('charts.roseStages') : [];

  const stages = [
    { stemH: isFavourable ? 30 : 22, bud: false, bloom: false },
    { stemH: isFavourable ? 56 : 40, bud: false, bloom: false },
    { stemH: isFavourable ? 76 : 52, bud: true, bloom: false },
    { stemH: isFavourable ? 90 : 60, bud: true, bloom: true },
    { stemH: isFavourable ? 96 : 64, bud: true, bloom: true },
  ].map((s, idx) => ({
    ...s,
    ...(stageTexts[idx] || {}),
  }));

  const active = stages[selectedStage];

  return (
    <div className="sp-panel rp-sim-panel">
      <div className="sp-panel-head">
        <div>
          <h3 className="sp-h3">{t('charts.roseSimTitle')}</h3>
          <span className="sp-panel-meta">
            {t('charts.roseSimSub')}
          </span>
        </div>
      </div>

      <div className="rp-sim-controls">
        <div className="sp-tab-group" role="group" aria-label="Rose Growth Scenario">
          <button
            type="button"
            className={`sp-tab-btn ${isFavourable ? 'is-active' : ''}`}
            onClick={() => setScenario('favourable')}
          >
            {t('charts.roseScenFav')}
          </button>
          <button
            type="button"
            className={`sp-tab-btn ${!isFavourable ? 'is-active-coral' : ''}`}
            onClick={() => setScenario('heat')}
          >
            {t('charts.roseScenHeat')}
          </button>
        </div>
      </div>

      <div className="rp-sim-stages">
        {stages.map((st, idx) => {
          const isCurr = idx === selectedStage;
          const baseY = 122;
          const topY = baseY - st.stemH;
          return (
            <button
              type="button"
              key={st.name || idx}
              onClick={() => setSelectedStage(idx)}
              className={`rp-sim-stage-card ${isCurr ? 'is-selected' : ''} ${!isFavourable ? 'is-heat' : ''}`}
            >
              <span className="rp-sim-idx">{t('charts.stageIdxLabel', { idx: idx + 1 })}</span>
              <svg viewBox="0 0 120 135" className="rp-sim-svg" aria-hidden="true">
                <line x1="16" y1={baseY} x2="104" y2={baseY} stroke={isFavourable ? '#A5C94A' : '#E6A23C'} strokeWidth="2.2" />
                <path
                  d={isFavourable ? `M 60 ${baseY} L 60 ${topY}` : `M 60 ${baseY} Q 64 ${(baseY + topY) / 2} 56 ${topY}`}
                  stroke={isFavourable ? '#237A45' : '#87977C'}
                  strokeWidth="2.8"
                  fill="none"
                  strokeLinecap="round"
                />
                {idx >= 1 && (
                  <>
                    <ellipse
                      cx="45"
                      cy={baseY - st.stemH * 0.45}
                      rx={isFavourable ? 10 : 7.5}
                      ry="4.5"
                      transform={`rotate(${isFavourable ? -22 : 12} 45 ${baseY - st.stemH * 0.45})`}
                      fill={isFavourable ? '#16A66A' : '#A5C94A'}
                    />
                    <ellipse
                      cx="75"
                      cy={baseY - st.stemH * 0.6}
                      rx={isFavourable ? 10 : 7.5}
                      ry="4.5"
                      transform={`rotate(${isFavourable ? 22 : -12} 75 ${baseY - st.stemH * 0.6})`}
                      fill={isFavourable ? '#237A45' : '#E6A23C'}
                      fillOpacity="0.85"
                    />
                  </>
                )}
                {st.bud && !st.bloom && (
                  <ellipse
                    cx={isFavourable ? 60 : 56}
                    cy={topY - 5}
                    rx={isFavourable ? 6 : 4.5}
                    ry={isFavourable ? 9 : 6.5}
                    fill={isFavourable ? '#E84B87' : '#E9A2BA'}
                  />
                )}
                {st.bloom && (
                  <g>
                    <circle
                      cx={isFavourable ? 60 : 56}
                      cy={topY - 4}
                      r={isFavourable ? 14 : 8.5}
                      fill={isFavourable ? '#E84B87' : '#F19BB9'}
                    />
                    <circle
                      cx={isFavourable ? 60 : 56}
                      cy={topY - 4}
                      r={isFavourable ? 7.5 : 4.2}
                      fill={isFavourable ? '#B4285F' : '#E84B87'}
                    />
                    {idx === 4 && (
                      <line x1="36" y1={baseY - 14} x2="84" y2={baseY - 14} stroke="#E6A23C" strokeWidth="1.4" strokeDasharray="3 3" />
                    )}
                  </g>
                )}
              </svg>
              <strong className="rp-sim-name">{st.name}</strong>
              <span className="rp-sim-desc">{isFavourable ? st.fav : st.heat}</span>
            </button>
          );
        })}
      </div>

      <div className="rp-sim-summary">
        <strong>{t('charts.roseSelected', { name: active.name, mode: isFavourable ? t('charts.roseFavWord') : t('charts.roseHeatWord') })}</strong>{' '}
        {isFavourable ? active.fav : active.heat}
      </div>
    </div>
  );
}

/**
 * Grouped Bar Chart comparing Open-Field vs Protected Polyhouse Rose Economics (Section 7).
 */
export function RoseEconomicsChart({ openField, polyhouse }) {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState(null);
  const gOpen = useId();
  const gPoly = useId();

  const metrics = [
    { key: 'gross', label: t('charts.revGross'), openVal: openField.gross, polyVal: polyhouse.gross },
    { key: 'opex', label: t('charts.roseOpCost'), openVal: openField.opex, polyVal: polyhouse.opex },
    { key: 'net', label: t('charts.roseEstNet'), openVal: openField.net, polyVal: polyhouse.net },
  ];

  const maxAbs = Math.max(
    100000,
    ...metrics.flatMap((m) => [Math.abs(m.openVal), Math.abs(m.polyVal)])
  );

  const width = 560;
  const height = 260;
  const padL = 76;
  const padR = 20;
  const padT = 28;
  const padB = 44;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const hasNeg = openField.net < 0 || polyhouse.net < 0;
  const baselineY = padT + plotH * (hasNeg ? 0.72 : 1.0);
  const scalePos = (v) => (v / maxAbs) * (baselineY - padT);
  const colW = plotW / metrics.length;

  const fmtLakh = (v) => {
    const abs = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
    return `${sign}₹${Math.round(abs / 1000)}k`;
  };

  return (
    <div className="sp-rev-chart-wrap" onMouseLeave={() => setHovered(null)}>
      <div className="sp-chart-head">
        <span className="sp-chart-title">{t('charts.roseEconChartTitle')}</span>
        <span className="sp-chart-live-read">
          {hovered ? `${hovered.title}: ₹${Math.round(hovered.val).toLocaleString('en-IN')}` : t('charts.roseEconLegend')}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="sp-rev-svg" role="img" aria-label="Open-field vs Polyhouse Rose Economics Chart">
        <defs>
          <linearGradient id={gOpen} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#609DF0" />
            <stop offset="100%" stopColor="#3985E8" />
          </linearGradient>
          <linearGradient id={gPoly} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#26BD7E" />
            <stop offset="100%" stopColor="#16A66A" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((t) => {
          const gy = baselineY - t * (baselineY - padT);
          const gv = t * maxAbs;
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={width - padR} y2={gy} stroke="#EAECE4" strokeWidth="1" />
              <text x={padL - 8} y={gy + 4} textAnchor="end" className="sp-axis-txt">
                {fmtLakh(gv)}
              </text>
            </g>
          );
        })}

        <line x1={padL} y1={baselineY} x2={width - padR} y2={baselineY} stroke="#202820" strokeWidth="1.4" />

        {metrics.map((m, i) => {
          const cx = padL + colW * (i + 0.5);
          const barW = 38;

          const hOpen = Math.abs(scalePos(m.openVal));
          const yOpen = m.openVal >= 0 ? baselineY - hOpen : baselineY;

          const hPoly = Math.abs(scalePos(m.polyVal));
          const yPoly = m.polyVal >= 0 ? baselineY - hPoly : baselineY;

          return (
            <g key={m.key}>
              <rect
                x={cx - barW - 4}
                y={yOpen}
                width={barW}
                height={Math.max(4, hOpen)}
                rx="4"
                fill={m.key === 'opex' ? '#E84B87' : `url(#${gOpen})`}
                fillOpacity={m.key === 'opex' ? '0.68' : '1'}
                className="sp-rev-bar"
                onMouseEnter={() => setHovered({ title: `${t('charts.roseOpenField')} ${m.label}`, val: m.openVal })}
              />
              <rect
                x={cx + 4}
                y={yPoly}
                width={barW}
                height={Math.max(4, hPoly)}
                rx="4"
                fill={m.key === 'opex' ? '#E84B87' : `url(#${gPoly})`}
                className="sp-rev-bar"
                onMouseEnter={() => setHovered({ title: `${t('charts.rosePolyhouse')} ${m.label}`, val: m.polyVal })}
              />

              <text x={cx - barW / 2 - 4} y={m.openVal >= 0 ? yOpen - 6 : yOpen + hOpen + 13} textAnchor="middle" fill="#2464B8" className="sp-rev-val">
                {fmtLakh(m.openVal)}
              </text>
              <text x={cx + barW / 2 + 4} y={m.polyVal >= 0 ? yPoly - 6 : yPoly + hPoly + 13} textAnchor="middle" fill="#118252" className="sp-rev-val">
                {fmtLakh(m.polyVal)}
              </text>

              <text x={cx} y={height - 14} textAnchor="middle" className="sp-rev-lbl">
                {m.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
