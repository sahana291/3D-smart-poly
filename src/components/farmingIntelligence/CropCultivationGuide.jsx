import React, { useMemo, useState } from 'react';
import {
  CROP_CATALOG,
  CROP_CATEGORIES,
  CROP_IDS,
} from '../../data/farmingIntelligenceData';
import { lookupExtendedCropDataset } from '../../data/extendedCropsDataset';
import CropThumbnail from './CropThumbnail';

function GuideRow({ title, stepNumber, children, defaultOpen = false }) {
  return (
    <details className="afi-guide-row" open={defaultOpen}>
      <summary className="afi-guide-row-summary">
        <span className="afi-guide-title-wrap">
          <span className="afi-guide-icon" aria-hidden="true">{stepNumber}</span>
          <span>{title}</span>
        </span>
        <span className="afi-guide-chevron" aria-hidden="true">&#9662;</span>
      </summary>
      <div className="afi-guide-row-body">{children}</div>
    </details>
  );
}

export default function CropCultivationGuide({
  selectedCropId,
  onSelectCrop,
  customCrop,
  onUpdateCustomCrop,
  onResetCustomCrop,
  onGoToProfit,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [expandAllKey, setExpandAllKey] = useState(0);
  const [allExpanded, setAllExpanded] = useState(false);

  const builtInCropIds = useMemo(
    () => CROP_IDS.filter((cid) => cid !== 'custom'),
    []
  );

  const filteredCropIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return builtInCropIds.filter((cid) => {
      const c = CROP_CATALOG[cid];
      const catOk = selectedCategory === 'All' || c.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.botanicalName.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase().includes(q)))
      );
    });
  }, [builtInCropIds, searchQuery, selectedCategory]);

  const datasetMatch = useMemo(
    () => lookupExtendedCropDataset(customCrop?.name || ''),
    [customCrop?.name]
  );

  const baseCrop = CROP_CATALOG[selectedCropId] || CROP_CATALOG.tulsi;
  const isCustom = selectedCropId === 'custom';

  const activeCrop = useMemo(() => {
    if (!isCustom) return baseCrop;
    const tMin = customCrop.tempMinC !== '' ? Number(customCrop.tempMinC) : datasetMatch?.tempRangeC?.[0] ?? null;
    const tMax = customCrop.tempMaxC !== '' ? Number(customCrop.tempMaxC) : datasetMatch?.tempRangeC?.[1] ?? null;
    const days = customCrop.growingDurationDays !== '' ? Number(customCrop.growingDurationDays) : null;

    const customStages =
      days && Number.isFinite(days) && days > 0
        ? [
            { stage: '1. Sow Seeds', duration: `Days 1–${Math.max(4, Math.round(days * 0.12))}` },
            { stage: '2. Young Plants', duration: `Days ${Math.max(5, Math.round(days * 0.13))}–${Math.round(days * 0.35)}` },
            { stage: '3. Leaf & Stem Growth', duration: `Days ${Math.round(days * 0.36)}–${Math.round(days * 0.68)}` },
            { stage: '4. Flowering & Maturity', duration: `Days ${Math.round(days * 0.69)}–${Math.round(days * 0.85)}` },
            { stage: '5. Ready to Harvest', duration: `~${days} days` },
          ]
        : datasetMatch?.growthStages || [];

    const tempSentence =
      typeof tMin === 'number' && typeof tMax === 'number'
        ? `${customCrop.name?.trim() || 'This crop'} generally grows well when temperatures stay between approximately ${tMin}°C and ${tMax}°C, depending on variety and local season.`
        : baseCrop.guide.suitableTemperature;

    return {
      ...baseCrop,
      name: customCrop.name?.trim() || datasetMatch?.name || 'Custom Crop',
      botanicalName: datasetMatch?.botanicalName || 'Custom Entry',
      category: datasetMatch?.category || 'Custom',
      emoji: datasetMatch?.emoji || baseCrop.emoji,
      photoUrl: datasetMatch?.photoUrl || baseCrop.photoUrl,
      sourceCitation: datasetMatch?.sourceCitation || baseCrop.sourceCitation,
      waterDemandLevel: customCrop.waterDemandLevel || datasetMatch?.waterDemandLevel || 'Moderate',
      plantSpacing: customCrop.plantSpacing?.trim() || datasetMatch?.plantSpacing || baseCrop.plantSpacing,
      soilPhRange: datasetMatch?.soilPhRange || null,
      tempRangeC: typeof tMin === 'number' && typeof tMax === 'number' ? [tMin, tMax] : null,
      guide: {
        ...baseCrop.guide,
        introduction:
          datasetMatch?.guide?.introduction ||
          `${customCrop.name?.trim() || 'This custom crop'} allows you to keep all growing, watering, and harvest notes together in one easy-to-read sheet.`,
        suitableSoil:
          customCrop.idealSoilType?.trim() ||
          datasetMatch?.guide?.suitableSoil ||
          baseCrop.guide.suitableSoil,
        soilPh: datasetMatch?.guide?.soilPh || baseCrop.guide.soilPh,
        suitableTemperature: tempSentence,
        humidity: datasetMatch?.guide?.humidity || baseCrop.guide.humidity,
        sunlight: datasetMatch?.guide?.sunlight || baseCrop.guide.sunlight,
        watering: datasetMatch?.guide?.watering || `${customCrop.waterDemandLevel || 'Moderate'} watering based on root moisture.`,
        fertilizer: datasetMatch?.guide?.fertilizer || baseCrop.guide.fertilizer,
        landPreparation: datasetMatch?.guide?.landPreparation || baseCrop.guide.landPreparation,
        seedSelectionAndSowing: customCrop.seedSowing?.trim() || datasetMatch?.guide?.seedSelectionAndSowing || baseCrop.guide.seedSelectionAndSowing,
        plantSpacing:
          customCrop.plantSpacing?.trim()
            ? `Space plants at approximately ${customCrop.plantSpacing.trim()} so every plant receives good airflow and light.`
            : datasetMatch?.guide?.plantSpacing || baseCrop.guide.plantSpacing,
        growingStages: customStages,
        pestsAndDiseases: datasetMatch?.guide?.pestsAndDiseases || baseCrop.guide.pestsAndDiseases,
        harvesting:
          customCrop.harvestingPeriod?.trim() ||
          (days && Number.isFinite(days) && days > 0 ? `The expected harvest cycle is around ${days} days from planting.` : datasetMatch?.guide?.harvesting || baseCrop.guide.harvesting),
        practicalTips: datasetMatch?.guide?.practicalTips || baseCrop.guide.practicalTips,
      },
    };
  }, [isCustom, baseCrop, customCrop, datasetMatch]);

  const handleCustomField = (field) => (e) => onUpdateCustomCrop(field, e.target.value);

  const handleToggleAll = () => {
    setAllExpanded((prev) => !prev);
    setExpandAllKey((k) => k + 1);
  };

  return (
    <div className="afi-stack" data-testid="afi-cultivation-guide">
      {/* Compact, Well-Aligned Crop Picker */}
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <span className="afi-eyebrow">FARMER CULTIVATION HANDBOOK · {builtInCropIds.length} CROPS</span>
            <h2 className="afi-h2">Select a Crop</h2>
          </div>

          <div className="afi-head-controls">
            <div className="afi-search-wrap">
              <input
                type="search"
                className="afi-search-input"
                placeholder="Search any crop (Tomato, Banana, Tulsi, Rose, Ragi...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search crops by name or category"
              />
            </div>
            <button
              type="button"
              className={`afi-btn-outline ${isCustom ? 'is-selected' : ''}`}
              onClick={() => onSelectCrop('custom')}
            >
              + Custom Crop
            </button>
          </div>
        </div>

        <div className="afi-cat-bar" role="tablist" aria-label="Filter Crop Guide by Category">
          {CROP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              className={`afi-cat-pill ${selectedCategory === cat ? 'is-active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {filteredCropIds.length > 0 ? (
          <div className="afi-crop-picker-scroll" role="list" aria-label="Crop Selector">
            {filteredCropIds.map((cid) => {
              const crop = CROP_CATALOG[cid];
              const isSelected = selectedCropId === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  role="listitem"
                  className={`afi-crop-tile ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => onSelectCrop(cid)}
                  aria-pressed={isSelected}
                >
                  <CropThumbnail crop={crop} className="afi-tile-thumb" variant="mini" />
                  <div className="afi-tile-info">
                    <span className="afi-tile-name">{crop.name}</span>
                    <span className="afi-tile-cat">{crop.category}</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="afi-empty-note">
            No built-in crop matched &ldquo;{searchQuery}&rdquo;.{' '}
            <button
              type="button"
              className="afi-btn-outline"
              onClick={() => {
                onUpdateCustomCrop('name', searchQuery.trim());
                onSelectCrop('custom');
                setSearchQuery('');
              }}
            >
              Add &ldquo;{searchQuery.trim()}&rdquo; as Custom Crop →
            </button>
          </div>
        )}

        {isCustom && (
          <div className="afi-custom-builder">
            <div className="afi-card-head">
              <div>
                <h3 className="afi-h3">Custom Crop Details</h3>
                <span className="afi-meta-text">
                  Enter details for any specialty crop not listed above:
                </span>
              </div>
              <button type="button" className="afi-btn-outline" onClick={onResetCustomCrop}>
                Clear Custom Fields
              </button>
            </div>

            <div className="afi-custom-grid">
              <label className="afi-field">
                <span>Crop Name</span>
                <input
                  type="text"
                  placeholder="e.g. Drumstick, Cardamom, Dragon Fruit"
                  value={customCrop.name}
                  onChange={handleCustomField('name')}
                />
              </label>

              <label className="afi-field">
                <span>Suitable Soil</span>
                <input
                  type="text"
                  placeholder="e.g. Well-drained loamy soil"
                  value={customCrop.idealSoilType}
                  onChange={handleCustomField('idealSoilType')}
                />
              </label>

              <label className="afi-field">
                <span>Min Temp (°C)</span>
                <input
                  type="number"
                  placeholder="e.g. 20"
                  value={customCrop.tempMinC}
                  onChange={handleCustomField('tempMinC')}
                />
              </label>

              <label className="afi-field">
                <span>Max Temp (°C)</span>
                <input
                  type="number"
                  placeholder="e.g. 32"
                  value={customCrop.tempMaxC}
                  onChange={handleCustomField('tempMaxC')}
                />
              </label>

              <label className="afi-field">
                <span>Water Need</span>
                <select value={customCrop.waterDemandLevel} onChange={handleCustomField('waterDemandLevel')}>
                  <option value="Low">Low (Dry-tolerant)</option>
                  <option value="Moderate">Moderate (Regular watering)</option>
                  <option value="High">High (Frequent moisture)</option>
                </select>
              </label>

              <label className="afi-field">
                <span>Total Days to Harvest</span>
                <input
                  type="number"
                  min="15"
                  placeholder="e.g. 75"
                  value={customCrop.growingDurationDays}
                  onChange={handleCustomField('growingDurationDays')}
                />
              </label>

              <label className="afi-field">
                <span>Plant Spacing</span>
                <input
                  type="text"
                  placeholder="e.g. 45 × 30 cm"
                  value={customCrop.plantSpacing}
                  onChange={handleCustomField('plantSpacing')}
                />
              </label>

              <label className="afi-field">
                <span>Harvest Note</span>
                <input
                  type="text"
                  placeholder="e.g. Pick when tender and bright green"
                  value={customCrop.harvestingPeriod}
                  onChange={handleCustomField('harvestingPeriod')}
                />
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Aligned Farmer Cultivation Guide Card */}
      <section className="afi-card afi-handbook-card">
        <div className="afi-handbook-hero">
          <div className="afi-handbook-photo-wrap">
            <CropThumbnail crop={activeCrop} className="afi-handbook-photo" variant="hero" />
          </div>

          <div className="afi-handbook-head">
            <div className="afi-handbook-title-bar">
              <div>
                <span className="afi-eyebrow">{activeCrop.category.toUpperCase()}</span>
                <h3 className="afi-handbook-title">{activeCrop.name}</h3>
                <p className="afi-botanical">{activeCrop.botanicalName}</p>
              </div>

              <div className="afi-card-actions">
                <button
                  type="button"
                  className="afi-btn-outline"
                  onClick={handleToggleAll}
                >
                  {allExpanded ? 'Collapse All' : 'Expand All 15 Sections'}
                </button>
                <button
                  type="button"
                  className="afi-btn-terracotta-ghost"
                  onClick={() => onGoToProfit(activeCrop.id)}
                >
                  Check Profit &amp; Price →
                </button>
              </div>
            </div>

            <p className="afi-handbook-lead">{activeCrop.guide.introduction}</p>

            <div className="afi-handbook-facts">
              <div className="afi-fact-box">
                <span>TEMPERATURE</span>
                <strong>
                  {Array.isArray(activeCrop.tempRangeC)
                    ? `${activeCrop.tempRangeC[0]}–${activeCrop.tempRangeC[1]}°C`
                    : 'Custom'}
                </strong>
              </div>
              <div className="afi-fact-box">
                <span>SOIL pH</span>
                <strong>
                  {Array.isArray(activeCrop.soilPhRange)
                    ? `${activeCrop.soilPhRange[0]}–${activeCrop.soilPhRange[1]}`
                    : 'Test soil'}
                </strong>
              </div>
              <div className="afi-fact-box">
                <span>WATER NEED</span>
                <strong>{activeCrop.waterDemandLevel}</strong>
              </div>
              <div className="afi-fact-box">
                <span>PLANT SPACING</span>
                <strong>{activeCrop.plantSpacing}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Single-Column Aligned Sections Grouped by Farming Phase */}
        <div className="afi-handbook-groups" key={`${activeCrop.id}-${expandAllKey}`}>
          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">Part 1 · Growing Conditions &amp; Climate</h4>
            <div className="afi-guide-list">
              <GuideRow title="Crop Introduction" stepNumber="01" defaultOpen={true}>
                <p>{activeCrop.guide.introduction}</p>
              </GuideRow>
              <GuideRow title="Suitable Soil" stepNumber="02" defaultOpen={true}>
                <p>{activeCrop.guide.suitableSoil}</p>
              </GuideRow>
              <GuideRow title="Soil pH" stepNumber="03" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.soilPh}</p>
              </GuideRow>
              <GuideRow title="Suitable Temperature" stepNumber="04" defaultOpen={true}>
                <p>{activeCrop.guide.suitableTemperature}</p>
              </GuideRow>
              <GuideRow title="Humidity Requirements" stepNumber="05" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.humidity}</p>
              </GuideRow>
              <GuideRow title="Sunlight Requirements" stepNumber="06" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.sunlight}</p>
              </GuideRow>
              <GuideRow title="Watering Instructions" stepNumber="07" defaultOpen={true}>
                <p>{activeCrop.guide.watering}</p>
              </GuideRow>
            </div>
          </div>

          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">Part 2 · Soil Prep, Planting &amp; Growth</h4>
            <div className="afi-guide-list">
              <GuideRow title="Fertilizer Requirements" stepNumber="08" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.fertilizer}</p>
              </GuideRow>
              <GuideRow title="Land Preparation" stepNumber="09" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.landPreparation}</p>
              </GuideRow>
              <GuideRow title="Seed Selection and Sowing" stepNumber="10" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.seedSelectionAndSowing}</p>
              </GuideRow>
              <GuideRow title="Plant Spacing" stepNumber="11" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.plantSpacing}</p>
              </GuideRow>
              <GuideRow title="Growing Stages" stepNumber="12" defaultOpen={true}>
                {Array.isArray(activeCrop.guide.growingStages) && activeCrop.guide.growingStages.length > 0 ? (
                  <div className="afi-stage-row">
                    {activeCrop.guide.growingStages.map((st, idx) => (
                      <div key={st.stage} className="afi-stage-chip">
                        <span className="afi-stage-step">STAGE {idx + 1}</span>
                        <strong>{st.stage}</strong>
                        <span className="afi-stage-dur">{st.duration}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>Enter expected days to harvest above to build stage milestones.</p>
                )}
              </GuideRow>
            </div>
          </div>

          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">Part 3 · Crop Care, Harvest &amp; Practical Advice</h4>
            <div className="afi-guide-list">
              <GuideRow title="Common Pests and Diseases" stepNumber="13" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.pestsAndDiseases}</p>
              </GuideRow>
              <GuideRow title="Harvesting Time and Method" stepNumber="14" defaultOpen={true}>
                <p>{activeCrop.guide.harvesting}</p>
              </GuideRow>
              <GuideRow title="Practical Cultivation Tips" stepNumber="15" defaultOpen={true}>
                <p>{activeCrop.guide.practicalTips}</p>
              </GuideRow>
            </div>
          </div>
        </div>

        <div className="afi-guide-source-foot">
          <span>Reference: {activeCrop.sourceCitation}</span>
        </div>
      </section>
    </div>
  );
}
