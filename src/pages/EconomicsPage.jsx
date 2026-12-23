import React, { useEffect, useState } from 'react';
import { RevenueBarChart } from '../components/visuals/TelemetryCharts';
import { RoseEconomicsChart } from '../components/rose/RoseVisuals';
import { useLanguage } from '../i18n/LanguageContext';

const LIVE_MANDI_CROPS = [
  { id: 'tomato', label: 'Tomato' },
  { id: 'brinjal', label: 'Brinjal' },
  { id: 'chilli', label: 'Green Chilli' },
  { id: 'okra', label: 'Okra (Bhindi)' },
  { id: 'cucumber', label: 'Cucumber' },
  { id: 'spinach', label: 'Spinach' },
  { id: 'tulsi', label: 'Tulsi' },
];

const SAMPLE_ROSE_ECONOMICS = {
  openField: {
    setup: 150000,
    opex: 120000,
    gross: 400000,
    net: 280000,
    yieldLabel: '~4.0 lakh flowers / acre / yr',
    priceLabel: '₹1.00 / flower (avg)',
  },
  polyhouse: {
    setup: 5080000,
    opex: 550000,
    gross: 2160000,
    net: 1610000,
    yieldLabel: '~3.6 lakh stems / acre / yr',
    priceLabel: '₹6.00 / stem (avg)',
  },
};

const AGRICULTURAL_SOURCES = [
  {
    institution: 'Tamil Nadu Agricultural University (TNAU)',
    title: 'Agritech Portal — Medicinal Crops (Tulsi) & Floriculture (Rose)',
    url: 'https://agritech.tnau.ac.in/horticulture/horti_medicinal_crops_tulsi.html',
    urlLabel: 'agritech.tnau.ac.in',
  },
  {
    institution: 'Open Government Data India (Agmarknet)',
    title: 'Current Daily Price of Commodities across Indian Mandis',
    url: 'https://agmarknet.gov.in/',
    urlLabel: 'agmarknet.gov.in',
  },
  {
    institution: 'National Horticulture Board (NHB)',
    title: 'Polyhouse Cost Norms & Protected Cultivation Benchmarks',
    url: 'https://nhb.gov.in/',
    urlLabel: 'nhb.gov.in',
  },
];

