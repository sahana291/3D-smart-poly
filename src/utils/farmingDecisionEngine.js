import { CROP_CATALOG, CROP_IDS } from '../data/farmingIntelligenceData';
import { localizeCrop } from '../data/farmingIntelligenceTranslationsTa';

const TA_MONTHS = ['ஜன', 'பிப்', 'மார்', 'ஏப்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆக', 'செப்', 'அக்', 'நவ', 'டிச'];

/**
 * Automatically determines the agricultural season from the calendar month.
 * - Jun (5) – Sep (8): kharif
 * - Oct (9) – Feb (1): rabi
 * - Mar (2) – May (4): summer
 */
export function detectCurrentSeasonFromMonth(date = new Date()) {
  const m = date instanceof Date ? date.getMonth() : new Date().getMonth();
  if (m >= 5 && m <= 8) return 'kharif';
  if (m >= 2 && m <= 4) return 'summer';
  return 'rabi';
}

export function formatAutoSeasonLabel(date = new Date(), lang = 'en') {
  const d = date instanceof Date ? date : new Date();
  const season = detectCurrentSeasonFromMonth(d);
  if (lang === 'ta') {
    const monthTa = TA_MONTHS[d.getMonth()] || d.toLocaleString('ta-IN', { month: 'short' });
    const seasonTa = {
      kharif: 'காரீஃப் · பருவமழை',
      rabi: 'ரபி · குளிர்/வறட்சி',
      summer: 'கோடை / சித்திரை',
    };
    return `${monthTa} · ${seasonTa[season]}`;
  }
  const monthName = d.toLocaleString('en-US', { month: 'short' });
  const seasonNames = { kharif: 'Kharif · Monsoon', rabi: 'Rabi · Cool/Dry', summer: 'Summer / Zaid' };
  return `${monthName} · ${seasonNames[season]}`;
}

/**
 * Infers canopy sunlight availability directly from live or simulated BH1750 lux telemetry.
 */
export function detectLightExposureFromSensor(lightLux) {
  if (typeof lightLux !== 'number' || Number.isNaN(lightLux)) return null;
  return lightLux >= 1500 ? 'full-sun' : 'partial-shade';
}

/**
 * Rule-based Seasonal & Regional Crop Recommendation Engine.
 * Operates independently of hardware and never fabricates weather or synthetic scores.
 */
export function generateSeasonalRecommendations({
  regionId,
  seasonId,
  waterAvailability,
  lightExposure,
  weatherData,
  sensorContext,
  lang = 'en',
}) {
  const catalogCrops = CROP_IDS.filter((id) => id !== 'custom').map((id) => CROP_CATALOG[id]);
  const liveOutdoorTemp =
    weatherData?.configured && weatherData?.status === 'OK' && typeof weatherData?.current?.temperature_c === 'number'
      ? weatherData.current.temperature_c
      : null;

  const supplementaryTemp =
    liveOutdoorTemp !== null
      ? liveOutdoorTemp
      : typeof sensorContext?.temperature === 'number'
        ? sensorContext.temperature
        : null;

  const results = catalogCrops.map((rawCrop) => {
    const crop = localizeCrop(rawCrop, lang);
    const seasonMatch = rawCrop.suitableSeasons.includes(seasonId);
    const regionMatch = rawCrop.suitableRegions.includes(regionId);
    const lightMatch = rawCrop.lightSupports.includes(lightExposure);

    let waterMatch = true;
    if (
      waterAvailability === 'limited' &&
      (rawCrop.waterDemandLevel === 'High' || rawCrop.waterDemandLevel === 'Moderate-High')
    ) {
      waterMatch = false;
    }

    let thermalStatus = 'UNVERIFIED_LIVE';
    let summaryLine =
      lang === 'ta'
        ? seasonMatch
          ? 'தேர்ந்தெடுத்த பருவம் & பகுதி காலநிலைக்கு ஏற்ற பயிர்.'
          : `சிறந்த நடவு காலம்: ${crop.plantingPeriod}.`
        : seasonMatch
          ? `Matches ${seasonId.toUpperCase()} window & ${regionId.replace('-', ' ')} climate.`
          : `Best planted in ${crop.plantingPeriod}.`;

    if (supplementaryTemp !== null && Array.isArray(rawCrop.tempRangeC)) {
      const [tMin, tMax] = rawCrop.tempRangeC;
      if (supplementaryTemp >= tMin && supplementaryTemp <= tMax) {
        thermalStatus = 'IN_RANGE';
        summaryLine =
          lang === 'ta'
            ? `${supplementaryTemp.toFixed(1)} °C வெப்பம் உகந்த ${tMin}–${tMax} °C வரம்பிற்குள் உள்ளது.`
            : `${supplementaryTemp.toFixed(1)} °C matches ideal ${tMin}–${tMax} °C band.`;
      } else {
        thermalStatus = 'OUT_OF_RANGE';
        summaryLine =
          lang === 'ta'
            ? `${supplementaryTemp.toFixed(1)} °C வெப்பம் உகந்த ${tMin}–${tMax} °C வரம்பிற்கு வெளியே உள்ளது.`
            : `${supplementaryTemp.toFixed(1)} °C is outside ${tMin}–${tMax} °C optimum.`;
      }
    }

    let tier = 'LOW_FIT';
    if (seasonMatch && regionMatch && waterMatch && lightMatch && thermalStatus !== 'OUT_OF_RANGE') {
      tier = 'RECOMMENDED';
    } else if ((seasonMatch || regionMatch) && waterMatch) {
      tier = 'CONDITIONAL';
    }

    return {
      crop,
      tier,
      seasonMatch,
      regionMatch,
      waterMatch,
      lightMatch,
      thermalStatus,
      summaryLine,
    };
  });

  const tierOrder = { RECOMMENDED: 0, CONDITIONAL: 1, LOW_FIT: 2 };
  return results.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]);
}

/**
 * Pure profit calculation helper: Net Profit = Expected Revenue - Total Cultivation Cost.
 */
export function calculateProfitEstimate({
  seedCost,
  fertilizerCost,
  soilPrepCost,
  irrigationCost,
  labourCost,
  otherCost,
  expectedYieldKg,
  marketPricePerKg,
}) {
  const numOrNull = (val) => {
    if (val === '' || val === null || val === undefined) return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const costs = {
    seedCost: numOrNull(seedCost),
    fertilizerCost: numOrNull(fertilizerCost),
    soilPrepCost: numOrNull(soilPrepCost),
    irrigationCost: numOrNull(irrigationCost),
    labourCost: numOrNull(labourCost),
    otherCost: numOrNull(otherCost),
  };

  const yld = numOrNull(expectedYieldKg);
  const price = numOrNull(marketPricePerKg);

  const costEntries = Object.values(costs);
  const anyCostEntered = costEntries.some((c) => c !== null);
  const totalCost = anyCostEntered
    ? costEntries.reduce((sum, c) => sum + (c ?? 0), 0)
    : null;

  const expectedRevenue = yld !== null && price !== null ? yld * price : null;
  const netProfit = expectedRevenue !== null && totalCost !== null ? expectedRevenue - totalCost : null;

  return {
    totalCost,
    expectedRevenue,
    netProfit,
    costs,
    expectedYieldKg: yld,
    marketPricePerKg: price,
  };
}
