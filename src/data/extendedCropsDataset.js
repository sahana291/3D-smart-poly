import { CROP_CATALOG, CROP_IDS } from './farmingIntelligenceData';

/**
 * Unified lookup helper over SMARTPOLY's expanded 35-crop catalog (zero duplicate entries).
 * Preserved for backwards compatibility with InvestmentProfitEstimator & Custom Crop search.
 */
export const EXTENDED_CROP_DATASET = Object.fromEntries(
  CROP_IDS.filter((id) => id !== 'custom').map((id) => [
    id,
    {
      ...CROP_CATALOG[id],
      expectedYieldKgPerAcre:
        CROP_CATALOG[id].economicsBaseline?.defaultExpectedYieldKgPerAcre ?? 4000,
    },
  ])
);

export const EXTENDED_CROP_QUICK_CHIPS = [
  'Okra',
  'Banana',
  'Mango',
  'Jasmine',
  'Turmeric',
  'Maize',
  'Coriander',
  'Strawberry',
];

export function lookupExtendedCropDataset(queryName) {
  if (!queryName || typeof queryName !== 'string') return null;
  const q = queryName.trim().toLowerCase();
  if (q.length < 2) return null;

  for (const [key, spec] of Object.entries(EXTENDED_CROP_DATASET)) {
    if (key === q || spec.name.toLowerCase().includes(q)) {
      return { key, ...spec };
    }
    if (
      Array.isArray(spec.aliases) &&
      spec.aliases.some((alias) => q === alias || q.includes(alias) || alias.includes(q))
    ) {
      return { key, ...spec };
    }
  }
  return null;
}