export default function EconomicsPage({ crop = 'tulsi', telemetry }) {
  const { t } = useLanguage();
  const isRose = crop === 'rose';
  const fetchMarketPrice = telemetry?.fetchMarketPrice;

  const [mandiCrop, setMandiCrop] = useState('tomato');
  const [mandiState, setMandiState] = useState('Tamil Nadu');
  const [mandiData, setMandiData] = useState(null);
  const [loadingMandi, setLoadingMandi] = useState(false);

  const loadMandi = async (targetCrop, targetState) => {
    if (!fetchMarketPrice) return;
    setLoadingMandi(true);
    try {
      const res = await fetchMarketPrice(targetCrop, targetState);
      setMandiData(res);
    } finally {
      setLoadingMandi(false);
    }
  };

  useEffect(() => {
    loadMandi(mandiCrop, mandiState);
  }, [mandiCrop, mandiState]);

  const mandiOk = mandiData?.status === 'OK' && mandiData.records?.length > 0;

  return (
    <main className="canopy-subpage" aria-label={isRose ? t('economics.roseTitle') : t('economics.tulsiTitle')}>
      <div className="sp-container">
        <div className="canopy-page-head">
          <div>
            <span className="sp-eyebrow">
              {isRose ? t('economics.roseEyebrow') : t('economics.tulsiEyebrow')}
            </span>
            <h1 className="canopy-sub-h1">{isRose ? t('economics.roseTitle') : t('economics.tulsiTitle')}</h1>
          </div>
        </div>

        {/* Live Government Mandi Benchmark Panel (Automated via Backend Agmarknet Key) */}
        <section className="sp-panel">
          <div className="sp-panel-head">
            <div>
              <h2 className="sp-h3">{t('economics.mandiTitle')}</h2>
              <span className="sp-panel-meta">
                {mandiOk
                  ? `${mandiData.commodity} · ${mandiData.scope || (t(`farming.options.states.${mandiState}`) || mandiState)}`
                  : mandiData?.message || t('economics.mandiSubDefault')}
              </span>
            </div>

            <div className="afi-head-controls">
              <select
                aria-label="Mandi Commodity"
                value={mandiCrop}
                onChange={(e) => setMandiCrop(e.target.value)}
                className="afi-inline-select"
              >
                {LIVE_MANDI_CROPS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Mandi State"
                value={mandiState}
                onChange={(e) => setMandiState(e.target.value)}
                className="afi-inline-select"
              >
                {['Tamil Nadu', 'Karnataka', 'Kerala', 'Andhra Pradesh', 'Maharashtra'].map((st) => (
                  <option key={st} value={st}>
                    {t(`farming.options.states.${st}`) || st}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="afi-btn-outline"
                onClick={() => loadMandi(mandiCrop, mandiState)}
                disabled={loadingMandi}
              >
                {loadingMandi ? t('status.syncing') : t('economics.syncMandi')}
              </button>
            </div>
          </div>

          {mandiOk ? (
            <div className="afi-govt-strip">
              <div className="afi-govt-avg">
                <span>{t('economics.liveAvgRate', { commodity: mandiData.commodity.toUpperCase() })}</span>
                <strong>₹{mandiData.average_modal_price_per_kg} / kg</strong>
                <small>{mandiData.records[0]?.arrival_date || t('economics.latestArrival')}</small>
              </div>
              <div className="afi-govt-markets">
                {mandiData.records.slice(0, 4).map((rec, i) => (
                  <div key={`${rec.market}-${i}`} className="afi-mandi-chip">
                    <span>{rec.market} ({rec.state})</span>
                    <strong>₹{rec.modal_price_per_kg}/kg</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="afi-govt-links-bar">
              <div className="afi-govt-msg">
                <strong>{t('economics.feedStatusLabel')}</strong>{' '}
                {mandiData?.configured
                  ? mandiData?.message || t('economics.noUploadMsg')
                  : t('economics.keyMissingMsg')}
              </div>
              <div className="afi-govt-portals">
                <a href="https://agmarknet.gov.in/" target="_blank" rel="noreferrer" className="afi-btn-terracotta-ghost">
                  {t('economics.agmarknetPortal')}
                </a>
                <a href="https://enam.gov.in/web/dashboard/trade-data" target="_blank" rel="noreferrer" className="afi-btn-terracotta-ghost">
                  {t('economics.enamPortal')}
                </a>
              </div>
            </div>
          )}
        </section>

        {!isRose ? (
          <div className="sp-econ-grid">
            <div className="sp-panel sp-econ-left">
              <div className="sp-panel-head">
                <div>
                  <h2 className="sp-h3">{t('economics.tulsiSampleTitle')}</h2>
                  <span className="sp-panel-meta">{t('economics.tulsiSampleSub')}</span>
                </div>
                <span className="sp-badge-tone is-green">{t('economics.tulsiBadge')}</span>
              </div>

              <div className="sp-econ-kpis">
                <div className="sp-econ-kpi is-green">
                  <span className="sp-econ-lbl">{t('economics.grossRev')}</span>
                  <span className="sp-econ-num">₹90,000</span>
                  <span className="sp-econ-sub">{t('economics.tulsiGrossSub')}</span>
                </div>

                <div className="sp-econ-kpi is-coral">
                  <span className="sp-econ-lbl">{t('economics.expenses')}</span>
                  <span className="sp-econ-num">₹5,425</span>
                  <span className="sp-econ-sub">{t('economics.tulsiExpSub')}</span>
                </div>

                <div className="sp-econ-kpi is-emerald">
                  <span className="sp-econ-lbl">{t('economics.netIncome')}</span>
                  <span className="sp-econ-num">₹84,575</span>
                  <span className="sp-econ-sub">{t('economics.tulsiNetSub')}</span>
                </div>
              </div>

              <div className="sp-sample-ledger">
                <div className="sp-sample-row">
                  <span>{t('economics.avgFieldYield')}</span>
                  <strong>{t('economics.avgFieldYieldVal')}</strong>
                </div>
                <div className="sp-sample-row">
                  <span>{t('economics.harvestWindow')}</span>
                  <strong>{t('economics.harvestWindowVal')}</strong>
                </div>
              </div>
            </div>

            <div className="sp-panel sp-econ-right">
              <div className="sp-panel-head">
                <h3 className="sp-h3">{t('economics.tulsiChartTitle')}</h3>
                <span className="sp-badge-tone is-green">{t('economics.tnauSampleTag')}</span>
              </div>

              <RevenueBarChart
                grossRevenue={90000}
                expenses={5425}
                netProfit={84575}
                showHistoricalOverlay={false}
              />
            </div>
          </div>
        ) : (
          <div className="sp-econ-grid">
            <div className="sp-panel sp-econ-left">
              <div className="sp-panel-head">
                <div>
                  <h2 className="sp-h3">{t('economics.roseSampleTitle')}</h2>
                  <span className="sp-panel-meta">{t('economics.roseSampleSub')}</span>
                </div>
                <span className="sp-badge-tone is-green">{t('economics.roseBadge')}</span>
              </div>

              <div className="rp-econ-compare-kpis">
                <div className="rp-econ-col-kpi is-blue">
                  <span className="sp-econ-lbl">{t('economics.roseOpenNet')}</span>
                  <span className="sp-econ-num">₹2.80 L</span>
                  <span className="sp-econ-sub">{t('economics.roseOpenSub')}</span>
                </div>
                <div className="rp-econ-col-kpi is-emerald">
                  <span className="sp-econ-lbl">{t('economics.rosePolyNet')}</span>
                  <span className="sp-econ-num">₹16.10 L</span>
                  <span className="sp-econ-sub">{t('economics.rosePolySub')}</span>
                </div>
              </div>

              <div className="sp-sample-ledger">
                <div className="sp-sample-row">
                  <span>{t('economics.roseOpenYieldLabel')}</span>
                  <strong>{SAMPLE_ROSE_ECONOMICS.openField.yieldLabel} · {SAMPLE_ROSE_ECONOMICS.openField.priceLabel}</strong>
                </div>
                <div className="sp-sample-row">
                  <span>{t('economics.rosePolyYieldLabel')}</span>
                  <strong>{SAMPLE_ROSE_ECONOMICS.polyhouse.yieldLabel} · {SAMPLE_ROSE_ECONOMICS.polyhouse.priceLabel}</strong>
                </div>
              </div>
            </div>

            <div className="sp-panel sp-econ-right">
              <RoseEconomicsChart
                openField={SAMPLE_ROSE_ECONOMICS.openField}
                polyhouse={SAMPLE_ROSE_ECONOMICS.polyhouse}
              />
            </div>
          </div>
        )}

        <div className="sp-panel sp-table-panel">
          <div className="sp-panel-head">
            <h3 className="sp-h3">{t('economics.sourcesTitle')}</h3>
          </div>
          <table className="sp-table">
            <thead>
              <tr>
                <th>{t('economics.thInst')}</th>
                <th>{t('economics.thRef')}</th>
                <th>{t('economics.thPortal')}</th>
              </tr>
            </thead>
            <tbody>
              {AGRICULTURAL_SOURCES.map((src) => (
                <tr key={src.url}>
                  <td className="sp-td-key">{src.institution}</td>
                  <td>{src.title}</td>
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
      </div>
    </main>
  );
}
