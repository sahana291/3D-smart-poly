# Tulsi (*Ocimum tenuiflorum*) Cultivation & Research Profile

## 1. Role in SMARTPOLY
**Tulsi** (*Ocimum tenuiflorum*, Holy Basil / *Thulasi*) is the primary flagship crop of SMARTPOLY's **`60 × 40 cm`** miniature greenhouse Digital Twin, plant stress research baseline (`ml/research_advisory.py`), accelerated 3D growth simulation (`backend/growth_simulator.py`), and Tamil Nadu agronomic economics reference (`EconomicsPage.jsx`).

## 2. Published Research Reference Parameters (`ml/research_advisory.py` & `ml/data/tulsi_environmental_dataset.csv`)
SMARTPOLY anchors Tulsi thermal, humidity, and drought thresholds strictly in peer-reviewed studies:
- **Thermal Response — Walters & Currey (2019)** (*HortScience* 54(11):1915–1920, `doi:10.21273/HORTSCI12976-18`):
  - Tested 5 growth-chamber setpoints (`11, 17, 23, 29, 35 °C`) under `268–366 µmol/m²/s` PPFD.
  - Base temperature `Tb ~ 10.9 °C`; `11 °C` = cold stress (`High`), `17 °C` = suboptimal (`Moderate`), `23 °C` = linear growth (`Normal`), `29 °C` = peak fresh-mass gain (`Normal`), `35 °C` = superoptimal fresh-mass decline (`High`).
  - Implemented advisory bands for Tulsi: `< 15 °C` (`High`), `15–< 20 °C` (`Moderate`), **`20.0–30.5 °C` (`Normal` / `LOW`)**, `> 30.5–< 35.0 °C` (`Moderate`), `>= 35.0 °C` (`High`).
- **Controlled Environment Regime — Chutimanukul et al. (2022)** (*Frontiers in Plant Science*, `doi:10.3389/fpls.2022.1008917`):
  - Plant Factory with Artificial Lighting (PFAL) hydroponic regime: `25–30 °C`, `70–75%` relative humidity, `~200 µmol/m²/s` LED PPFD.
- **Substrate Moisture / Drought Stress — Toth et al. (2026)** (*Horticulturae* 12(4):470, `doi:10.3390/horticulturae12040470`):
  - Gravimetric Soil Water Capacity (% SWC / Field Capacity): `70% SWC/FC` (well-watered control -> `Normal`), `50% SWC/FC` (moderate drought -> `Moderate`), `30% SWC/FC` (severe drought -> `High`).

## 3. Agronomic Profile (`farmingIntelligenceData.js` & `EconomicsPage.jsx`)
- **Climate & Tamil Nadu Cultivation**: Suited to tropical/subtropical warmth (`20–32 °C`), moderate humidity, full to bright partial sunlight, and well-drained sandy-loam/red-loam soils (`pH ~5.5–7.5` range across TNAU guidance).
- **Harvest Cycle (TNAU Reference)**:
  - **First Harvest**: Approximately **`90` days** after planting/transplanting.
  - **Subsequent Ratoon Harvests**: Every **`~65–75` days** depending on irrigation and fertilization.
- **Field Yield & 1-Acre Sample Economics (TNAU)**:
  - Average fresh herbage yield: **`10,000 kg/hectare/year`** (rainfed/average), up to **`20,000 kg/hectare/year`** (irrigated potential).
  - Documented TNAU **1-acre farmer case record**: `15,000 kg/acre/year` fresh leaves at `₹6/kg` = **`₹90,000` gross revenue**, **`₹5,425` reported expenses**, **`₹84,575` net income** (educational benchmark only, not a guarantee of commercial greenhouse profit from a `60 × 40 cm` prototype).

## 4. Accelerated Digital Twin Growth Stages (`backend/growth_simulator.py`)
In 3D simulation mode, Tulsi progresses gradually over **15 minutes (`900` seconds)** (`STAGE_DURATION_SECONDS = 180.0`):
1. `SEEDLING` (`0–3 min`): `0–20%`, `2.5–6.5 cm`, 3D scale `0.18–0.34`
2. `EARLY GROWTH` (`3–6 min`): `20–40%`, `6.5–13.0 cm`, 3D scale `0.34–0.52`
3. `VEGETATIVE` (`6–9 min`): `40–65%`, `13.0–21.0 cm`, 3D scale `0.52–0.70`
4. `DEVELOPING` (`9–12 min`): `65–85%`, `21.0–28.5 cm`, 3D scale `0.70–0.86`
5. `MATURE` (`12–15 min`): `85–100%`, `28.5–34.4 cm`, 3D scale `0.86–1.00`
*(Clearly labeled as `ACCELERATED PLANT GROWTH SIMULATION`; real biological Tulsi requires ~90 days to first harvest.)*

## 5. Rose (*Rosa spp.*) Companion Twin Profile
For comparison, SMARTPOLY's second Digital Twin models **Rose** with a cooler thermal optimum (**`15.0–25.0 °C`** normal, `<10 °C` or `>=35 °C` high stress) and 1-acre economics comparing open-field loose flowers (`₹1.50 L` setup, `₹4.00 L` gross, `₹2.80 L` net) vs. NHB polyhouse cut stems (`₹50.80 L` setup, `₹21.60 L` gross, `₹16.10 L` net).
