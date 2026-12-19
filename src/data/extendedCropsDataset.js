/**
 * Verified Extended Horticulture & Crop Reference Dataset (TNAU / ICAR).
 * Resolves Custom Crop queries against published Indian agricultural profiles
 * without fabricating parameters when an unlisted crop is entered.
 */

export const EXTENDED_CROP_DATASET = {
  okra: {
    name: 'Okra (Bhindi)',
    botanicalName: 'Abelmoschus esculentus',
    category: 'Warm-Season Vegetable',
    aliases: ['okra', 'bhindi', 'ladyfinger', 'ladies finger', 'vendakkai'],
    idealSoilType: 'Well-drained sandy loam to clay loam with organic compost',
    soilPhRange: [6.0, 6.8],
    tempRangeC: [22, 35],
    humidityRangePct: [55, 80],
    lightRequirement: 'Full sunlight (6+ hrs/day)',
    waterDemandLevel: 'Moderate',
    waterRequirement: 'Irrigate every 5–7 days cleanly without standing water',
    plantSpacing: '45 × 30 cm',
    seedSowing: 'Soak seeds overnight; direct sow 2 cm deep at ~6–8 kg/ha.',
    growingDuration: '45–55 days to 1st pick; 90–110 days total cycle',
    harvestingPeriod: 'Pick tender 7–10 cm green pods every 2–3 days.',
    growthStages: [
      { stage: '1. Germination', duration: 'Days 4–7' },
      { stage: '2. Seedling Leaves', duration: 'Days 8–20' },
      { stage: '3. Branching & Bud', duration: 'Days 21–40' },
      { stage: '4. Flowering & Pod Pick', duration: 'Days 45–100' },
    ],
    expectedYieldKgPerAcre: 4500,
    sourceCitation: 'TNAU Agritech Portal — Bhendi (Okra) Package of Practices',
  },
  coriander: {
    name: 'Coriander (Dhaniya)',
    botanicalName: 'Coriandrum sativum',
    category: 'Culinary Leaf & Spice',
    aliases: ['coriander', 'dhaniya', 'kothamalli', 'cilantro'],
    idealSoilType: 'Well-drained loamy or silt loam rich in organic matter',
    soilPhRange: [6.0, 7.5],
    tempRangeC: [15, 28],
    humidityRangePct: [50, 75],
    lightRequirement: 'Bright daylight or light 35% shade in hot months',
    waterDemandLevel: 'Moderate',
    waterRequirement: 'Light steady watering every 3–5 days for tender leaves',
    plantSpacing: '15–20 cm rows × 10 cm',
    seedSowing: 'Crush fruits gently into halves; soak 12 hrs; sow 1–1.5 cm deep.',
    growingDuration: '30–45 days for fresh greens (90–110 days for seed)',
    harvestingPeriod: 'Pull or cut aromatic shoots at 15–20 cm height.',
    growthStages: [
      { stage: '1. Slow Emergence', duration: 'Days 8–14' },
      { stage: '2. Rosette Leaf Stage', duration: 'Days 15–28' },
      { stage: '3. Leaf Harvest Window', duration: 'Days 30–45' },
    ],
    expectedYieldKgPerAcre: 2800,
    sourceCitation: 'TNAU Agritech Portal & ICAR-NRCSS Coriander Reference',
  },
  mint: {
    name: 'Mint (Pudina)',
    botanicalName: 'Mentha arvensis / Mentha spicata',
    category: 'Aromatic Perennial Herb',
    aliases: ['mint', 'pudina', 'spearmint', 'peppermint'],
    idealSoilType: 'Moist, humus-rich well-drained sandy loam to loam',
    soilPhRange: [6.0, 7.5],
    tempRangeC: [18, 30],
    humidityRangePct: [60, 85],
    lightRequirement: 'Bright morning sun or mild partial shade',
    waterDemandLevel: 'High',
    waterRequirement: 'Frequent shallow irrigation (every 2–4 days) keeping topsoil cool',
    plantSpacing: '30 × 15 cm (stolon cuttings)',
    seedSowing: 'Plant healthy 8–10 cm rooted runners/stolons 3–4 cm deep.',
    growingDuration: '60–75 days to 1st cut; multiple ratoon cuts year-round',
    harvestingPeriod: 'Cut leafy tops cleanly 5 cm above base before flowering.',
    growthStages: [
      { stage: '1. Stolon Rooting', duration: 'Days 1–15' },
      { stage: '2. Runner Spread', duration: 'Days 16–45' },
      { stage: '3. Lush Canopy & Cuts', duration: 'Days 60+' },
    ],
    expectedYieldKgPerAcre: 4000,
    sourceCitation: 'ICAR-CIMAP & TNAU Medicinal Mint Guidelines',
  },
  capsicum: {
    name: 'Capsicum (Bell Pepper)',
    botanicalName: 'Capsicum annuum var. grossum',
    category: 'Protected / Cool-Mild Vegetable',
    aliases: ['capsicum', 'bell pepper', 'shimla mirch', 'sweet pepper'],
    idealSoilType: 'Deep fertile sandy loam or loam with strict drainage',
    soilPhRange: [6.0, 7.0],
    tempRangeC: [18, 28],
    humidityRangePct: [55, 75],
    lightRequirement: 'Full daylight in cool zone / 35% shade net in warm plains',
    waterDemandLevel: 'Moderate-High',
    waterRequirement: 'Uniform drip moisture avoiding wet root collar',
    plantSpacing: '60 × 45 cm (polyhouse / raised bed)',
    seedSowing: 'Raise nursery seedlings under insect net; transplant at 30–35 days.',
    growingDuration: '65–75 days post-transplant to 1st crisp harvest',
    harvestingPeriod: 'Pick glossy firm fruits every 5–7 days over 3–4 months.',
    growthStages: [
      { stage: '1. Nursery Hardening', duration: 'Days 1–35' },
      { stage: '2. Canopy Branching', duration: 'Days 1–30 post-transplant' },
      { stage: '3. Flowering & Fruit Set', duration: 'Days 30–55 post-transplant' },
      { stage: '4. Multi-Pick Harvest', duration: 'Days 65–150 post-transplant' },
    ],
    expectedYieldKgPerAcre: 8000,
    sourceCitation: 'TNAU Agritech Portal & NHB Capsicum Polyhouse Norms',
  },
  amaranthus: {
    name: 'Amaranthus (Keerai / Chaulai)',
    botanicalName: 'Amaranthus tricolor',
    category: 'Fast Leafy Green',
    aliases: ['amaranthus', 'keerai', 'chaulai', 'red spinach', 'sirukeerai'],
    idealSoilType: 'Well-drained fertile sandy loam mixed with compost',
    soilPhRange: [6.0, 7.5],
    tempRangeC: [22, 35],
    humidityRangePct: [55, 80],
    lightRequirement: 'Full bright tropical sunlight (6+ hrs/day)',
    waterDemandLevel: 'Moderate',
    waterRequirement: 'Gentle irrigation every 2–3 days without waterlogging',
    plantSpacing: 'Broadcast / 20 cm shallow rows',
    seedSowing: 'Mix tiny seeds 1:10 with fine sand; rake thinly into damp beds.',
    growingDuration: '25–30 days to first leaf harvest',
    harvestingPeriod: 'Pull whole young plants at day 25 or clip shoots every 10 days.',
    growthStages: [
      { stage: '1. Rapid Germination', duration: 'Days 3–5' },
      { stage: '2. Tender Leaf Surge', duration: 'Days 6–24' },
      { stage: '3. Early Cuttings', duration: 'Days 25–55' },
    ],
    expectedYieldKgPerAcre: 5000,
    sourceCitation: 'TNAU Agritech Portal — Amaranthus Greens',
  },
  fenugreek: {
    name: 'Fenugreek (Methi)',
    botanicalName: 'Trigonella foenum-graecum',
    category: 'Short-Cycle Leaf & Herb',
    aliases: ['fenugreek', 'methi', 'vendhayam'],
    idealSoilType: 'Friable loamy to clay-loam well-drained bed',
    soilPhRange: [6.0, 7.5],
    tempRangeC: [15, 28],
    humidityRangePct: [45, 70],
    lightRequirement: 'Full sun to light afternoon shade',
    waterDemandLevel: 'Moderate',
    waterRequirement: 'Light irrigation every 4–6 days',
    plantSpacing: '20 cm rows × 5 cm',
    seedSowing: 'Sow directly 1 cm deep at ~20–25 kg/ha.',
    growingDuration: '25–35 days for tender leafy methi',
    harvestingPeriod: 'Clip young stems at 12–15 cm height before flowering.',
    growthStages: [
      { stage: '1. Emergence', duration: 'Days 3–6' },
      { stage: '2. Trifoliate Leaf Stage', duration: 'Days 7–24' },
      { stage: '3. Fresh Leaf Harvest', duration: 'Days 25–35' },
    ],
    expectedYieldKgPerAcre: 3200,
    sourceCitation: 'ICAR-IIVR & TNAU Leafy Fenugreek Reference',
  },
  carrot: {
    name: 'Carrot',
    botanicalName: 'Daucus carota',
    category: 'Root Vegetable',
    aliases: ['carrot', 'gajar'],
    idealSoilType: 'Deep, stone-free loose sandy loam (30 cm deep tilth)',
    soilPhRange: [6.0, 7.0],
    tempRangeC: [15, 24],
    humidityRangePct: [55, 75],
    lightRequirement: 'Full cool daylight (6 hrs/day)',
    waterDemandLevel: 'Moderate',
    waterRequirement: 'Even soil moisture prevents split/forked roots',
    plantSpacing: '25 × 8 cm',
    seedSowing: 'Direct drill 1 cm deep; thin seedlings at 15–20 days.',
    growingDuration: '75–90 days to smooth orange roots',
    harvestingPeriod: 'Pull mature 2–3 cm crown roots once deeply coloured.',
    growthStages: [
      { stage: '1. Slow Emergence', duration: 'Days 8–14' },
      { stage: '2. Feathery Top Growth', duration: 'Days 15–45' },
      { stage: '3. Taproot Sizing & Sugar', duration: 'Days 46–85' },
    ],
    expectedYieldKgPerAcre: 8000,
    sourceCitation: 'TNAU Agritech Portal — Nilgiris & Cool-Season Carrot',
  },
  strawberry: {
    name: 'Strawberry',
    botanicalName: 'Fragaria × ananassa',
    category: 'Cool-Climate Fruit Crop',
    aliases: ['strawberry'],
    idealSoilType: 'Light porous sandy loam rich in organic peat/coco-peat',
    soilPhRange: [5.5, 6.5],
    tempRangeC: [15, 24],
    humidityRangePct: [60, 75],
    lightRequirement: 'Full bright cool sun with good air circulation',
    waterDemandLevel: 'Moderate-High',
    waterRequirement: 'Clean drip irrigation on mulched raised beds; avoid wet berries',
    plantSpacing: '30 × 30 cm on black/silver mulch beds',
    seedSowing: 'Transplant virus-free runners keeping crown flush with soil line.',
    growingDuration: '60–80 days from runner planting to first ripe berries',
    harvestingPeriod: 'Pick >80% red berries with green calyx every 2 days.',
    growthStages: [
      { stage: '1. Runner Root Set', duration: 'Days 1–20' },
      { stage: '2. Crown Leaves & Blooms', duration: 'Days 21–45' },
      { stage: '3. Berry Sizing & Harvest', duration: 'Days 60–140' },
    ],
    expectedYieldKgPerAcre: 5000,
    sourceCitation: 'ICAR-CITH & TNAU Temperate Fruit Guidelines',
  },
};

export const EXTENDED_CROP_QUICK_CHIPS = [
  'Okra',
  'Coriander',
  'Mint',
  'Capsicum',
  'Amaranthus',
  'Fenugreek',
  'Carrot',
  'Strawberry',
];

/**
 * Matches user-entered Custom Crop names (including common local aliases)
 * against the verified extended TNAU/ICAR dataset. Returns null if unlisted.
 */
export function lookupExtendedCropDataset(queryName) {
  if (!queryName || typeof queryName !== 'string') return null;
  const q = queryName.trim().toLowerCase();
  if (q.length < 2) return null;

  for (const [key, spec] of Object.entries(EXTENDED_CROP_DATASET)) {
    if (key === q || spec.name.toLowerCase().includes(q)) {
      return { key, ...spec };
    }
    if (spec.aliases.some((alias) => q === alias || q.includes(alias) || alias.includes(q))) {
      return { key, ...spec };
    }
  }
  return null;
}
