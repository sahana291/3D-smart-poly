import React, { useMemo, useState } from 'react';
import {
  CROP_CATALOG,
  CROP_CATEGORIES,
  CROP_IDS,
} from '../../data/farmingIntelligenceData';
import { lookupExtendedCropDataset } from '../../data/extendedCropsDataset';
import CropThumbnail from './CropThumbnail';
import { localizeCrop, translateWaterDemand } from '../../data/farmingIntelligenceTranslationsTa';
import { useLanguage } from '../../i18n/LanguageContext';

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
  const { t, lang } = useLanguage();
  const isTa = lang === 'ta';
  const sectionTitles = Array.isArray(t('farming.guideSections')) ? t('farming.guideSections') : [];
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
      const localized = localizeCrop(c, lang);
      const catOk = selectedCategory === 'All' || c.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        localized.name.toLowerCase().includes(q) ||
        c.botanicalName.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase().includes(q)))
      );
    });
  }, [builtInCropIds, searchQuery, selectedCategory, lang]);

  const rawDatasetMatch = useMemo(
    () => lookupExtendedCropDataset(customCrop?.name || ''),
    [customCrop?.name]
  );
  const datasetMatch = useMemo(
    () => (rawDatasetMatch ? localizeCrop(rawDatasetMatch, lang) : null),
    [rawDatasetMatch, lang]
  );

  const baseCrop = useMemo(
    () => localizeCrop(CROP_CATALOG[selectedCropId] || CROP_CATALOG.tulsi, lang),
    [selectedCropId, lang]
  );
  const isCustom = selectedCropId === 'custom';

  const activeCrop = useMemo(() => {
    if (!isCustom) return baseCrop;
    const tMin = customCrop.tempMinC !== '' ? Number(customCrop.tempMinC) : datasetMatch?.tempRangeC?.[0] ?? null;
    const tMax = customCrop.tempMaxC !== '' ? Number(customCrop.tempMaxC) : datasetMatch?.tempRangeC?.[1] ?? null;
    const days = customCrop.growingDurationDays !== '' ? Number(customCrop.growingDurationDays) : null;

    const customStages =
      days && Number.isFinite(days) && days > 0
        ? isTa
          ? [
              { stage: '1. விதைப்பு', duration: `நாட்கள் 1–${Math.max(4, Math.round(days * 0.12))}` },
              { stage: '2. இளம் செடிகள்', duration: `நாட்கள் ${Math.max(5, Math.round(days * 0.13))}–${Math.round(days * 0.35)}` },
              { stage: '3. இலை & தண்டு வளர்ச்சி', duration: `நாட்கள் ${Math.round(days * 0.36)}–${Math.round(days * 0.68)}` },
              { stage: '4. பூ & முதிர்ச்சி', duration: `நாட்கள் ${Math.round(days * 0.69)}–${Math.round(days * 0.85)}` },
              { stage: '5. அறுவடைக்குத் தயார்', duration: `~${days} நாட்கள்` },
            ]
          : [
              { stage: '1. Sow Seeds', duration: `Days 1–${Math.max(4, Math.round(days * 0.12))}` },
              { stage: '2. Young Plants', duration: `Days ${Math.max(5, Math.round(days * 0.13))}–${Math.round(days * 0.35)}` },
              { stage: '3. Leaf & Stem Growth', duration: `Days ${Math.round(days * 0.36)}–${Math.round(days * 0.68)}` },
              { stage: '4. Flowering & Maturity', duration: `Days ${Math.round(days * 0.69)}–${Math.round(days * 0.85)}` },
              { stage: '5. Ready to Harvest', duration: `~${days} days` },
            ]
        : datasetMatch?.growthStages || [];

    const cropLabel = customCrop.name?.trim() || (isTa ? 'இந்தப் பயிர்' : 'This crop');
    const tempSentence =
      typeof tMin === 'number' && typeof tMax === 'number'
        ? isTa
          ? `${cropLabel} சாகுபடிக்கு வெப்பநிலை சுமார் ${tMin}°C முதல் ${tMax}°C வரை இருப்பது பொதுவாக ஏற்றது.`
          : `${customCrop.name?.trim() || 'This crop'} generally grows well when temperatures stay between approximately ${tMin}°C and ${tMax}°C, depending on variety and local season.`
        : baseCrop.guide.suitableTemperature;

    const localizedWaterLevel = translateWaterDemand(
      customCrop.waterDemandLevel || datasetMatch?.waterDemandLevel || 'Moderate',
      lang
    );

    return {
      ...baseCrop,
      name: customCrop.name?.trim() || datasetMatch?.name || (isTa ? 'தனிப்பயன் பயிர்' : 'Custom Crop'),
      botanicalName: datasetMatch?.botanicalName || (isTa ? 'தனிப்பயன் பதிவு' : 'Custom Entry'),
      category: datasetMatch?.category || 'Custom',
      emoji: datasetMatch?.emoji || baseCrop.emoji,
      photoUrl: datasetMatch?.photoUrl || baseCrop.photoUrl,
      sourceCitation: datasetMatch?.sourceCitation || baseCrop.sourceCitation,
      waterDemandLevel: localizedWaterLevel,
      plantSpacing: customCrop.plantSpacing?.trim() || datasetMatch?.plantSpacing || baseCrop.plantSpacing,
      soilPhRange: datasetMatch?.soilPhRange || null,
      tempRangeC: typeof tMin === 'number' && typeof tMax === 'number' ? [tMin, tMax] : null,
      guide: {
        ...baseCrop.guide,
        introduction:
          datasetMatch?.guide?.introduction ||
          (isTa
            ? `${cropLabel} பயிரின் வளர்ப்பு, நீர்ப்பாசனம் மற்றும் அறுவடை குறிப்புகளை ஒரே இடத்தில் பராமரிக்க இது உதவும்.`
            : `${customCrop.name?.trim() || 'This custom crop'} allows you to keep all growing, watering, and harvest notes together in one easy-to-read sheet.`),
        suitableSoil:
          customCrop.idealSoilType?.trim() ||
          datasetMatch?.guide?.suitableSoil ||
          baseCrop.guide.suitableSoil,
        soilPh: datasetMatch?.guide?.soilPh || baseCrop.guide.soilPh,
        suitableTemperature: tempSentence,
        humidity: datasetMatch?.guide?.humidity || baseCrop.guide.humidity,
        sunlight: datasetMatch?.guide?.sunlight || baseCrop.guide.sunlight,
        watering:
          datasetMatch?.guide?.watering ||
          (isTa
            ? `வேர் ஈரப்பதத்தைப் பொறுத்து ${localizedWaterLevel} அளவில் நீர் பாய்ச்சவும்.`
            : `${customCrop.waterDemandLevel || 'Moderate'} watering based on root moisture.`),
        fertilizer: datasetMatch?.guide?.fertilizer || baseCrop.guide.fertilizer,
        landPreparation: datasetMatch?.guide?.landPreparation || baseCrop.guide.landPreparation,
        seedSelectionAndSowing: customCrop.seedSowing?.trim() || datasetMatch?.guide?.seedSelectionAndSowing || baseCrop.guide.seedSelectionAndSowing,
        plantSpacing:
          customCrop.plantSpacing?.trim()
            ? isTa
              ? `ஒவ்வொரு செடிக்கும் நல்ல காற்றோட்டமும் சூரிய ஒளியும் கிடைக்க சுமார் ${customCrop.plantSpacing.trim()} இடைவெளி விடவும்.`
              : `Space plants at approximately ${customCrop.plantSpacing.trim()} so every plant receives good airflow and light.`
            : datasetMatch?.guide?.plantSpacing || baseCrop.guide.plantSpacing,
        growingStages: customStages,
        pestsAndDiseases: datasetMatch?.guide?.pestsAndDiseases || baseCrop.guide.pestsAndDiseases,
        harvesting:
          customCrop.harvestingPeriod?.trim() ||
          (days && Number.isFinite(days) && days > 0
            ? isTa
              ? `நடவு செய்த சுமார் ${days} நாட்களில் அறுவடை செய்யலாம்.`
              : `The expected harvest cycle is around ${days} days from planting.`
            : datasetMatch?.guide?.harvesting || baseCrop.guide.harvesting),
        practicalTips: datasetMatch?.guide?.practicalTips || baseCrop.guide.practicalTips,
      },
    };
  }, [isCustom, baseCrop, customCrop, datasetMatch, isTa, lang]);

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
            <span className="afi-eyebrow">{t('farming.handbookEyebrow', { count: builtInCropIds.length })}</span>
            <h2 className="afi-h2">{t('farming.selectCrop')}</h2>
          </div>

          <div className="afi-head-controls">
            <div className="afi-search-wrap">
              <input
                type="search"
                className="afi-search-input"
                placeholder={t('farming.guideSearchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t('farming.guideSearchPlaceholder')}
              />
            </div>
            <button
              type="button"
              className={`afi-btn-outline ${isCustom ? 'is-selected' : ''}`}
              onClick={() => onSelectCrop('custom')}
            >
              {t('farming.plusCustomCrop')}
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
              {t(`farming.categories.${cat}`) || cat}
            </button>
          ))}
        </div>

        {filteredCropIds.length > 0 ? (
          <div className="afi-crop-picker-scroll" role="list" aria-label="Crop Selector">
            {filteredCropIds.map((cid) => {
              const crop = localizeCrop(CROP_CATALOG[cid], lang);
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
                    <span className="afi-tile-cat">{t(`farming.categories.${crop.category}`) || crop.category}</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="afi-empty-note">
            {t('farming.noBuiltInMatch', { q: searchQuery })}{' '}
            <button
              type="button"
              className="afi-btn-outline"
              onClick={() => {
                onUpdateCustomCrop('name', searchQuery.trim());
                onSelectCrop('custom');
                setSearchQuery('');
              }}
            >
              {t('farming.addCustomCropBtn', { q: searchQuery.trim() })}
            </button>
          </div>
        )}

        {isCustom && (
          <div className="afi-custom-builder">
            <div className="afi-card-head">
              <div>
                <h3 className="afi-h3">{t('farming.customBuilderTitle')}</h3>
                <span className="afi-meta-text">
                  {t('farming.customBuilderSub')}
                </span>
              </div>
              <button type="button" className="afi-btn-outline" onClick={onResetCustomCrop}>
                {t('farming.clearCustom')}
              </button>
            </div>

            <div className="afi-custom-grid">
              <label className="afi-field">
                <span>{t('farming.customFields.cropName')}</span>
                <input
                  type="text"
                  placeholder={isTa ? 'எ.கா. முருங்கை, ஏலக்காய், டிராகன் பழம்' : 'e.g. Drumstick, Cardamom, Dragon Fruit'}
                  value={customCrop.name}
                  onChange={handleCustomField('name')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.suitableSoil')}</span>
                <input
                  type="text"
                  placeholder={isTa ? 'எ.கா. நல்ல வடிகால் வசதியுள்ள வண்டல் மண்' : 'e.g. Well-drained loamy soil'}
                  value={customCrop.idealSoilType}
                  onChange={handleCustomField('idealSoilType')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.minTemp')}</span>
                <input
                  type="number"
                  placeholder={isTa ? 'எ.கா. 20' : 'e.g. 20'}
                  value={customCrop.tempMinC}
                  onChange={handleCustomField('tempMinC')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.maxTemp')}</span>
                <input
                  type="number"
                  placeholder={isTa ? 'எ.கா. 32' : 'e.g. 32'}
                  value={customCrop.tempMaxC}
                  onChange={handleCustomField('tempMaxC')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.waterNeed')}</span>
                <select value={customCrop.waterDemandLevel} onChange={handleCustomField('waterDemandLevel')}>
                  <option value="Low">{t('farming.customFields.waterLow')}</option>
                  <option value="Moderate">{t('farming.customFields.waterMod')}</option>
                  <option value="High">{t('farming.customFields.waterHigh')}</option>
                </select>
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.totalDays')}</span>
                <input
                  type="number"
                  min="15"
                  placeholder={isTa ? 'எ.கா. 75' : 'e.g. 75'}
                  value={customCrop.growingDurationDays}
                  onChange={handleCustomField('growingDurationDays')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.plantSpacing')}</span>
                <input
                  type="text"
                  placeholder={isTa ? 'எ.கா. 45 × 30 செ.மீ' : 'e.g. 45 × 30 cm'}
                  value={customCrop.plantSpacing}
                  onChange={handleCustomField('plantSpacing')}
                />
              </label>

              <label className="afi-field">
                <span>{t('farming.customFields.harvestNote')}</span>
                <input
                  type="text"
                  placeholder={isTa ? 'எ.கா. இளமையாகப் பசுமையாக இருக்கும்போது அறுக்கவும்' : 'e.g. Pick when tender and bright green'}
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
                <span className="afi-eyebrow">{(t(`farming.categories.${activeCrop.category}`) || activeCrop.category).toUpperCase()}</span>
                <h3 className="afi-handbook-title">{activeCrop.name}</h3>
                <p className="afi-botanical">{activeCrop.botanicalName}</p>
              </div>

              <div className="afi-card-actions">
                <button
                  type="button"
                  className="afi-btn-outline"
                  onClick={handleToggleAll}
                >
                  {allExpanded ? t('farming.collapseAll') : t('farming.expandAll')}
                </button>
                <button
                  type="button"
                  className="afi-btn-terracotta-ghost"
                  onClick={() => onGoToProfit(activeCrop.id)}
                >
                  {t('farming.checkProfitPrice')}
                </button>
              </div>
            </div>

            <p className="afi-handbook-lead">{activeCrop.guide.introduction}</p>

            <div className="afi-handbook-facts">
              <div className="afi-fact-box">
                <span>{t('farming.factTemp')}</span>
                <strong>
                  {Array.isArray(activeCrop.tempRangeC)
                    ? `${activeCrop.tempRangeC[0]}–${activeCrop.tempRangeC[1]}°C`
                    : t('farming.customWord')}
                </strong>
              </div>
              <div className="afi-fact-box">
                <span>{t('farming.factPh')}</span>
                <strong>
                  {Array.isArray(activeCrop.soilPhRange)
                    ? `${activeCrop.soilPhRange[0]}–${activeCrop.soilPhRange[1]}`
                    : t('farming.testSoil')}
                </strong>
              </div>
              <div className="afi-fact-box">
                <span>{t('farming.factWater')}</span>
                <strong>{activeCrop.waterDemandLevel}</strong>
              </div>
              <div className="afi-fact-box">
                <span>{t('farming.factSpacing')}</span>
                <strong>{activeCrop.plantSpacing}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Single-Column Aligned Sections Grouped by Farming Phase */}
        <div className="afi-handbook-groups" key={`${activeCrop.id}-${expandAllKey}`}>
          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">{t('farming.part1')}</h4>
            <div className="afi-guide-list">
              <GuideRow title={sectionTitles[0] || 'Crop Introduction'} stepNumber="01" defaultOpen={true}>
                <p>{activeCrop.guide.introduction}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[1] || 'Suitable Soil'} stepNumber="02" defaultOpen={true}>
                <p>{activeCrop.guide.suitableSoil}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[2] || 'Soil pH'} stepNumber="03" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.soilPh}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[3] || 'Suitable Temperature'} stepNumber="04" defaultOpen={true}>
                <p>{activeCrop.guide.suitableTemperature}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[4] || 'Humidity Requirements'} stepNumber="05" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.humidity}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[5] || 'Sunlight Requirements'} stepNumber="06" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.sunlight}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[6] || 'Watering Instructions'} stepNumber="07" defaultOpen={true}>
                <p>{activeCrop.guide.watering}</p>
              </GuideRow>
            </div>
          </div>

          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">{t('farming.part2')}</h4>
            <div className="afi-guide-list">
              <GuideRow title={sectionTitles[7] || 'Fertilizer Requirements'} stepNumber="08" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.fertilizer}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[8] || 'Land Preparation'} stepNumber="09" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.landPreparation}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[9] || 'Seed Selection and Sowing'} stepNumber="10" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.seedSelectionAndSowing}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[10] || 'Plant Spacing'} stepNumber="11" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.plantSpacing}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[11] || 'Growing Stages'} stepNumber="12" defaultOpen={true}>
                {Array.isArray(activeCrop.guide.growingStages) && activeCrop.guide.growingStages.length > 0 ? (
                  <div className="afi-stage-row">
                    {activeCrop.guide.growingStages.map((st, idx) => (
                      <div key={st.stage} className="afi-stage-chip">
                        <span className="afi-stage-step">{t('farming.stagePrefix', { num: idx + 1 })}</span>
                        <strong>{st.stage}</strong>
                        <span className="afi-stage-dur">{st.duration}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>{t('farming.emptyStagesHint')}</p>
                )}
              </GuideRow>
            </div>
          </div>

          <div className="afi-handbook-group">
            <h4 className="afi-handbook-group-title">{t('farming.part3')}</h4>
            <div className="afi-guide-list">
              <GuideRow title={sectionTitles[12] || 'Common Pests and Diseases'} stepNumber="13" defaultOpen={allExpanded}>
                <p>{activeCrop.guide.pestsAndDiseases}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[13] || 'Harvesting Time and Method'} stepNumber="14" defaultOpen={true}>
                <p>{activeCrop.guide.harvesting}</p>
              </GuideRow>
              <GuideRow title={sectionTitles[14] || 'Practical Cultivation Tips'} stepNumber="15" defaultOpen={true}>
                <p>{activeCrop.guide.practicalTips}</p>
              </GuideRow>
            </div>
          </div>
        </div>

        <div className="afi-guide-source-foot">
          <span>{t('farming.referenceLabel')} {activeCrop.sourceCitation}</span>
        </div>
      </section>
    </div>
  );
}
