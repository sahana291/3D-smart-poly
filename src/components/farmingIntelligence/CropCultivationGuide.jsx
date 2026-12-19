import React, { useMemo, useState } from 'react';
import { CROP_CATALOG, CROP_IDS } from '../../data/farmingIntelligenceData';
import { EXTENDED_CROP_QUICK_CHIPS, lookupExtendedCropDataset } from '../../data/extendedCropsDataset';

function VisualRangeBar({ label, min, max, scaleMin, scaleMax, unit, accent }) {
  const valid = typeof min === 'number' && typeof max === 'number' && max >= min;
  const leftPct = valid ? Math.max(0, Math.min(100, ((min - scaleMin) / (scaleMax - scaleMin)) * 100)) : 0;
  const widthPct = valid ? Math.max(10, Math.min(100 - leftPct, ((max - min) / (scaleMax - scaleMin)) * 100)) : 0;

  return (
    <div className="afi-range-card">
      <div className="afi-range-top">
        <span>{label}</span>
        <strong>{valid ? `${min} – ${max} ${unit}` : 'UNAVAILABLE'}</strong>
      </div>
      <div className="afi-range-track">
        {valid && (
          <div
            className="afi-range-fill"
            style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: accent }}
          />
        )}
      </div>
      <div className="afi-range-scale">
        <span>{scaleMin}{unit}</span>
        <span>{scaleMax}{unit}</span>
      </div>
    </div>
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

  const datasetMatch = useMemo(
    () => lookupExtendedCropDataset(customCrop?.name || ''),
    [customCrop?.name]
  );

  const searchDatasetMatch = useMemo(
    () => lookupExtendedCropDataset(searchQuery),
    [searchQuery]
  );

  const filteredCropIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CROP_IDS;
    return CROP_IDS.filter((cid) => {
      const c = CROP_CATALOG[cid];
      const customMatch = cid === 'custom' && (customCrop?.name?.toLowerCase().includes(q) || Boolean(searchDatasetMatch));
      return (
        customMatch ||
        c.name.toLowerCase().includes(q) ||
        c.botanicalName.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, customCrop?.name, searchDatasetMatch]);

  const baseCrop = CROP_CATALOG[selectedCropId] || CROP_CATALOG.tulsi;
  const isCustom = selectedCropId === 'custom';

  const applyExtendedPreset = (cropName) => {
    onUpdateCustomCrop('name', cropName);
    const match = lookupExtendedCropDataset(cropName);
    if (match) {
      onUpdateCustomCrop('idealSoilType', match.idealSoilType);
      onUpdateCustomCrop('tempMinC', String(match.tempRangeC[0]));
      onUpdateCustomCrop('tempMaxC', String(match.tempRangeC[1]));
      onUpdateCustomCrop('waterDemandLevel', match.waterDemandLevel.includes('High') ? 'High' : 'Moderate');
      onUpdateCustomCrop('plantSpacing', match.plantSpacing);
      onUpdateCustomCrop('seedSowing', match.seedSowing);
      onUpdateCustomCrop('harvestingPeriod', match.harvestingPeriod);
    }
    onSelectCrop('custom');
  };

  // Resolve Custom Crop cleanly: prefers user edits, falls back seamlessly to verified TNAU/ICAR extended dataset match
  const activeCrop = useMemo(() => {
    if (!isCustom) return baseCrop;
    const tMin = customCrop.tempMinC !== '' ? Number(customCrop.tempMinC) : datasetMatch?.tempRangeC?.[0] ?? null;
    const tMax = customCrop.tempMaxC !== '' ? Number(customCrop.tempMaxC) : datasetMatch?.tempRangeC?.[1] ?? null;
    const humRange = datasetMatch?.humidityRangePct ?? null;
    const days = customCrop.growingDurationDays !== '' ? Number(customCrop.growingDurationDays) : null;

    const customStages = days && Number.isFinite(days) && days > 0
      ? [
          { stage: '1. Sow Seeds', duration: `Days 1–${Math.max(4, Math.round(days * 0.12))}` },
          { stage: '2. Young Plants', duration: `Days ${Math.max(5, Math.round(days * 0.13))}–${Math.round(days * 0.35)}` },
          { stage: '3. Leaf & Stem Growth', duration: `Days ${Math.round(days * 0.36)}–${Math.round(days * 0.68)}` },
          { stage: '4. Flowering', duration: `Days ${Math.round(days * 0.69)}–${Math.round(days * 0.85)}` },
          { stage: '5. Ready to Harvest', duration: `~${days} days` },
        ]
      : datasetMatch?.growthStages || [];

    return {
      ...baseCrop,
      name: customCrop.name?.trim() || datasetMatch?.name || 'Custom Crop',
      botanicalName: datasetMatch?.botanicalName || 'Custom Crop Entry',
      category: datasetMatch?.category || 'Custom Crop Profile',
      idealSoilType: customCrop.idealSoilType?.trim() || datasetMatch?.idealSoilType || 'Not entered (specify above)',
      soilPhRange: datasetMatch?.soilPhRange || null,
      tempRangeC: typeof tMin === 'number' && typeof tMax === 'number' ? [tMin, tMax] : null,
      humidityRangePct: humRange,
      lightRequirement: datasetMatch?.lightRequirement || 'Match crop sunlight preference',
      waterDemandLevel: customCrop.waterDemandLevel || datasetMatch?.waterDemandLevel || 'Moderate',
      waterRequirement: datasetMatch?.waterRequirement || `${customCrop.waterDemandLevel || 'Moderate'} watering schedule`,
      plantSpacing: customCrop.plantSpacing?.trim() || datasetMatch?.plantSpacing || 'Not entered',
      seedSowing: customCrop.seedSowing?.trim() || datasetMatch?.seedSowing || 'Follow packet depth & nursery advice.',
      growingDuration:
        days && Number.isFinite(days) && days > 0
          ? `~${days} days total cycle`
          : datasetMatch?.growingDuration || 'Enter days above',
      harvestingPeriod: customCrop.harvestingPeriod?.trim() || datasetMatch?.harvestingPeriod || 'Enter harvest tip above',
      growthStages: customStages,
      sourceCitation: datasetMatch?.sourceCitation || 'Custom User Profile',
    };
  }, [isCustom, baseCrop, customCrop, datasetMatch]);

  const handleCustomField = (field) => (e) => onUpdateCustomCrop(field, e.target.value);

  return (
    <div className="afi-stack" data-testid="afi-cultivation-guide">
      <section className="afi-card">
        <div className="afi-card-head">
          <div>
            <span className="afi-eyebrow">SIMPLE GROWING CARDS · 15+ TNAU/ICAR CROPS</span>
            <h2 className="afi-h2">Crop Guide</h2>
          </div>

          <div className="afi-search-wrap">
            <input
              type="search"
              className="afi-search-input"
              placeholder="Search crop (Tulsi, Okra, Mint, Carrot...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search crops by name"
            />
          </div>
        </div>

        <div className="afi-crop-gallery" role="list" aria-label="Crop Selector">
          {filteredCropIds.length > 0 ? (
            filteredCropIds.map((cid) => {
              const crop = CROP_CATALOG[cid];
              const isSelected = selectedCropId === cid;
              const tileTitle = cid === 'custom' && customCrop?.name?.trim() ? customCrop.name.trim() : crop.name;
              return (
                <button
                  key={cid}
                  type="button"
                  role="listitem"
                  className={`afi-crop-tile ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => onSelectCrop(cid)}
                  aria-pressed={isSelected}
                >
                  <img src={crop.image} alt={tileTitle} className="afi-tile-thumb" />
                  <div className="afi-tile-info">
                    <span className="afi-tile-name">{tileTitle}</span>
                    <span className="afi-tile-cat">{crop.category}</span>
                  </div>
                </button>
              );
            })
          ) : (
            <button
              type="button"
              className="afi-btn-outline"
              onClick={() => {
                applyExtendedPreset(searchQuery.trim());
                setSearchQuery('');
              }}
            >
              {searchDatasetMatch
                ? `Load Verified Guide for "${searchDatasetMatch.name}" →`
                : `Add "${searchQuery.trim()}" as Custom Crop →`}
            </button>
          )}
        </div>

        {/* Interactive Custom Crop Form + Verified Dataset Presets */}
        {isCustom && (
          <div className="afi-custom-builder">
            <div className="afi-card-head">
              <div>
                <h3 className="afi-h3">Custom Crop Lookup &amp; Editor</h3>
                <span className="afi-meta-text">
                  Type a crop name (auto-matches TNAU/ICAR verified profiles) or pick a quick preset:
                </span>
              </div>
              <button type="button" className="afi-btn-outline" onClick={onResetCustomCrop}>
                Clear Custom Crop
              </button>
            </div>

            <div className="afi-quick-chips">
              {EXTENDED_CROP_QUICK_CHIPS.map((presetName) => (
                <button
                  key={presetName}
                  type="button"
                  className="afi-preset-chip"
                  onClick={() => applyExtendedPreset(presetName)}
                >
                  {presetName}
                </button>
              ))}
            </div>

            <div className="afi-custom-grid">
              <label className="afi-field">
                <span>Crop Name</span>
                <input
                  type="text"
                  placeholder="e.g. Okra, Coriander, Mint, Strawberry"
                  value={customCrop.name}
                  onChange={handleCustomField('name')}
                />
              </label>

              <label className="afi-field">
                <span>Best Soil Type</span>
                <input
                  type="text"
                  placeholder={datasetMatch?.idealSoilType || 'e.g. Well-drained loamy soil'}
                  value={customCrop.idealSoilType}
                  onChange={handleCustomField('idealSoilType')}
                />
              </label>

              <label className="afi-field">
                <span>Min Temp (°C)</span>
                <input
                  type="number"
                  placeholder={datasetMatch ? String(datasetMatch.tempRangeC[0]) : 'e.g. 18'}
                  value={customCrop.tempMinC}
                  onChange={handleCustomField('tempMinC')}
                />
              </label>

              <label className="afi-field">
                <span>Max Temp (°C)</span>
                <input
                  type="number"
                  placeholder={datasetMatch ? String(datasetMatch.tempRangeC[1]) : 'e.g. 32'}
                  value={customCrop.tempMaxC}
                  onChange={handleCustomField('tempMaxC')}
                />
              </label>

              <label className="afi-field">
                <span>Water Need</span>
                <select value={customCrop.waterDemandLevel} onChange={handleCustomField('waterDemandLevel')}>
                  <option value="Low">Low (Weekly / Dry tolerant)</option>
                  <option value="Moderate">Moderate (Regular watering)</option>
                  <option value="High">High (Frequent steady water)</option>
                </select>
              </label>

              <label className="afi-field">
                <span>Total Days to Harvest</span>
                <input
                  type="number"
                  min="15"
                  placeholder="e.g. 60"
                  value={customCrop.growingDurationDays}
                  onChange={handleCustomField('growingDurationDays')}
                />
              </label>

              <label className="afi-field">
                <span>Plant Spacing</span>
                <input
                  type="text"
                  placeholder={datasetMatch?.plantSpacing || 'e.g. 30 × 30 cm'}
                  value={customCrop.plantSpacing}
                  onChange={handleCustomField('plantSpacing')}
                />
              </label>

              <label className="afi-field">
                <span>Harvest Tip</span>
                <input
                  type="text"
                  placeholder={datasetMatch?.harvestingPeriod || 'e.g. Pick young tender leaves'}
                  value={customCrop.harvestingPeriod}
                  onChange={handleCustomField('harvestingPeriod')}
                />
              </label>
            </div>
          </div>
        )}
      </section>

      <section className="afi-card afi-monograph">
        <div className="afi-mono-hero">
          <img src={activeCrop.image} alt={activeCrop.name} className="afi-mono-img" />
          <div className="afi-mono-head-copy">
            <span className="afi-eyebrow">{activeCrop.category.toUpperCase()}</span>
            <h3 className="afi-mono-title">{activeCrop.name}</h3>
            <p className="afi-botanical">{activeCrop.botanicalName}</p>
            <div className="afi-badge-cluster">
              <span className="afi-badge is-olive">Water: {activeCrop.waterDemandLevel}</span>
              <span className="afi-badge">Spacing: {activeCrop.plantSpacing}</span>
              {Array.isArray(activeCrop.soilPhRange) && (
                <span className="afi-badge">pH {activeCrop.soilPhRange[0]}–{activeCrop.soilPhRange[1]}</span>
              )}
              {isCustom && datasetMatch && (
                <span className="afi-badge is-olive">Dataset Match Loaded</span>
              )}
            </div>

            <div className="afi-card-actions">
              <button
                type="button"
                className="afi-btn-terracotta-ghost"
                onClick={() => onGoToProfit(activeCrop.id)}
              >
                Check Profit &amp; Live Mandi Price →
              </button>
            </div>
          </div>
        </div>

        <div className="afi-two-col">
          <VisualRangeBar
            label="Ideal Temperature"
            min={activeCrop.tempRangeC?.[0]}
            max={activeCrop.tempRangeC?.[1]}
            scaleMin={10}
            scaleMax={42}
            unit="°C"
            accent="#22864B"
          />
          <VisualRangeBar
            label="Ideal Air Humidity"
            min={activeCrop.humidityRangePct?.[0]}
            max={activeCrop.humidityRangePct?.[1]}
            scaleMin={30}
            scaleMax={100}
            unit="%"
            accent="#3985E8"
          />
        </div>

        <div className="afi-simple-trio">
          <div className="afi-simple-card">
            <span className="afi-spec-label">SOIL &amp; WATER</span>
            <strong>{activeCrop.idealSoilType}</strong>
            <p>{activeCrop.waterRequirement}</p>
          </div>
          <div className="afi-simple-card">
            <span className="afi-spec-label">PLANTING &amp; LIGHT</span>
            <strong>{activeCrop.plantSpacing} · {activeCrop.lightRequirement}</strong>
            <p>{activeCrop.seedSowing}</p>
          </div>
          <div className="afi-simple-card">
            <span className="afi-spec-label">WHEN TO HARVEST</span>
            <strong>{activeCrop.growingDuration}</strong>
            <p>{activeCrop.harvestingPeriod}</p>
          </div>
        </div>

        <div className="afi-stages-wrap">
          <div className="afi-card-head">
            <h4 className="afi-h4">Growth Steps</h4>
            <span className="afi-meta-text">{activeCrop.sourceCitation}</span>
          </div>

          {activeCrop.growthStages.length > 0 ? (
            <div className="afi-stage-row">
              {activeCrop.growthStages.map((st, idx) => (
                <div key={st.stage} className="afi-stage-chip">
                  <span className="afi-stage-step">STEP {idx + 1}</span>
                  <strong>{st.stage}</strong>
                  <span className="afi-stage-dur">{st.duration}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="afi-empty-note">
              Pick a quick crop above or enter <strong>Total Days to Harvest</strong> to generate visual growth steps.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
