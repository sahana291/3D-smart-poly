import React, { useEffect, useState } from 'react';
import SeasonalSoilAdvisor from '../components/farmingIntelligence/SeasonalSoilAdvisor';
import CropCultivationGuide from '../components/farmingIntelligence/CropCultivationGuide';
import InvestmentProfitEstimator from '../components/farmingIntelligence/InvestmentProfitEstimator';

const CUSTOM_CROP_KEY = 'smartpoly_afi_custom_crop_v2';

export const DEFAULT_CUSTOM_CROP = {
  name: '',
  idealSoilType: '',
  tempMinC: '',
  tempMaxC: '',
  waterDemandLevel: 'Moderate',
  growingDurationDays: '',
  plantSpacing: '',
  seedSowing: '',
  harvestingPeriod: '',
};

const TABS = [
  { id: 'advisor', label: '01 · Seasonal Crops' },
  { id: 'guide', label: '02 · Crop Guide' },
  { id: 'profit', label: '03 · Profit & Mandi' },
];

function loadCustomCrop() {
  if (typeof window === 'undefined') return { ...DEFAULT_CUSTOM_CROP };
  try {
    const raw = window.localStorage.getItem(CUSTOM_CROP_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object'
      ? { ...DEFAULT_CUSTOM_CROP, ...parsed }
      : { ...DEFAULT_CUSTOM_CROP };
  } catch {
    return { ...DEFAULT_CUSTOM_CROP };
  }
}

export default function AiFarmingIntelligencePage({ telemetry }) {
  const [activeTab, setActiveTab] = useState('advisor');
  const [selectedCropId, setSelectedCropId] = useState('tulsi');
  const [customCrop, setCustomCrop] = useState(loadCustomCrop);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_CROP_KEY, JSON.stringify(customCrop));
    } catch {
      // Ignore storage quota errors
    }
  }, [customCrop]);

  const handleUpdateCustomCrop = (field, value) => {
    setCustomCrop((prev) => ({ ...prev, [field]: value }));
  };

  const handleResetCustomCrop = () => {
    setCustomCrop({ ...DEFAULT_CUSTOM_CROP });
  };

  const jumpTo = (tabId, cropId) => {
    if (cropId) setSelectedCropId(cropId);
    setActiveTab(tabId);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <main className="afi-page" aria-label="AI Farming">
      <section className="afi-hero">
        <div className="afi-hero-top">
          <div>
            <h1 className="afi-hero-title">AI Farming</h1>
          </div>

          <nav className="afi-tab-bar afi-tab-bar-compact" aria-label="AI Farming Tabs">
            {TABS.map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`afi-tab-btn ${isActive ? 'is-active' : ''}`}
                  onClick={() => setActiveTab(t.id)}
                  aria-pressed={isActive}
                >
                  <span className="afi-tab-title">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      <section className="afi-container">
        {activeTab === 'advisor' && (
          <SeasonalSoilAdvisor
            telemetry={telemetry}
            onInspectCrop={(cid) => jumpTo('guide', cid)}
            onEstimateProfit={(cid) => jumpTo('profit', cid)}
          />
        )}

        {activeTab === 'guide' && (
          <CropCultivationGuide
            selectedCropId={selectedCropId}
            onSelectCrop={setSelectedCropId}
            customCrop={customCrop}
            onUpdateCustomCrop={handleUpdateCustomCrop}
            onResetCustomCrop={handleResetCustomCrop}
            onGoToProfit={(cid) => jumpTo('profit', cid)}
          />
        )}

        {activeTab === 'profit' && (
          <InvestmentProfitEstimator
            selectedCropId={selectedCropId}
            onSelectCrop={setSelectedCropId}
            customCrop={customCrop}
            telemetry={telemetry}
          />
        )}
      </section>
    </main>
  );
}
