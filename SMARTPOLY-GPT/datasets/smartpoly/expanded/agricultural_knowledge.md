# SMARTPOLY Agricultural Knowledge Base (`farmingIntelligenceData.js` & `farmingDecisionEngine.js`)

## 1. AI Farming Decision Intelligence Module
SMARTPOLY includes an independent **AI Farming** module (`src/pages/AiFarmingIntelligencePage.jsx`) that helps growers match crops to seasons, locations, outdoor weather, greenhouse light conditions, and investment budgets without altering physical greenhouse fan automation.

## 2. Automated Season & Light Detection (`src/utils/farmingDecisionEngine.js`)
- **`detectCurrentSeasonFromMonth(date)`**:
  - **Kharif (Monsoon)**: June – September (months index `5..8`)
  - **Rabi (Cool / Post-Monsoon)**: October – February (months index `9..11, 0..1`)
  - **Summer / Zaid**: March – May (months index `2..4`)
- **`detectLightExposureFromSensor(lightLux)`**:
  - Uses live or simulated **BH1750** lux telemetry: `>= 1500 lux` maps automatically to `'full-sun'` (`Full Sun, 6+ hrs direct light`), and `< 1500 lux` maps to `'partial-shade'` (`Partial Shade / Shade Net, 4–6 hrs`). Users can toggle manual overrides and click **Restore Auto Month & Sensor Light**.

## 3. Seasonal Crop Recommendation Logic (`generateSeasonalRecommendations`)
Inputs: `regionId` (`tn-plains`, `semi-arid`, `coastal`, `hill-cool`, `polyhouse`), `seasonId`, `waterAvailability` (`limited`, `moderate`, `assured`), `lightExposure`, live `weatherData`, and `sensorContext`.
- **Supplementary Temperature Match**: Prefers verified outdoor temperature (`weatherData.current.temperature_c`) when available; falls back cleanly to greenhouse temperature if outdoor weather is unavailable. Never fabricates weather readings.
- **Tier Classification**:
  - **`RECOMMENDED` (`GOOD MATCH`)**: Matches season, region, water supply (`limited` rejects `'High'` and `'Moderate-High'` water crops), light exposure, and is not outside `tempRangeC`.
  - **`CONDITIONAL` (`MODERATE FIT`)**: Matches season or region and meets water constraint.
  - **`LOW_FIT` (`OFF-SEASON`)**: Remaining crops sorted at the bottom.

## 4. Expanded 35-Crop Catalogue (`src/data/farmingIntelligenceData.js`)
Organized across **6 categories** (`35` built-in crops + `1` `custom` entry, zero duplicates, all backed by local `.jpg` images in `public/images/crops/`):
1. **Vegetables (12)**: Tomato, Brinjal, Chilli, Okra, Cucumber, Bitter Gourd, Bottle Gourd, French Beans, Spinach (Palak), Capsicum, Amaranthus (Keerai), Carrot.
2. **Fruits (6)**: Banana, Papaya, Watermelon, Guava (Koyya), Mango (Maambazham), Strawberry.
3. **Herbs (6)**: Tulsi (Holy Basil), Mint (Pudina), Coriander, Curry Leaves, Aloe Vera, Fenugreek (Methi).
4. **Flowers (4)**: Rose, Jasmine (Malligai), Marigold (Chendu Malli), Hibiscus (Chemparuthi).
5. **Cereals and Millets (4)**: Maize (Makka Cholam / Corn), Finger Millet (Ragi / Kelvaragu), Pearl Millet (Bajra / Cumbu), Sorghum (Cholam / Jowar).
6. **Commercial Crops (3)**: Groundnut (Peanut / Verkadalai), Turmeric (Manjal), Ginger (Inji).

*(Total: 12 Vegetables + 6 Fruits + 6 Herbs + 4 Flowers + 4 Cereals/Millets + 3 Commercial Crops = **35 distinct crops** + **Custom Crop** builder.)*

## 5. 15-Section Farmer Cultivation Handbook (`CropCultivationGuide.jsx`)
Each crop presents clean, emoji-free, single-column sections grouped into 3 farming phases:
- **Part 1 · Growing Conditions & Climate (`01–07`)**: Crop Introduction, Suitable Soil, Soil pH, Suitable Temperature, Humidity Requirements, Sunlight Requirements, Watering Instructions.
- **Part 2 · Soil Prep, Planting & Growth (`08–12`)**: Fertilizer Requirements, Land Preparation, Seed Selection and Sowing, Plant Spacing, Growing Stages.
- **Part 3 · Crop Care, Harvest & Practical Advice (`13–15`)**: Common Pests and Diseases, Harvesting Time and Method, Practical Cultivation Tips.

## 6. Economics & Live Agmarknet Integration (`EconomicsPage.jsx`, `InvestmentProfitEstimator.jsx`)
- `calculateProfitEstimate()` computes `totalCost = sum(seed, fertilizer, soilPrep, irrigation, labour, other)`, `expectedRevenue = expectedYieldKg * marketPricePerKg`, `netProfit = expectedRevenue - totalCost`, and ROI % cleanly (returning `null` if price is missing rather than inventing prices).
- Live `GET /api/market/prices` fetches Indian wholesale modal rates (`₹/kg`, converted from `₹/quintal ÷ 100`) from **Agmarknet / data.gov.in** (`resource/9ef84268-d588-465a-a308-a864a43d0070`) across Tamil Nadu, Karnataka, Kerala, Andhra Pradesh, Maharashtra, and Telangana.
