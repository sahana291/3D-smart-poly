import React, { useEffect, useMemo, useState } from 'react';
import { CROP_CATALOG, CROP_IDS } from '../../data/farmingIntelligenceData';
import { lookupExtendedCropDataset } from '../../data/extendedCropsDataset';
import { calculateProfitEstimate } from '../../utils/farmingDecisionEngine';

const INDIAN_STATES = ['Tamil Nadu', 'Karnataka', 'Kerala', 'Andhra Pradesh', 'Maharashtra', 'Telangana'];

function formatInr(amount) {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '--';
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function buildBaselineInputs(cropId, acres = 1, customName = '') {
  const crop = CROP_CATALOG[cropId] || CROP_CATALOG.tulsi;
  const b = crop.economicsBaseline;
  const extMatch = cropId === 'custom' ? lookupExtendedCropDataset(customName) : null;
  const scale = Number.isFinite(acres) && acres > 0 ? acres : 1;
  const scaleVal = (v) => (v === '' || v === null || v === undefined ? '' : String(Math.round(Number(v) * scale)));

  const baseYield = extMatch?.expectedYieldKgPerAcre ?? b.defaultExpectedYieldKgPerAcre;

  return {
    areaAcres: String(scale),
    seedCost: scaleVal(b.costsPerAcreInr.seedCost),
    fertilizerCost: scaleVal(b.costsPerAcreInr.fertilizerCost),
    soilPrepCost: scaleVal(b.costsPerAcreInr.soilPrepCost),
    irrigationCost: scaleVal(b.costsPerAcreInr.irrigationCost),
    labourCost: scaleVal(b.costsPerAcreInr.labourCost),
    otherCost: scaleVal(b.costsPerAcreInr.otherCost),
    expectedYieldKg: scaleVal(baseYield),
    marketPricePerKg:
      b.defaultMarketPricePerKg === '' || b.defaultMarketPricePerKg === null
        ? ''
        : String(b.defaultMarketPricePerKg),
  };
}

export default function InvestmentProfitEstimator({
  selectedCropId,
  onSelectCrop,
  customCrop,
  telemetry,
}) {
  const [formState, setFormState] = useState(() =>
    buildBaselineInputs(selectedCropId, 1, customCrop?.name || '')
  );
  const [selectedState, setSelectedState] = useState('Tamil Nadu');
  const [marketFeed, setMarketFeed] = useState(null);
  const [loadingMarket, setLoadingMarket] = useState(false);

  const crop = CROP_CATALOG[selectedCropId] || CROP_CATALOG.tulsi;
  const displayCropName =
    selectedCropId === 'custom' && customCrop?.name?.trim()
      ? customCrop.name.trim()
      : crop.name;

  const queryCropKey =
    selectedCropId === 'custom' && customCrop?.name?.trim()
      ? customCrop.name.trim()
      : selectedCropId;

  const fetchMarketPrice = telemetry?.fetchMarketPrice;

  const loadGovtPrices = async (targetCrop, targetState) => {
    if (!fetchMarketPrice) return;
    setLoadingMarket(true);
    try {
      const res = await fetchMarketPrice(targetCrop, targetState);
      setMarketFeed(res);
      if (res?.status === 'OK' && typeof res.average_modal_price_per_kg === 'number') {
        setFormState((prev) => ({
          ...prev,
          marketPricePerKg: String(res.average_modal_price_per_kg),
        }));
      }
    } finally {
      setLoadingMarket(false);
    }
  };

  useEffect(() => {
    loadGovtPrices(queryCropKey, selectedState);
  }, [queryCropKey, selectedState]);

  const handleCropChange = (newCropId) => {
    onSelectCrop(newCropId);
    const acres = Number(formState.areaAcres);
    setFormState(buildBaselineInputs(newCropId, Number.isFinite(acres) && acres > 0 ? acres : 1, customCrop?.name || ''));
  };

  const handleScaleByArea = (newAreaStr) => {
    const nextAcres = Number(newAreaStr);
    if (Number.isFinite(nextAcres) && nextAcres > 0 && (selectedCropId !== 'custom' || lookupExtendedCropDataset(customCrop?.name || ''))) {
      setFormState(buildBaselineInputs(selectedCropId, nextAcres, customCrop?.name || ''));
    } else {
      setFormState((prev) => ({ ...prev, areaAcres: newAreaStr }));
    }
  };

  const updateField = (key) => (e) => {
    setFormState((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const calc = useMemo(() => calculateProfitEstimate(formState), [formState]);

  const costBreakdown = [
    { label: 'Seed', val: calc.costs.seedCost ?? 0 },
    { label: 'Fertilizer', val: calc.costs.fertilizerCost ?? 0 },
    { label: 'Soil Prep', val: calc.costs.soilPrepCost ?? 0 },
    { label: 'Irrigation', val: calc.costs.irrigationCost ?? 0 },
    { label: 'Labour', val: calc.costs.labourCost ?? 0 },
    { label: 'Other', val: calc.costs.otherCost ?? 0 },
  ];

  const maxSummaryBar = Math.max(
    calc.totalCost ?? 0,
    calc.expectedRevenue ?? 0,
    Math.abs(calc.netProfit ?? 0),
    1
  );

  const govtReady = marketFeed?.status === 'OK' && marketFeed.records?.length > 0;
  const officialLinks = marketFeed?.official_links || [
    { name: 'Agmarknet (Govt. of India)', url: 'https://agmarknet.gov.in/' },
    { name: 'e-NAM Mandi Rates', url: 'https://enam.gov.in/web/dashboard/trade-data' },
  ];

  return (
    <div className="afi-stack" data-testid="afi-profit-estimator">
      {/* Live Government Mandi Price Lookup Bar */}
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <span className="afi-eyebrow">AGMARKNET / E-NAM GOVERNMENT MANDI SYNC</span>
            <h2 className="afi-h2">Live Market Selling Price — {displayCropName}</h2>
          </div>

          <div className="afi-head-controls">
            <select
              aria-label="Select State for Mandi Prices"
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="afi-inline-select"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="afi-btn-outline"
              onClick={() => loadGovtPrices(queryCropKey, selectedState)}
              disabled={loadingMarket}
            >
              {loadingMarket ? 'Checking...' : 'Refresh Govt Price'}
            </button>
          </div>
        </div>

        {govtReady ? (
          <div className="afi-govt-strip">
            <div className="afi-govt-avg">
              <span>
                AGMARKNET AVG ({marketFeed.commodity.toUpperCase()} · {marketFeed.scope || selectedState})
              </span>
              <strong>₹{marketFeed.average_modal_price_per_kg} / kg</strong>
              <small>Auto-filled into Selling Price below</small>
            </div>
            <div className="afi-govt-markets">
              {marketFeed.records.slice(0, 3).map((rec, i) => (
                <button
                  key={`${rec.market}-${i}`}
                  type="button"
                  className="afi-mandi-chip"
                  onClick={() =>
                    setFormState((prev) => ({ ...prev, marketPricePerKg: String(rec.modal_price_per_kg) }))
                  }
                >
                  <span>{rec.market} ({rec.district || rec.state})</span>
                  <strong>₹{rec.modal_price_per_kg}/kg</strong>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="afi-govt-links-bar">
            <div className="afi-govt-msg">
              <strong>Government Mandi Feed:</strong>{' '}
              {marketFeed?.configured
                ? marketFeed?.message || `No records today for ${displayCropName} in ${selectedState}.`
                : 'Set SMARTPOLY_GOV_MARKET_API_KEY on server for automatic Agmarknet ₹/kg sync, or open official portals:'}
            </div>
            <div className="afi-govt-portals">
              {officialLinks.map((lnk) => (
                <a
                  key={lnk.url}
                  href={lnk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="afi-btn-terracotta-ghost"
                >
                  {lnk.name} ↗
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Main Profit & Expense Calculator */}
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <span className="afi-eyebrow">YIELD, COST &amp; REVENUE VISUALISER</span>
            <h2 className="afi-h2">Investment &amp; Profit Estimator</h2>
          </div>

          <div className="afi-head-controls">
            <select
              aria-label="Select Crop for Profit Calculation"
              value={selectedCropId}
              onChange={(e) => handleCropChange(e.target.value)}
              className="afi-inline-select"
            >
              {CROP_IDS.map((cid) => (
                <option key={cid} value={cid}>
                  {cid === 'custom' && customCrop?.name?.trim() ? customCrop.name.trim() : CROP_CATALOG[cid].name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="afi-two-col">
          {/* Cost, Yield & Market Price Inputs */}
          <div className="afi-subcard">
            <h3 className="afi-h3">Costs, Expected Yield &amp; Price</h3>
            <div className="afi-form-grid">
              <label className="afi-field">
                <span>Cultivated Area (Acres)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0.1"
                  value={formState.areaAcres}
                  onChange={(e) => handleScaleByArea(e.target.value)}
                />
              </label>

              <label className="afi-field">
                <span>Expected Yield (kg)</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Enter kg"
                  value={formState.expectedYieldKg}
                  onChange={updateField('expectedYieldKg')}
                />
              </label>

              <label className="afi-field">
                <span>Local Market Selling Price (₹/kg)</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="Enter ₹/kg"
                  value={formState.marketPricePerKg}
                  onChange={updateField('marketPricePerKg')}
                />
              </label>

              <label className="afi-field">
                <span>Seed Cost (₹)</span>
                <input type="number" min="0" value={formState.seedCost} onChange={updateField('seedCost')} />
              </label>

              <label className="afi-field">
                <span>Fertilizer / Compost Cost (₹)</span>
                <input type="number" min="0" value={formState.fertilizerCost} onChange={updateField('fertilizerCost')} />
              </label>

              <label className="afi-field">
                <span>Soil Preparation Cost (₹)</span>
                <input type="number" min="0" value={formState.soilPrepCost} onChange={updateField('soilPrepCost')} />
              </label>

              <label className="afi-field">
                <span>Irrigation Cost (₹)</span>
                <input type="number" min="0" value={formState.irrigationCost} onChange={updateField('irrigationCost')} />
              </label>

              <label className="afi-field">
                <span>Labour Cost (₹)</span>
                <input type="number" min="0" value={formState.labourCost} onChange={updateField('labourCost')} />
              </label>

              <label className="afi-field">
                <span>Other Expenses (₹)</span>
                <input type="number" min="0" value={formState.otherCost} onChange={updateField('otherCost')} />
              </label>
            </div>
          </div>

          {/* Summary KPIs + Visual SVG Chart */}
          <div className="afi-subcard">
            <h3 className="afi-h3">Financial Visualisation</h3>

            <div className="afi-finance-kpis">
              <div className="afi-fin-tile">
                <span>TOTAL COST</span>
                <strong className="is-terracotta">{formatInr(calc.totalCost)}</strong>
              </div>
              <div className="afi-fin-tile">
                <span>EXPECTED REVENUE</span>
                <strong>{formatInr(calc.expectedRevenue)}</strong>
              </div>
              <div className="afi-fin-tile is-wide">
                <span>NET PROFIT (REVENUE − COST)</span>
                <strong className={calc.netProfit !== null && calc.netProfit >= 0 ? 'is-olive' : 'is-terracotta'}>
                  {formatInr(calc.netProfit)}
                </strong>
              </div>
            </div>

            <div className="afi-chart-box">
              <svg viewBox="0 0 420 135" className="afi-fin-svg" role="img" aria-label="Revenue, cost, and net profit chart">
                {[
                  { label: 'Expected Revenue', val: calc.expectedRevenue ?? 0, color: '#22864B', y: 18 },
                  { label: 'Cultivation Cost', val: calc.totalCost ?? 0, color: '#D99B26', y: 58 },
                  {
                    label: 'Net Profit',
                    val: Math.max(calc.netProfit ?? 0, 0),
                    color: calc.netProfit !== null && calc.netProfit >= 0 ? '#171C17' : '#D94A6E',
                    y: 98,
                  },
                ].map((bar) => {
                  const widthPx = Math.max(4, Math.round((bar.val / maxSummaryBar) * 215));
                  return (
                    <g key={bar.label}>
                      <text x="0" y={bar.y + 15} className="afi-svg-label">
                        {bar.label}
                      </text>
                      <rect x="122" y={bar.y} width="215" height="22" rx="6" fill="#EDEFE6" />
                      <rect x="122" y={bar.y} width={widthPx} height="22" rx="6" fill={bar.color} />
                      <text x="344" y={bar.y + 15} className="afi-svg-val">
                        {bar.label === 'Net Profit' ? formatInr(calc.netProfit) : formatInr(bar.val > 0 ? bar.val : null)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="afi-cost-shares">
              <h4 className="afi-h4">Cost Share Breakdown</h4>
              <div className="afi-share-list">
                {costBreakdown.map((item) => {
                  const pct = calc.totalCost && calc.totalCost > 0 ? Math.round((item.val / calc.totalCost) * 100) : 0;
                  return (
                    <div key={item.label} className="afi-share-row">
                      <span>{item.label}</span>
                      <div className="afi-share-track">
                        <div className="afi-share-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <strong>{calc.totalCost !== null ? `${formatInr(item.val)} (${pct}%)` : '--'}</strong>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
