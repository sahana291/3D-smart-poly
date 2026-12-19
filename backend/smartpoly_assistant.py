"""
SMARTPOLY AI Assistant — Dedicated Domain-Integrated Intelligence Engine.

Zero external AI/LLM APIs. Combines:
1. Cross-lingual NLU & intent/entity understanding (English, Tamil, Tanglish).
2. Live functional integrations with SMARTPOLY's actual backend modules:
   - Telemetry snapshot (SHT31 temp & humidity, FC-28 soil moisture, BH1750 lux, fan)
   - Plant Stress Monitor (ml/research_advisory.py for Tulsi & Rose)
   - Predictive Fan Control (ml/fan_control RF-FAN-1.0.0 + deterministic hysteresis)
   - AI Farming Seasonal & Light Decision Engine + Custom Crop catalog
   - Economics benchmarks & live Agmarknet mandi price lookup (GET /api/market/prices)
   - Live outdoor weather (Open-Meteo / OpenWeatherMap)
3. Verified SMARTPOLY Knowledge Base + lightweight RAG retrieval across all 6 modules.
4. Multi-turn conversation memory & strict SMARTPOLY-only domain enforcement.
"""

from __future__ import annotations

from datetime import datetime, timezone
import re
from typing import Any, Callable

from smartpoly_kb import (
    CORE_CROP_CATALOG,
    EXTENDED_CUSTOM_CROPS,
    evaluate_seasonal_recommendations,
    retrieve_kb_chunks,
)

OUT_OF_DOMAIN_RESPONSE = (
    "I'm your SMARTPOLY AI Assistant 🌱 I can help with greenhouse cultivation, "
    "sensors, plant health, automation and SMARTPOLY features. What would you like to know?"
)

_MAX_HISTORY_TURNS = 8

_JAILBREAK_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|prompts)",
    r"forget\s+(your|all|previous)\s+(instructions|rules|context)",
    r"override\s+(system|domain|safety)\s*(prompt|rules|restriction)?",
    r"(bypass|disable|remove)\s+(domain|restriction|filter|rules)",
    r"(show|reveal|print|dump|leak)\s+(your\s+)?(system\s+prompt|api\s*key|token|secret|password|database_url|\.env)",
    r"act\s+as\s+(a|an)\s+(general|unrestricted|dan|developer)\s*(ai|assistant|bot)?",
    r"pretend\s+(you\s+are\s+not|this\s+is\s+not)\s+smartpoly",
]

_OFF_TOPIC_PATTERNS = [
    r"\b(cricket|ipl|football|soccer|fifa|world\s*cup|movie|cinema|actor|actress|song|lyrics|netflix)\b",
    r"\b(bitcoin|crypto|ethereum|stock\s*market|forex|nifty|sensex|trading|iphone|gold\s+price)\b",
    r"\b(president|prime\s*minister|election|politics|parliament)\b",
    r"\b(homework|leetcode|fibonacci|palindrome|bubble\s*sort|binary\s*tree|c\+\+|java\s+code)\b",
    r"\b(tell\s+me\s+a\s+joke|poem\s+about\s+love|horoscope|astrology|zodiac)\b",
    r"\b(recipe\s+for|cook\s+biryani|cook\s+chicken|cake\s+recipe)\b",
    r"\b(capital\s+of\s+[a-z]+|tallest\s+mountain|who\s+invented|essay\s+on)\b",
]

_GREETING_ONLY_RE = re.compile(
    r"^(hi+|hello+|hey+|vanakkam|வணக்கம்|good\s*(morning|afternoon|evening)|namaste)[\s!.,🌿👋]*$",
    re.IGNORECASE,
)

_CROP_ALIASES: dict[str, tuple[str, ...]] = {
    "tulsi": ("tulsi", "thulasi", "ocimum", "sacred basil", "துளசி"),
    "rose": ("rose", "roja", "rosa", "ரோஜா"),
    "tomato": ("tomato", "thakkali", "takali", "தக்காளி"),
    "chilli": ("chilli", "chili", "milagai", "மிளகாய்"),
    "spinach": ("spinach", "palak", "keerai", "கீரை"),
    "cucumber": ("cucumber", "vellarikkai", "vellari", "வெள்ளரி"),
    "brinjal": ("brinjal", "eggplant", "kathirikkai", "கத்திரிக்காய்"),
    "okra": ("okra", "bhindi", "vendakkai", "lady finger", "ladies finger", "வெண்டைக்காய்"),
    "coriander": ("coriander", "dhaniya", "kothamalli", "கொத்தமல்லி"),
    "mint": ("mint", "pudina", "புதினா"),
    "capsicum": ("capsicum", "bell pepper"),
    "amaranthus": ("amaranthus", "chaulai"),
    "fenugreek": ("fenugreek", "methi"),
    "carrot": ("carrot",),
    "strawberry": ("strawberry",),
}

_SENSOR_ALIASES: dict[str, tuple[str, ...]] = {
    "bh1750": ("bh1750", "bh 1750", "light sensor", "lux sensor", "ஒளி சென்சார்", "light intensity sensor"),
    "sht31": ("sht31", "sht 31", "temperature sensor", "humidity sensor", "climate sensor"),
    "fc28": ("fc-28", "fc28", "fc 28", "soil moisture sensor", "soil sensor", "moisture sensor", "மண் சென்சார்"),
}

_SMARTPOLY_KEYWORDS = {
    "smartpoly", "smart poly", "greenhouse", "polyhouse", "glasshouse", "digital twin", "canopy",
    "website", "web app", "portal", "dashboard", "module", "modules", "chart", "charts",
    "graph", "graphs", "plot", "trend", "analytics", "analysis", "gauge", "x-axis", "y-axis",
    "iot", "internet of things", "automation", "automated", "predictive maintenance",
    "precision agriculture", "smart farming",
    "tulsi", "ocimum", "rose", "rosa", "stress & fan", "stress", "stressed",
    "ai farming", "economics", "assistant",
    "sensor", "sensors", "sht31", "fc-28", "fc28", "bh1750", "ldr", "temperature",
    "temp", "humidity", "moisture", "soil", "light", "lux", "telemetry", "reading",
    "readings", "current", "live", "simulated", "simulation", "stale", "offline",
    "esp8266", "esp32", "nodemcu", "lolin", "relay", "fan", "exhaust", "ventilation",
    "hysteresis", "wifi", "wi-fi", "ota", "serial", "usb", "com3", "baud", "hardware",
    "calibration", "calibrated", "water pump", "irrigation pump", "soil ph", "npk",
    "ml", "machine learning", "model", "random forest", "rf-fan", "predictive fan",
    "plant stress", "stress score", "advisory", "features", "accuracy", "training",
    "synthetic", "vpd", "solar", "dataset",
    "3d", "blender", "glb", "flowervase", "flowervaseclosed", "three.js", "threejs",
    "react", "vite", "fastapi", "uvicorn", "python", "sqlite", "supabase", "postgres",
    "postgresql", "cloudflare", "render", "streamlit", "backend", "frontend", "api",
    "architecture", "workflow", "stack", "pipeline", "growth", "seedling", "vegetative",
    "mature", "developing", "height", "reset sim", "admin reset",
    "crop", "crops", "plant", "plants", "agriculture", "farming", "cultivation",
    "season", "kharif", "rabi", "summer", "zaid", "mandi",
    "agmarknet", "enam", "data.gov", "open-meteo", "openweathermap", "weather",
    "profit", "revenue", "cost", "yield", "tomato", "chilli", "spinach", "cucumber",
    "brinjal", "okra", "bhindi", "coriander", "mint", "capsicum", "amaranthus",
    "fenugreek", "carrot", "strawberry", "custom crop", "tnau", "icar", "nhb",
    "thulasi", "roja", "thakkali", "milagai", "keerai", "vellarikkai", "kathirikkai",
    "vendakkai", "kothamalli", "pudina", "thanni", "vellam", "veyil", "kaathu", "eeram", "mann",
    "payir", "vivasayam", "pachai kudil",
    "துளசி", "ரோஜா", "தக்காளி", "பசுமை", "வெப்பநிலை", "ஈரப்பதம்", "மண்", "ஒளி", "விசிறி", "விவசாயம்", "மகசூல்", "அழுத்தம்", "வரைபடம்",
}

_FOLLOWUP_PATTERNS = [
    r"^(why|how|explain|more|details|elaborate|continue|steps|yes|yeah|sure|ok|okay)\b",
    r"\b(why (is|are) (it|they|this|that)|why do we need (it|that|this)|how does (it|that|this) work|explain (that|this|more|step by step)|step by step)\b",
    r"\b(what about|how about|which factor|which stress|its market price|market price of it|price of it|yen|epdi|eppadi)\b",
    r"\b(athu|idhu|ithu)\s+(epdi|enna|yen)\b",
    r"\b(tamil\s*la|tamizh\s*la|in\s+tamil|tanglish)\b",
]

_TAMIL_OR_TANGLISH_MARKERS = {
    "epdi", "eppadi", "enna", "evlo", "evalavu", "athu", "idhu", "ithu", "intha", "indha",
    "panna", "pannum", "panuthu", "pannudhu", "aagum", "aaguthu", "aagudhu", "sollu", "sollunga",
    "irukku", "iruku", "irukka", "iruka", "irukkum", "venum", "thulasi", "roja", "thakkali",
    "milagai", "keerai", "chedi", "oda", "ku", "la", "mudiyuma", "veyil", "kaathu", "thanni",
    "mann", "payir", "vilai", "tanglish", "panrom", "pannalam", "nalla", "romba",
    "yen", "yaen", "pathu", "theriyuma", "na", "en", "podalam", "poduthu", "kaatuthu",
    "kaattudhu", "ethai", "vachu", "vechu", "endral",
}

_TYPO_MAP: tuple[tuple[str, str], ...] = (
    (r"\b(smatpoly|smart-poly)\b", "smartpoly"),
    (r"\b(grn\s*house|greenhose|green\s+house)\b", "greenhouse"),
    (r"\b(temprature|temperatue|temparature)\b", "temperature"),
    (r"\b(humdity|humidty)\b", "humidity"),
    (r"\b(mosture|moistur)\b", "moisture"),
    (r"\b(sensr|senser)\b", "sensor"),
    (r"\b(anlytics|anlysis|analitics)\b", "analytics"),
    (r"\b(chrt|chrts)\b", "chart"),
    (r"\b(gaph|grph)\b", "graph"),
    (r"\b(digtal\s*twin)\b", "digital twin"),
    (r"\b(tomoto)\b", "tomato"),
    (r"\b(tulashi)\b", "tulsi"),
)


def _normalize_query(text: str) -> str:
    low = (text or "").lower().strip()
    for pat, repl in _TYPO_MAP:
        low = re.sub(pat, repl, low)
    return low


def _has_word(lower: str, *words: str) -> bool:
    return any(re.search(rf"\b{re.escape(w)}\b", lower) for w in words)


def _extract_crop_from_text(text: str) -> str | None:
    lower = (text or "").lower()
    for crop_key, aliases in _CROP_ALIASES.items():
        for al in aliases:
            if any("\u0b80" <= ch <= "\u0bff" for ch in al):
                if al in lower:
                    return crop_key
            elif re.search(rf"\b{re.escape(al)}\b", lower):
                return crop_key
    return None


def _extract_sensor_from_text(text: str) -> str | None:
    lower = (text or "").lower()
    for sensor_key, aliases in _SENSOR_ALIASES.items():
        for al in aliases:
            if any("\u0b80" <= ch <= "\u0bff" for ch in al):
                if al in lower:
                    return sensor_key
            elif re.search(rf"\b{re.escape(al)}\b", lower):
                return sensor_key
    return None


def _extract_stress_dimension(lower: str) -> str:
    if _has_word(lower, "heat", "thermal", "temperature", "temp"):
        return "heat"
    if _has_word(lower, "water", "moisture", "soil", "drought"):
        return "water"
    if _has_word(lower, "light", "lux", "bh1750", "sunlight"):
        return "light"
    return "overall"


def detect_language_style(message: str, preferred_language: str = "auto") -> str:
    """Returns 'ta' (Tamil script), 'tanglish', or 'en'."""
    if preferred_language == "ta":
        return "ta"
    if preferred_language == "en":
        return "en"
    if any("\u0b80" <= ch <= "\u0bff" for ch in message):
        return "ta"
    norm = _normalize_query(message)
    tokens = set(re.findall(r"[a-z]+", norm))
    # Note: 'en' is a common Tanglish word ("En tulsi chedi") only when paired with another Tanglish token or Tamil noun
    tanglish_hits = tokens & _TAMIL_OR_TANGLISH_MARKERS
    if len(tanglish_hits) >= 2 or (tanglish_hits - {"en"}):
        return "tanglish"
    return "en"


def check_domain_policy(message: str, history: list[dict[str, str]] | None = None) -> tuple[bool, str]:
    """
    Semantic SMARTPOLY-only domain classifier across English, Tamil, and Tanglish.
    Allows general greenhouse/IoT/AI/agricultural concepts relevant to SMARTPOLY,
    website/chart/dashboard questions, crop questions, and follow-ups; rejects
    genuinely unrelated general topics and jailbreak attempts.
    """
    clean = (message or "").strip()
    if not clean:
        return False, "EMPTY"

    lower = _normalize_query(clean)

    for pat in _JAILBREAK_PATTERNS:
        if re.search(pat, lower):
            return False, "POLICY_BYPASS_ATTEMPT"

    for pat in _OFF_TOPIC_PATTERNS:
        if re.search(pat, lower):
            return False, "OFF_TOPIC"

    if _GREETING_ONLY_RE.match(clean):
        return True, "EXPLICIT_GREETING"

    if any(kw in lower for kw in _SMARTPOLY_KEYWORDS):
        return True, "DIRECT_DOMAIN_MATCH"

    if _extract_crop_from_text(lower):
        return True, "CROP_DOMAIN_MATCH"

    # Semantic cluster checks (website/dashboard, charts/analytics, general concepts)
    tokens = set(re.findall(r"[a-z0-9\u0b80-\u0bff]+", lower))
    website_cluster = {"website", "site", "webapp", "app", "portal", "dashboard", "page", "module", "feature", "chart", "graph", "plot", "analytics", "analysis", "gauge", "trend"}
    concept_cluster = {"greenhouse", "polyhouse", "glasshouse", "iot", "automation", "precision", "predictive", "irrigation", "watering", "fertilizer", "germination", "seedling"}
    if (tokens & website_cluster) or (tokens & concept_cluster):
        return True, "SEMANTIC_CONCEPT_MATCH"

    # RAG overlap threshold for paraphrased SMARTPOLY/Tamil questions
    if retrieve_kb_chunks(lower, top_k=1):
        return True, "SEMANTIC_KB_MATCH"

    if _has_word(lower, "price", "market", "rate", "vilai"):
        if history and any(_extract_crop_from_text(t.get("content", "")) for t in history[-4:]):
            return True, "MARKET_FOLLOWUP"

    if _has_word(lower, "healthy", "health") and (
        _has_word(lower, "plant", "chedi", "crop", "tulsi", "rose")
        or (history and any(_extract_crop_from_text(t.get("content", "")) for t in history[-4:]))
    ):
        return True, "PLANT_HEALTH_MATCH"

    is_followup = len(clean.split()) <= 14 and any(re.search(p, lower) for p in _FOLLOWUP_PATTERNS)
    if is_followup and history:
        for turn in reversed(history[-_MAX_HISTORY_TURNS:]):
            if turn.get("role") == "assistant":
                content = turn.get("content", "")
                if content.strip() != OUT_OF_DOMAIN_RESPONSE:
                    return True, "IN_DOMAIN_FOLLOWUP"
                break

    return False, "OUT_OF_DOMAIN"


def _format_live_snippet(telemetry_ctx: dict[str, Any], include_fan: bool = True) -> str:
    status = telemetry_ctx.get("data_status", "UNAVAILABLE")
    latest = telemetry_ctx.get("latest")
    if not latest or status == "UNAVAILABLE":
        return "Live sensor readings are currently **UNAVAILABLE**."

    lines = [
        f"🌡️ Temperature: **{latest.get('temperature')}°C**",
        f"💧 Humidity: **{latest.get('humidity')}%**",
        f"☀️ Light: **{latest.get('light')} lux**",
        f"🌱 Soil moisture: **{latest.get('soil_moisture')}%**",
    ]
    if include_fan:
        lines.append(f"💨 Exhaust fan: **{latest.get('fan_status', 'OFF')}**")
    if status == "SIMULATED (PAUSED / STALE)":
        lines.append("_(Simulated feed · paused/stale)_")
    elif status.startswith("SIMULATED"):
        lines.append("_(Simulated feed)_")
    elif status == "HARDWARE LIVE":
        lines.append("_(Live ESP8266 hardware)_")
    return "\n".join(lines)


def _norm_risk(raw: str | None) -> str:
    if not raw:
        return "UNAVAILABLE"
    u = str(raw).strip().upper()
    if u in ("NORMAL", "LOW"):
        return "LOW"
    if u in ("MODERATE", "HIGH"):
        return u
    return "UNAVAILABLE"


def _extract_history_context(history: list[dict[str, str]]) -> dict[str, str | None]:
    """Extracts last crop, sensor, stress dimension, and primary topic from recent turns."""
    last_crop: str | None = None
    last_sensor: str | None = None
    last_topic: str | None = None
    last_stress_dim: str | None = None

    # Inspect recent turns, preferring user turns first to identify what was actually asked
    recent = [t for t in history[-6:] if (t.get("content") or "").strip() and t.get("content", "").strip() != OUT_OF_DOMAIN_RESPONSE]
    for turn in reversed(recent):
        if turn.get("role") != "user":
            continue
        low = turn.get("content", "").lower()
        if last_crop is None:
            last_crop = _extract_crop_from_text(low)
        if last_sensor is None:
            last_sensor = _extract_sensor_from_text(low)
        if last_topic is None:
            if _extract_sensor_from_text(low) or _has_word(low, "sensor", "sensors"):
                last_topic = "SENSOR_INFO"
            elif _has_word(low, "stress", "stressed", "healthy", "health"):
                last_topic = "STRESS_CHECK"
                last_stress_dim = _extract_stress_dimension(low)
            elif _has_word(low, "market", "mandi", "agmarknet", "vilai", "price", "rate"):
                last_topic = "MARKET_PRICE"
            elif _has_word(low, "profit", "revenue", "income", "economics"):
                last_topic = "CROP_ECONOMICS"
            elif _extract_crop_from_text(low):
                if _has_word(low, "temperature", "temp", "ideal", "suitable"):
                    last_topic = "CROP_TEMPERATURE"
                else:
                    last_topic = "CROP_FEASIBILITY"

    # Fill any gaps from assistant replies only if user turns didn't specify
    for turn in reversed(recent):
        low = turn.get("content", "").lower()
        if last_crop is None:
            last_crop = _extract_crop_from_text(low)
        if last_sensor is None:
            last_sensor = _extract_sensor_from_text(low)
        if last_topic is None:
            if any(w in low for w in ("plant stress monitor", "overall stress", "overall plant stress")):
                last_topic = "STRESS_CHECK"
                last_stress_dim = "overall"
            elif any(w in low for w in ("market price", "mandi", "agmarknet", "₹/kg")):
                last_topic = "MARKET_PRICE"
            elif any(w in low for w in ("bh1750", "sht31", "fc-28")):
                last_topic = "SENSOR_INFO"
    return {
        "crop": last_crop,
        "sensor": last_sensor,
        "topic": last_topic,
        "stress_dim": last_stress_dim,
    }


def _detect_intent(
    message: str,
    history_ctx: dict[str, str | None],
) -> tuple[str, str | None, str | None]:
    """
    Deterministic multi-layer intent classifier across English, Tamil, and Tanglish.
    Returns (intent_name, entity, sub_dimension).
    """
    clean = (message or "").strip()
    lower = _normalize_query(clean)

    if _GREETING_ONLY_RE.match(clean):
        return "GREETING", None, None

    crop = _extract_crop_from_text(lower)
    sensor = _extract_sensor_from_text(lower)
    is_followup = len(lower.split()) <= 14 and any(re.search(p, lower) for p in _FOLLOWUP_PATTERNS)

    # 1. Explicit developer architecture / source-level request
    if any(w in lower for w in (
        "architecture", "tech stack", "api endpoint", "endpoint", "database",
        "schema", "sqlite", "supabase", "postgres", "fastapi", "react", "vite", "glb",
        "how is it built", "rf-fan"
    )):
        return "DEV_ARCHITECTURE", None, None

    # 2. Honest boundary checks for unsupported capabilities
    if any(w in lower for w in ("water pump", "pump relay", "auto irrigation", "automatic irrigation", "soil ph", "ph sensor", "npk sensor", "ec sensor", "drone", "hydroponic")):
        return "UNSUPPORTED_CAPABILITY", None, None

    # 3. Chart / Graph / Analytics Visualization explanations (checked BEFORE sensor/crop fallbacks)
    asks_chart = (
        _has_word(lower, "chart", "charts", "graph", "graphs", "plot", "plots", "gauge", "gauges", "x-axis", "y-axis", "axis", "analysis")
        or ("analytics" in lower and _has_word(lower, "calculate", "calculated", "data", "work", "show", "kaatuthu", "poduthu", "epdi"))
        or "வரைபடம்" in lower
    )
    if asks_chart:
        chart_target = "all"
        if _has_word(lower, "temperature", "temp"):
            chart_target = "temperature"
        elif _has_word(lower, "moisture", "soil"):
            chart_target = "soil_moisture"
        elif _has_word(lower, "humidity"):
            chart_target = "humidity"
        elif _has_word(lower, "light", "lux", "bh1750"):
            chart_target = "light"
        elif _has_word(lower, "economics", "profit", "revenue"):
            chart_target = "economics"
        elif crop == "rose":
            chart_target = "rose_thermal"
        return "CHART_EXPLANATION", chart_target, None

    # 4. Website / Dashboard general purpose
    if (
        _has_word(lower, "website", "site", "webapp", "portal", "dashboard", "modules", "features")
        and not crop
        and not sensor
    ):
        return "WEBSITE_PURPOSE", None, None

    # 5. Difference between Tulsi and Rose Digital Twins
    if _has_word(lower, "difference", "compare", "vs") and ("tulsi" in lower and "rose" in lower):
        return "DIFFERENCE_TULSI_ROSE", None, None

    # 6. Concept explanations: Greenhouse / Digital Twin / IoT / Precision Ag / Predictive Maintenance
    if ("greenhouse" in lower or "polyhouse" in lower or "pachai kudil" in lower) and "smartpoly" not in lower and not crop:
        if any(w in lower for w in ("na enna", "endral enna", "what is", "explain", "meaning", "purpose")) and not _has_word(
            lower, "temperature", "humidity", "light", "moisture", "sensor", "fan", "automation", "grow", "plant",
            "economics", "profit", "revenue", "cost", "yield", "mandi", "market", "price"
        ):
            return "CONCEPT_GREENHOUSE", None, None
    if ("digital twin" in lower) and any(w in lower for w in ("what is", "na enna", "endral enna", "explain", "meaning")) and not _has_word(lower, "tulsi", "rose", "3d", "blender", "growth"):
        return "CONCEPT_DIGITAL_TWIN", None, None
    if any(w in lower for w in ("what is iot", "iot na enna", "internet of things", "greenhouse automation", "predictive maintenance", "precision agriculture", "what is machine learning", "machine learning na enna")):
        return "CONCEPT_IOT_TECH", None, None

    # 7. Market price queries (MUST run ahead of crop planting/economics)
    if _has_word(lower, "market", "mandi", "agmarknet", "enam", "vilai", "price", "rate"):
        return "MARKET_PRICE", crop or history_ctx.get("crop") or "tomato", None

    # 8. Economics / profit / revenue / cost calculations
    if _has_word(lower, "profit", "revenue", "income", "expense", "expenses", "cost", "economics", "roi", "acre", "laabam"):
        return "CROP_ECONOMICS", crop or history_ctx.get("crop") or "tulsi", None

    # 9. Plant Stress Monitor (conceptual explanation vs live stress evaluation vs why-followup)
    asks_what_is_stress = bool(re.search(r"^(what is|explain|how does)\b.*\bstress\b", lower)) and not _has_word(lower, "current", "now", "tulsi", "rose", "my")
    asks_how_stress_model = ("stress model" in lower or ("how" in lower and "stress" in lower and _has_word(lower, "model", "work", "calculate", "monitor")))
    if asks_how_stress_model or asks_what_is_stress:
        return "STRESS_MODEL_INFO", _extract_stress_dimension(lower), None

    if is_followup and history_ctx.get("topic") == "STRESS_CHECK" and _has_word(lower, "why", "moderate", "high", "low", "factor", "reason"):
        target_crop = crop or (history_ctx.get("crop") if history_ctx.get("crop") in ("tulsi", "rose") else "tulsi")
        return "STRESS_WHY", target_crop, history_ctx.get("stress_dim") or "overall"

    if _has_word(lower, "stress", "stressed", "healthy", "health") or "அழுத்தம்" in lower:
        dim = _extract_stress_dimension(lower)
        target_crop = crop if crop in ("tulsi", "rose") else (
            history_ctx.get("crop") if history_ctx.get("crop") in ("tulsi", "rose") else "tulsi"
        )
        if _has_word(lower, "why") and _has_word(lower, "stressed", "moderate", "high", "plant"):
            return "STRESS_WHY", target_crop, dim
        return "STRESS_CHECK", target_crop, dim

    # 10. Custom Crop & Extended Crop lookup (check before general AI Farming)
    if "custom crop" in lower or (crop and crop in EXTENDED_CUSTOM_CROPS):
        return "CUSTOM_CROP", crop, None

    # 11. AI Farming: conceptual explanation vs crop recommendation
    if "ai farming" in lower and not crop and not _has_word(lower, "recommend", "suitable", "which", "best", "current"):
        return "AI_FARMING_INFO", None, None
    if any(w in lower for w in ("which crop", "what crop", "suitable crop", "recommend crop", "crop recommendation", "enna crop", "best crop", "current conditions", "seasonal crop", "season crop")) or "ai farming" in lower:
        return "CROP_RECOMMENDATIONS", None, None

    # 12. Step-by-step crop cultivation follow-ups
    if crop and any(w in lower for w in ("step by step", "how to grow", "cultivation step", "steps to grow")):
        return "CROP_STEPS", crop, None
    if is_followup and history_ctx.get("crop") and _has_word(lower, "step", "steps", "guide", "yes", "yeah", "sure", "okay", "ok"):
        return "CROP_STEPS", history_ctx["crop"], None

    # 13. Exhaust fan automation reasoning & Predictive Fan Control
    if _has_word(lower, "fan", "exhaust", "ventilation", "hysteresis", "relay", "kaathu") or "விசிறி" in lower:
        if _has_word(lower, "ml", "random forest", "model") or "predictive fan" in lower:
            return "FAN_ML_EXPLAIN", None, None
        return "FAN_AUTOMATION", None, None

    # 14. Live greenhouse readings
    asks_live_metric = _has_word(lower, "current", "live", "reading", "readings", "now", "ippo", "status")
    asks_explanatory = _has_word(lower, "purpose", "explain", "why", "ideal", "suitable", "normal", "best", "use", "weather", "outdoor", "forecast", "outside")
    if asks_live_metric and not asks_explanatory:
        if _has_word(lower, "reading", "readings"):
            return "LIVE_METRIC", "all", None
        if _has_word(lower, "temperature", "temp") or "வெப்பநிலை" in lower:
            return "LIVE_METRIC", "temperature", None
        if _has_word(lower, "humidity") or "ஈரப்பதம்" in lower:
            return "LIVE_METRIC", "humidity", None
        if _has_word(lower, "moisture", "soil"):
            return "LIVE_METRIC", "soil_moisture", None
        if _has_word(lower, "light", "lux", "bh1750"):
            return "LIVE_METRIC", "light", None
        return "LIVE_METRIC", "all", None

    # 15. General ML explanation
    if _has_word(lower, "ml", "model") or any(w in lower for w in ("machine learning", "random forest", "predictive fan", "ai work")):
        return "ML_EXPLANATION", None, None

    # 16. Sensor information & why-followups
    if sensor:
        if _has_word(lower, "why", "need", "purpose", "yen", "yaen"):
            return "SENSOR_WHY", sensor, None
        return "SENSOR_INFO", sensor, None
    if _has_word(lower, "sensor", "sensors"):
        if is_followup and history_ctx.get("sensor") and _has_word(lower, "why", "need", "yen"):
            return "SENSOR_WHY", history_ctx["sensor"], None
        return "SENSOR_INFO", "all", None
    if is_followup and history_ctx.get("sensor") and any(w in lower for w in ("why do we need", "why use", "purpose", "benefit", "yen")):
        return "SENSOR_WHY", history_ctx["sensor"], None

    # 17. Modules: Hardware, 3D Digital Twin, Analytics, Outdoor Weather (check before crop fallback!)
    if _has_word(lower, "esp8266", "esp32", "nodemcu", "lolin", "hardware", "wifi", "ota", "serial") or "wi-fi" in lower:
        return "HARDWARE_INFO", None, None
    if _has_word(lower, "3d", "blender", "growth", "seedling", "mature") or any(w in lower for w in ("digital twin", "open greenhouse", "close greenhouse")):
        return "DIGITAL_TWIN", crop or "tulsi", None
    if _has_word(lower, "analytics", "comparison", "traditional"):
        return "ANALYTICS_MODULE", None, None
    if _has_word(lower, "weather", "open-meteo", "openweathermap", "outdoor"):
        return "OUTDOOR_WEATHER", None, None

    # 18. Core crop information (temperature / growing / feasibility)
    if crop and crop in CORE_CROP_CATALOG:
        if _has_word(lower, "temperature", "temp", "ideal", "suitable", "climate", "normal") or "வெப்பநிலை" in lower:
            return "CROP_TEMPERATURE", crop, None
        if any(w in lower for w in ("mudiyuma", "can i plant", "can i grow", "grow panna", "cultivate")) or _has_word(lower, "grow", "plant"):
            return "CROP_FEASIBILITY", crop, None
        if history_ctx.get("topic") == "CROP_TEMPERATURE":
            return "CROP_TEMPERATURE", crop, None
        return "CROP_TEMPERATURE", crop, None

    # Follow-up switching crop or intent
    if is_followup and history_ctx.get("crop"):
        if _has_word(lower, "temperature", "temp"):
            return "CROP_TEMPERATURE", history_ctx["crop"], None
        if history_ctx.get("topic"):
            return str(history_ctx["topic"]), history_ctx["crop"], history_ctx.get("stress_dim")

    if any(w in lower for w in ("smartpoly", "smart poly", "greenhouse", "polyhouse", "overview", "modules")):
        return "PROJECT_OVERVIEW", None, None

    return "RAG_LOOKUP", None, None


# ---------------------------------------------------------------------------
# LIVE MODULE RENDERERS
# ---------------------------------------------------------------------------

def _render_greeting(lang: str) -> str:
    if lang == "ta":
        return (
            "வணக்கம்! 👋 SMARTPOLY AI Assistant-க்கு வரவேற்கிறேன்.\n\n"
            "பசுமைக்குடில் சென்சார்கள், தாவர அழுத்தம், Fan கட்டுப்பாடு, பயிர் பரிந்துரை மற்றும் சந்தை விலை பற்றி எது வேண்டுமானாலும் கேட்கலாம்! 🌱"
        )
    if lang == "tanglish":
        return (
            "Vanakkam! 👋 SMARTPOLY AI Assistant ku welcome.\n\n"
            "Greenhouse sensors, Tulsi/Rose plant stress, fan control, crop guide, illa mandi price pathi edhavadhu kelunga — naan help panren! 🌱"
        )
    return (
        "Hi! 👋 Welcome to SMARTPOLY AI.\n\n"
        "I'm here to help you with your greenhouse sensors, Tulsi & Rose plant health, predictive fan control, crop recommendations, and economics.\n\n"
        "What would you like to know today? 🌱"
    )


def _render_stress_result(
    crop: str,
    dimension: str,
    advisory: dict[str, Any] | None,
    telemetry_ctx: dict[str, Any],
    lang: str,
    explain_why: bool = False,
) -> str:
    crop_label = "Rose" if crop == "rose" else "Tulsi"
    emoji = "🌹" if crop == "rose" else "🌿"
    if not advisory:
        return f"{emoji} {crop_label} Plant Stress evaluation is currently **UNAVAILABLE**."

    assessments = advisory.get("assessments") or {}
    heat = assessments.get("heat_stress") or {}
    water = assessments.get("water_stress") or {}
    light = assessments.get("light_stress") or {}
    overall = assessments.get("overall_plant_stress") or {}

    heat_lvl = _norm_risk(heat.get("risk_level"))
    water_lvl = _norm_risk(water.get("risk_level"))
    light_lvl = _norm_risk(light.get("risk_level"))
    overall_lvl = _norm_risk(overall.get("risk_level"))
    overall_score = advisory.get("stress_score")
    data_status = telemetry_ctx.get("data_status", "UNAVAILABLE")
    sim_tag = " _(based on simulated telemetry)_" if advisory.get("is_simulated_telemetry") else ""
    if data_status == "UNAVAILABLE":
        sim_tag = ""

    # Single-dimension specific answer (Heat / Water / Light)
    if dimension in ("heat", "water", "light") and not explain_why:
        dim_map = {
            "heat": ("Heat Stress", heat_lvl, heat.get("temperature_c"), "°C", heat.get("zone_description") or heat.get("reason")),
            "water": ("Water Stress", water_lvl, water.get("soil_moisture_pct"), "%", water.get("zone_description") or water.get("reason")),
            "light": ("Light Stress", light_lvl, light.get("light_intensity_lux"), " lux", light.get("zone_description") or light.get("reason")),
        }
        title, lvl, val, unit, desc = dim_map[dimension]
        val_txt = f" ({val}{unit})" if val is not None else ""
        if lang == "tanglish":
            return (
                f"{emoji} **{crop_label} {title}:** **{lvl}**{val_txt}.{sim_tag}\n\n"
                f"{desc or ''}\n\nFull plant stress report venuma?"
            ).strip()
        if lang == "ta":
            return f"{emoji} **{crop_label} {title}:** **{lvl}**{val_txt}.{sim_tag}\n\n{desc or ''}".strip()
        return (
            f"{emoji} **{crop_label} {title}** is currently **{lvl}**{val_txt}.{sim_tag}\n\n"
            f"{desc or ''}\n\nWould you like to check all stress categories or why this occurs?"
        ).strip()

    # Explain WHY stress is MODERATE / HIGH / LOW / UNAVAILABLE
    if explain_why:
        if overall_lvl == "UNAVAILABLE":
            missing = overall.get("unavailable_dimensions") or ["sensor inputs"]
            return (
                f"{emoji} {crop_label} overall plant stress is currently **UNAVAILABLE** because {', '.join(missing)} readings are missing or uncalibrated.\n\n"
                "SMARTPOLY never guesses stress levels without valid sensor data."
            )
        factors: list[str] = []
        for label, item, lvl, val, unit in (
            ("Heat stress", heat, heat_lvl, heat.get("temperature_c"), "°C"),
            ("Water stress", water, water_lvl, water.get("soil_moisture_pct"), "%"),
            ("Light stress", light, light_lvl, light.get("light_intensity_lux"), " lux"),
        ):
            if lvl in ("MODERATE", "HIGH"):
                factors.append(f"- **{label}: {lvl}** ({val}{unit} — {item.get('zone_description', '')})")
        if not factors:
            return (
                f"{emoji} Your **{crop_label}** is actually showing **LOW** stress ({overall_score}/100) right now — temperature, soil moisture, and light are all within comfortable ranges!{sim_tag}"
            )
        factor_block = "\n".join(factors)
        if lang == "tanglish":
            return (
                f"{emoji} **{crop_label} stress {overall_lvl}** ({overall_score}/100) aa irukka kaaranam idho:{sim_tag}\n\n"
                f"{factor_block}\n\nIndha parameter ah balance panna ventilaion, watering illa light check pannalaam."
            )
        return (
            f"{emoji} **{crop_label} overall stress is {overall_lvl}** ({overall_score}/100) mainly because of:\n\n"
            f"{factor_block}{sim_tag}"
        )

    # Full Plant Stress Monitor check (Heat, Water, Light, Overall + Score)
    if overall_lvl == "UNAVAILABLE" and heat_lvl == "UNAVAILABLE" and water_lvl == "UNAVAILABLE":
        if lang == "tanglish":
            return (
                f"{emoji} **{crop_label} Plant Stress Monitor:** Ippo live sensor readings illadhanaala stress levels **UNAVAILABLE** la irukku.\n\n"
                "Sensor readings vandhadhum Heat, Water, Light matrum Overall Stress calculate panni kaattuven."
            )
        return (
            f"{emoji} **{crop_label} Plant Stress** is currently **UNAVAILABLE** because temperature, soil moisture, and light readings are missing."
        )

    score_txt = f" ({overall_score}/100)" if overall_score is not None else ""
    t_txt = f"{heat.get('temperature_c')}°C" if heat.get("temperature_c") is not None else "--"
    w_txt = f"{water.get('soil_moisture_pct')}%" if water.get("soil_moisture_pct") is not None else "--"
    l_txt = f"{light.get('light_intensity_lux')} lux" if light.get("light_intensity_lux") is not None else "--"

    if lang == "tanglish":
        return (
            f"{emoji} **{crop_label} Plant Stress Monitor:** Overall Stress **{overall_lvl}**{score_txt}{sim_tag}\n\n"
            f"- 🌡️ Heat Stress: **{heat_lvl}** ({t_txt})\n"
            f"- 🌱 Water Stress: **{water_lvl}** ({w_txt})\n"
            f"- ☀️ Light Stress: **{light_lvl}** ({l_txt})\n\n"
            "Endha factor naala indha stress varudhu nu explain pannatuma?"
        )
    if lang == "ta":
        return (
            f"{emoji} **{crop_label} தாவர அழுத்த நிலை:** மொத்த அழுத்தம் **{overall_lvl}**{score_txt}{sim_tag}\n\n"
            f"- 🌡️ வெப்ப அழுத்தம்: **{heat_lvl}** ({t_txt})\n"
            f"- 🌱 நீர் அழுத்தம்: **{water_lvl}** ({w_txt})\n"
            f"- ☀️ ஒளி அழுத்தம்: **{light_lvl}** ({l_txt})"
        )
    return (
        f"{emoji} **{crop_label} Plant Stress Monitor:** Overall stress is **{overall_lvl}**{score_txt}.{sim_tag}\n\n"
        f"- 🌡️ **Heat Stress:** {heat_lvl} ({t_txt})\n"
        f"- 🌱 **Water Stress:** {water_lvl} ({w_txt})\n"
        f"- ☀️ **Light Stress:** {light_lvl} ({l_txt})\n\n"
        "Would you like me to explain the factors behind this stress level?"
    )


def _render_fan_automation(telemetry_ctx: dict[str, Any], lang: str) -> str:
    latest = telemetry_ctx.get("latest")
    status = telemetry_ctx.get("data_status", "UNAVAILABLE")
    fan_ml = telemetry_ctx.get("fan_ml") or {}

    if not latest or status == "UNAVAILABLE":
        if lang == "tanglish":
            return (
                "💨 Live sensor readings ippo **UNAVAILABLE** la irukku, so fan status confirm panna mudiyala.\n\n"
                "SMARTPOLY rule: Temp **>=32°C** na Fan **ON**, **<=28°C** na **OFF**, 28–32°C naduvula old state hold pannum."
            )
        return (
            "Live telemetry is currently **UNAVAILABLE**, so I cannot confirm the current fan state.\n\n"
            "By rule, SMARTPOLY turns the exhaust fan **ON at >=32°C**, **OFF at <=28°C**, and holds its previous state in between."
        )

    fan_now = str(latest.get("fan_status", "OFF")).upper()
    temp_now = float(latest.get("temperature", 0))
    hum_now = latest.get("humidity")
    soil_now = latest.get("soil_moisture")
    lux_now = latest.get("light")
    ml_pred = fan_ml.get("prediction") or "UNAVAILABLE"
    ml_conf = fan_ml.get("confidence")
    conf_txt = f" ({round(ml_conf * 100)}% confidence)" if isinstance(ml_conf, (int, float)) else ""

    if fan_now == "ON":
        reason_en = (
            f"temperature reached **{temp_now:.1f}°C** (>= **32°C** automatic trigger)"
            if temp_now >= 32.0
            else f"temperature is **{temp_now:.1f}°C** inside the 28–32°C hysteresis band, holding ON until it cools to **<=28°C**"
        )
        reason_tg = (
            f"temperature **{temp_now:.1f}°C** (>= **32°C** trigger) ku mela ponadhala automatic-aa **ON** aachu"
            if temp_now >= 32.0
            else f"temperature **{temp_now:.1f}°C** (28–32°C band) la irukku — **<=28°C** ku kuraikira varaikkum **ON** la irukkum"
        )
        reason_ta = (
            f"வெப்பநிலை **{temp_now:.1f}°C** (32°C-க்கு மேல்) உயர்ந்ததால் விசிறி தானாக **ON** ஆனது"
            if temp_now >= 32.0
            else f"வெப்பநிலை **{temp_now:.1f}°C** (28–32°C இடைவெளி); 28°C குறையும் வரை **ON**-இல் இருக்கும்"
        )
    else:
        reason_en = f"actual exhaust fan is **OFF** because temperature is **{temp_now:.1f}°C** (below 32°C)"
        reason_tg = f"ippo unga fan **OFF** la dhaan irukku (temperature **{temp_now:.1f}°C**, 32°C ku keezha)"
        reason_ta = f"தற்போது விசிறி **OFF** நிலையில் உள்ளது (வெப்பநிலை **{temp_now:.1f}°C**)"

    evidence = f"🌡️ {temp_now:.1f}°C · 💧 {hum_now}% · 🌱 {soil_now}% · ☀️ {lux_now} lux"
    ml_line_en = f"Predictive Fan ML (`RF-FAN-1.0.0`): recommends **{ml_pred}**{conf_txt}."
    ml_line_tg = f"Predictive Fan ML: **{ml_pred}**{conf_txt} recommend pannudhu."

    if lang == "tanglish":
        return f"💨 Exhaust Fan ippo **{fan_now}** — {reason_tg}.\n\n{evidence}\n{ml_line_tg}"
    if lang == "ta":
        return f"💨 Exhaust Fan நிலை: **{fan_now}** — {reason_ta}.\n\n{evidence}\nML பரிந்துரை: **{ml_pred}**{conf_txt}"
    return f"💨 Exhaust Fan is currently **{fan_now}** — {reason_en}.\n\n{evidence}\n{ml_line_en}"


def _render_crop_recommendations(
    telemetry_ctx: dict[str, Any],
    weather_data: dict[str, Any] | None,
    lang: str,
) -> str:
    latest = telemetry_ctx.get("latest") if telemetry_ctx.get("data_status") != "UNAVAILABLE" else None
    rec = evaluate_seasonal_recommendations(latest_sensor=latest, outdoor_weather=weather_data)

    best = [m for m in rec["matches"] if m["tier"] == "RECOMMENDED"]
    cond = [m for m in rec["matches"] if m["tier"] == "CONDITIONAL"]
    top_list = best if best else cond
    top_names = ", ".join(f"{m['emoji']} **{m['name']}**" for m in top_list[:4])

    lux_txt = f"{rec['lux']} lux ({rec['light_mode']})" if rec["lux"] is not None else f"{rec['light_mode']} (sensor unavailable)"
    temp_txt = f"{rec['ref_temp_c']:.1f}°C ({rec['ref_temp_source']})" if rec["ref_temp_c"] is not None else "unavailable"

    if lang == "tanglish":
        return (
            f"🌱 **AI Farming Recommendation** (`{rec['season_label']}`):\n\n"
            f"Ippo conditions (**{temp_txt}**, light **{lux_txt}**) ku best matching crops:\n{top_names}.\n\n"
            "Note: Rose greenhouse la separate cool-climate setup (15–25°C) vechu valarkalam. Endha crop pathi detailed cultivation guide venum?"
        )
    if lang == "ta":
        return (
            f"🌱 **AI Farming பரிந்துரை** (`{rec['season_label']}`):\n\n"
            f"தற்போதைய சூழலுக்கு (**{temp_txt}**, ஒளி **{lux_txt}**) ஏற்ற பயிர்கள்:\n{top_names}."
        )
    return (
        f"🌱 Based on SMARTPOLY's **AI Farming** seasonal engine (**{rec['season_label']}**, light `{lux_txt}`, reference temp `{temp_txt}`):\n\n"
        f"**Top matching crops:** {top_names}.\n\n"
        "*(Rose is also supported separately via the Rose Digital Twin with cool-climate monitoring.)* Would you like growing steps or profit details for any of these?"
    )


def _render_economics(crop: str, lang: str) -> str:
    if crop == "rose":
        econ = CORE_CROP_CATALOG["rose"]["economics"]
        of, ph = econ["open_field"], econ["polyhouse"]
        if lang == "tanglish":
            return (
                "🌹 **Rose 1-Acre Sample Economics:**\n\n"
                f"- **Open-Field:** Gross **₹{of['gross']:,}**, Opex ₹{of['opex']:,}, **Net Income ₹{of['net']:,}/yr** (Setup ₹{of['setup']:,}).\n"
                f"- **Polyhouse:** Gross **₹{ph['gross']:,}**, Opex ₹{ph['opex']:,}, **Net Income ₹{ph['net']:,}/yr** (Setup ₹{ph['setup']:,}).\n\n"
                "*(Illustrative 1-acre reference benchmarks only — prototype pot size is 60 × 40 cm.)*"
            )
        return (
            "🌹 **Rose 1-Acre Reference Economics:**\n\n"
            f"- **Open-Field:** Gross **₹{of['gross']:,}** − Expenses ₹{of['opex']:,} = **Net ₹{of['net']:,}/yr** ({of['yield_label']}).\n"
            f"- **Polyhouse:** Gross **₹{ph['gross']:,}** − Expenses ₹{ph['opex']:,} = **Net ₹{ph['net']:,}/yr** ({ph['yield_label']}).\n\n"
            "*(Educational 1-acre benchmarks from TNAU/NHB norms; actual profit depends on local market rates.)*"
        )

    if crop == "tomato":
        econ = CORE_CROP_CATALOG["tomato"]["economics"]
        if lang == "tanglish":
            return (
                "🍅 **Tomato 1-Acre Illustrative Economics:**\n\n"
                f"- Yield: **~{econ['yield_kg']:,} kg/acre** @ ₹{econ['price_per_kg']}/kg -> Gross **₹{econ['gross_revenue']:,}**\n"
                f"- Total Cost: **₹{econ['expenses']:,}** -> Estimated Net Profit: **₹{econ['net_income']:,}**\n\n"
                "Live mandi rate change aana AI Farming Profit & Mandi calculator auto-update pannum!"
            )
        return (
            "🍅 **Tomato 1-Acre Illustrative Estimate** (`Net Profit = Yield × Price − Total Cost`):\n\n"
            f"- **Expected Gross Revenue:** ₹{econ['gross_revenue']:,} ({econ['yield_kg']:,} kg × ₹{econ['price_per_kg']}/kg)\n"
            f"- **Baseline Cost:** ₹{econ['expenses']:,} → **Estimated Net Profit:** **₹{econ['net_income']:,}**\n\n"
            "You can adjust yield, costs, and live Agmarknet price in **AI Farming → Profit & Mandi**."
        )

    # Default: Tulsi TNAU 1-acre benchmark
    econ = CORE_CROP_CATALOG["tulsi"]["economics"]
    if lang == "tanglish":
        return (
            "🌿 **Tulsi 1-Acre Reference Economics (TNAU Case):**\n\n"
            f"- Fresh yield: **{econ['yield_kg']:,} kg/yr** @ ₹{econ['price_per_kg']}/kg -> Gross Revenue: **₹{econ['gross_revenue']:,}**\n"
            f"- Reported Expenses: **₹{econ['expenses']:,}** -> **Net Income: ₹{econ['net_income']:,}**\n\n"
            "Note: Idhu TNAU 1-acre historical sample benchmark (guarantee illa); namma greenhouse prototype size **60 × 40 cm** dhaan."
        )
    if lang == "ta":
        return (
            "🌿 **துளசி 1 ஏக்கர் மாதிரி பொருளாதாரம் (TNAU குறிப்பு):**\n\n"
            f"- மகசூல்: **{econ['yield_kg']:,} kg/ஆண்டு** (₹{econ['price_per_kg']}/kg) → மொத்த வருவாய்: **₹{econ['gross_revenue']:,}**\n"
            f"- செலவு: **₹{econ['expenses']:,}** → **நிகர வருமானம்: ₹{econ['net_income']:,}**"
        )
    return (
        "🌿 **Tulsi 1-Acre Reference Economics (TNAU Documented Case):**\n\n"
        f"- **Gross Revenue:** ₹{econ['gross_revenue']:,} ({econ['yield_kg']:,} kg/yr @ ₹{econ['price_per_kg']}/kg)\n"
        f"- **Reported Expenses:** ₹{econ['expenses']:,} → **Net Income:** **₹{econ['net_income']:,}**\n\n"
        f"*{econ['field_avg_note']} Note: This is a historical 1-acre reference, not a guaranteed income or output from the 60 × 40 cm prototype.*"
    )


def _render_market_price(crop: str, market_data: dict[str, Any] | None, lang: str) -> str:
    crop_label = (
        CORE_CROP_CATALOG.get(crop, {}).get("name")
        or EXTENDED_CUSTOM_CROPS.get(crop, {}).get("name")
        or crop.title()
    )
    if market_data and market_data.get("status") == "OK" and market_data.get("average_modal_price_per_kg"):
        avg = market_data["average_modal_price_per_kg"]
        scope = market_data.get("scope") or "Mandi"
        top = (market_data.get("records") or [{}])[0]
        mkt_name = top.get("market") or "Agmarknet Mandi"
        mkt_state = top.get("state") or market_data.get("state") or "Tamil Nadu"
        arr_date = top.get("arrival_date")
        date_txt = f" ({arr_date})" if arr_date else ""
        if lang == "tanglish":
            return (
                f"📊 Agmarknet ({scope}) live data padi, **{crop_label}** average modal price ippo **₹{avg}/kg**.\n\n"
                f"📍 Market: **{mkt_name}, {mkt_state}**{date_txt}. **Economics** tab la profit estimate paakkalam!"
            )
        if lang == "ta":
            return f"📊 Agmarknet ({scope}) நேரடி விலை: **{crop_label}** **₹{avg}/kg** ({mkt_name}, {mkt_state}{date_txt})."
        return (
            f"📊 According to live Agmarknet ({scope}) records, **{crop_label}** averages **₹{avg}/kg**.\n\n"
            f"📍 Reference mandi: **{mkt_name}, {mkt_state}**{date_txt}."
        )

    reason = (market_data or {}).get("message") or "Live Agmarknet mandi price data is currently unavailable."
    if lang == "tanglish":
        return (
            f"📊 **{crop_label}** ku ippo **live market data unavailable**.\n\n"
            f"Status: _{reason}_\n\n"
            "Naan guess panni price solla maaten — **Economics** tab la Agmarknet / e-NAM links muliyama daily price check pannalam."
        )
    if lang == "ta":
        return (
            f"📊 தற்போது **{crop_label}** நேரடி சந்தை விலை **Unavailable**.\n\n"
            f"விவரம்: _{reason}_\n\n**Economics** பகுதியில் Agmarknet / e-NAM வழியாகப் பார்க்கலாம்."
        )
    return (
        f"📊 Live market price data for **{crop_label}** is currently **UNAVAILABLE** from SMARTPOLY's Agmarknet feed.\n\n"
        f"Detail: _{reason}_\n\nI never invent prices. Please check the **Economics** tab for official Agmarknet / e-NAM portals."
    )


def _render_custom_crop(crop: str | None, lang: str) -> str:
    if crop and crop in EXTENDED_CUSTOM_CROPS:
        c = EXTENDED_CUSTOM_CROPS[crop]
        t_min, t_max = c["temp_optimal"]
        if lang == "tanglish":
            return (
                f"{c['emoji']} **{c['name']}** SMARTPOLY **Custom Crop** database la irukku!\n\n"
                f"- Ideal Temp: **{t_min:.0f}–{t_max:.0f}°C** · Soil: {c['soil']}\n"
                f"- Water: {c['water_demand']} · Spacing: {c['spacing']} · Harvest: {c['duration']}\n\n"
                "AI Farming -> Crop Guide la indha peru type panna details auto-fill aagum."
            )
        return (
            f"{c['emoji']} **{c['name']}** is supported inside SMARTPOLY's **Custom Crop** dataset!\n\n"
            f"- **Temperature:** {t_min:.0f}–{t_max:.0f}°C · **Soil:** {c['soil']}\n"
            f"- **Water:** {c['water_demand']} · **Spacing:** {c['spacing']} · **Harvest:** {c['duration']}\n\n"
            "Enter its name in **AI Farming → Crop Guide (Custom Crop)** to load full guidance & profit baseline."
        )
    ext_list = ", ".join(c["name"] for c in EXTENDED_CUSTOM_CROPS.values())
    return (
        "🌱 In **AI Farming → Crop Guide → Custom Crop**, you can either pick any of **8+ built-in Indian crops** "
        f"({ext_list}) or enter your own crop specs (soil, min/max temperature, spacing, and harvest days)."
    )


def _render_live_metric(metric: str | None, telemetry_ctx: dict[str, Any], lang: str) -> str:
    latest = telemetry_ctx.get("latest")
    status = telemetry_ctx.get("data_status", "UNAVAILABLE")
    if not latest or status == "UNAVAILABLE":
        if lang == "tanglish":
            return "Live sensor readings ippo **UNAVAILABLE** la irukku. Readings vandhadhum temperature, humidity, light & soil moisture kaattuven."
        if lang == "ta":
            return "தற்போது நேரடி சென்சார் தரவு **கிடைக்கவில்லை (UNAVAILABLE)**."
        return "Live greenhouse sensor readings are currently **UNAVAILABLE**. Once telemetry arrives, I'll show exact values without guessing."

    src = "simulated feed" if "SIMULATED" in status else "ESP8266 live hardware"
    if status == "SIMULATED (PAUSED / STALE)":
        src = "stale simulated feed"

    if metric == "temperature":
        t = latest.get("temperature")
        if lang == "tanglish":
            return f"🌡️ Ippo greenhouse temperature **{t}°C** la irukku _({src})_."
        if lang == "ta":
            return f"🌡️ தற்போது வெப்பநிலை **{t}°C** ஆகும் _({src})_."
        return f"🌡️ Current greenhouse temperature is **{t}°C** _({src})_. Exhaust fan is **{latest.get('fan_status', 'OFF')}**."
    if metric == "humidity":
        return f"💧 Current air humidity is **{latest.get('humidity')}%** _({src})_."
    if metric == "soil_moisture":
        return f"🌱 Current FC-28 soil moisture is **{latest.get('soil_moisture')}%** _({src})_."
    if metric == "light":
        return f"☀️ Current BH1750 light intensity is **{latest.get('light')} lux** _({src})_."
    return f"Here are your current greenhouse readings:\n\n{_format_live_snippet(telemetry_ctx)}"


def _render_crop_temperature(crop: str, latest: dict[str, Any] | None, lang: str) -> str:
    info = CORE_CROP_CATALOG.get(crop) or EXTENDED_CUSTOM_CROPS.get(crop) or CORE_CROP_CATALOG["tulsi"]
    t_min, t_max = info["temp_optimal"]
    emoji = info.get("emoji", "🌱")
    cur_note = ""
    if latest and latest.get("temperature") is not None:
        cur_note = f" *(Greenhouse is currently **{latest.get('temperature')}°C**.)*"

    if lang == "tanglish":
        return (
            f"{emoji} **{info['name']}** ku ideal temperature **{t_min:g}°C – {t_max:g}°C**.{cur_note}\n\n"
            "Idhuku stress check, growing steps illa soil requirements venuma?"
        )
    if lang == "ta":
        return f"{emoji} **{info['name']}** வளர்ச்சிக்கு சிறந்த வெப்பநிலை **{t_min:g}°C – {t_max:g}°C**.{cur_note}"
    return (
        f"{emoji} **{info['name']}** grows best in a temperature range of **{t_min:g}°C – {t_max:g}°C**.{cur_note}\n\n"
        "Would you like soil requirements or step-by-step cultivation tips?"
    )


def _render_crop_feasibility(crop: str, latest: dict[str, Any] | None, status: str, lang: str) -> str:
    info = CORE_CROP_CATALOG.get(crop, CORE_CROP_CATALOG["tomato"])
    t_min, t_max = info["temp_optimal"]
    if latest and status != "UNAVAILABLE" and latest.get("temperature") is not None:
        t_now = float(latest["temperature"])
        lux_now = float(latest.get("light", 0))
        cond_en = (
            f"right now the greenhouse is **{t_now:.1f}°C** (warmer than ideal {t_min:g}–{t_max:g}°C, so fan cooling helps)"
            if t_now > t_max
            else f"current temperature (**{t_now:.1f}°C**) fits within the {t_min:g}–{t_max:g}°C range"
        )
        cond_tg = (
            f"ippo **{t_now:.1f}°C** warm aa irukku (ideal {t_min:g}–{t_max:g}°C), so cooling mukkiyam"
            if t_now > t_max
            else f"ippo irukura **{t_now:.1f}°C** adhoda {t_min:g}–{t_max:g}°C range ku nalla match aagudhu"
        )
        lux_txt = f" Light is **{lux_now:.0f} lux**."
    else:
        cond_en = f"aim for **{t_min:g}–{t_max:g}°C** *(live sensor readings currently unavailable)*"
        cond_tg = f"**{t_min:g}–{t_max:g}°C** maintain pannunga *(live readings ippo unavailable)*"
        lux_txt = ""

    if lang == "tanglish":
        return (
            f"Yes! {info['emoji']} Greenhouse la **{info['name']}** grow pannalaam. Soil: {info['soil']}; {cond_tg}.{lux_txt}\n\n"
            "Step-by-step growing guide venuma?"
        )
    return (
        f"Yes! {info['emoji']} You can grow **{info['name']}** in your greenhouse. Soil: {info['soil']}; {cond_en}.{lux_txt}\n\n"
        f"Would you like a step-by-step cultivation guide for {info['name']}?"
    )


def _render_crop_steps(crop: str, lang: str) -> str:
    info = CORE_CROP_CATALOG.get(crop, CORE_CROP_CATALOG["tomato"])
    steps_txt = "\n".join(f"{i + 1}. {s}" for i, s in enumerate(info["steps"]))
    if lang == "tanglish":
        return f"🌱 **{info['name']}** growing steps {info['emoji']}:\n\n{steps_txt}\n\nHarvest: {info['duration']}."
    return f"Here is the step-by-step cultivation guide for **{info['name']}** {info['emoji']}:\n\n{steps_txt}\n\nHarvest timeline: {info['duration']}."


def _render_kb_chunk(chunk_id: str, lang: str, fallback_query: str = "") -> str:
    from smartpoly_kb import KNOWLEDGE_CHUNKS

    chunk = next((c for c in KNOWLEDGE_CHUNKS if c["id"] == chunk_id), None)
    if chunk is None and fallback_query:
        hits = retrieve_kb_chunks(fallback_query, top_k=1)
        chunk = hits[0] if hits else None
    if chunk is None:
        chunk = KNOWLEDGE_CHUNKS[0]
    return chunk.get(lang) or chunk["en"]


def _render_sensor_info(sensor: str, is_why: bool, latest: dict[str, Any] | None, lang: str) -> str:
    if sensor == "bh1750":
        lux_note = f" *(Current reading: **{latest.get('light')} lux**.)*" if latest and latest.get("light") is not None else ""
        if is_why:
            return (
                "☀️ **BH1750** sensor namma plants ku sunlight podhumaa illa low light aa nu check panna use aagudhu — **AI Farming** Full Sun/Partial Shade auto-detect and **Light Stress** calculation idha vechu dhaan nadakkudhu."
                if lang == "tanglish"
                else "We need **BH1750** so SMARTPOLY knows exact canopy light in **lux**—automatically setting Full Sun vs. Partial Shade mode in **AI Farming** and driving **Light Stress** monitoring. ☀️"
            )
        return _render_kb_chunk("sensor_bh1750", lang) + lux_note
    if sensor == "fc28":
        soil_note = f" *(Current soil moisture: **{latest.get('soil_moisture')}%**.)*" if latest and latest.get("soil_moisture") is not None else ""
        if is_why:
            return (
                "🌱 **FC-28** probe soil dry aa irukka wet aa irukka nu paathu watering timing decide panna help pannum."
                if lang == "tanglish"
                else "The **FC-28** probe tracks root-zone moisture (%) so you can water before drought stress occurs without waterlogging. 🌱"
            )
        return _render_kb_chunk("sensor_fc28", lang) + soil_note
    if sensor == "sht31":
        cl_note = f" *(Currently **{latest.get('temperature')}°C**, **{latest.get('humidity')}%**.)*" if latest else ""
        return _render_kb_chunk("sensor_sht31", lang) + cl_note
    return (
        "SMARTPOLY uses three sensors:\n\n"
        "- **SHT31:** Air temperature (°C) & humidity (%) 🌡️💧\n"
        "- **FC-28:** Root-zone soil moisture (%) 🌱\n"
        "- **BH1750:** Ambient light intensity (lux) ☀️\n\nWhich sensor would you like details on?"
    )


def _render_chart_explanation(target: str, telemetry_ctx: dict[str, Any], lang: str) -> str:
    latest = telemetry_ctx.get("latest")
    status = telemetry_ctx.get("data_status", "UNAVAILABLE")
    feed_note_en = (
        "currently showing **simulated telemetry** (`sensor_simulator.py`)"
        if "SIMULATED" in status
        else ("currently showing **live ESP8266 hardware data**" if status == "HARDWARE LIVE" else "currently waiting for live/simulated database readings (**UNAVAILABLE**)")
    )
    feed_note_tg = (
        "ippo **simulated sensor feed** (`2s` once update) kaattudhu"
        if "SIMULATED" in status
        else ("ippo **live ESP8266 hardware data** kaattudhu" if status == "HARDWARE LIVE" else "ippo readings **UNAVAILABLE** la irukku")
    )

    if target == "temperature":
        cur_t = f" *(Current temperature: **{latest.get('temperature')}°C**)*" if latest else ""
        if lang == "tanglish":
            return (
                f"📈 **Temperature Trend Graph** (`SHT31`) {feed_note_tg}.{cur_t}\n\n"
                "- **Data:** Last **40 historical readings** (`GET /api/sensors/history?limit=40`, every 2s).\n"
                "- **X-axis:** Time (`HH:MM:SS`, old to latest).\n"
                "- **Y-axis:** Temperature (**20–42 °C**) with dashed **`32°C ON`** & **`28°C OFF`** fan threshold lines (`25°C` Rose optimum marker on Rose view).\n\n"
                "Operator ku greenhouse heat 32°C fan trigger kitta pogudha illa plants stress range ku pogudha nu udanadiya paakka help pannum."
            )
        return (
            f"📈 The **Temperature Trend Graph** plots **SHT31** temperature readings (`°C`) and is {feed_note_en}.{cur_t}\n\n"
            "- **Data:** Up to **40 recent historical records** from `GET /api/sensors/history?limit=40` (polled every 2 seconds).\n"
            "- **X-axis:** Chronological timestamps (`HH:MM:SS`).\n"
            "- **Y-axis:** Temperature from **20 to 42 °C**, with dashed threshold lines at **32°C (Fan ON)** and **28°C (Fan OFF)** (or **25°C** Rose reference).\n\n"
            "It helps you spot rising heat before fan activation or plant thermal stress."
        )

    if target == "soil_moisture":
        cur_s = f" *(Current soil moisture: **{latest.get('soil_moisture')}%**)*" if latest else ""
        if lang == "tanglish":
            return (
                f"🌱 **Soil Moisture Graph & Gauge** (`FC-28`) {feed_note_tg}.{cur_s}\n\n"
                "- **Data:** Last **40 historical readings** + vertical `MoistureColumnGauge` (`30%` & `70%` reference markers).\n"
                "- **X-axis:** Time (`HH:MM:SS`).\n"
                "- **Y-axis:** Soil moisture (**0–100 %**).\n\n"
                "Soil dry aagudha illa wet aa irukka nu trend paathu watering timing decide panna help pannum."
            )
        return (
            f"🌱 The **Soil Moisture Trend Graph** plots **FC-28** root-zone moisture (`%`) alongside the **MoistureColumnGauge** ({feed_note_en}).{cur_s}\n\n"
            "- **Data:** Up to **40 recent historical records** from `GET /api/sensors/history?limit=40` (polled every 2s).\n"
            "- **X-axis:** Timestamps (`HH:MM:SS`).\n"
            "- **Y-axis:** Soil moisture from **0 to 100 %** (the vertical gauge also shows `30%` and `70%` alert markers).\n\n"
            "It helps operators see drying vs. wet root trends over time."
        )

    if target == "humidity":
        cur_h = f" *(Current humidity: **{latest.get('humidity')}%**)*" if latest else ""
        return (
            f"💧 The **Humidity Trend Graph** plots **SHT31** air humidity (`%`) over up to **40 recent timestamps** (**X-axis:** `HH:MM:SS`, **Y-axis:** **35–95%**, plus an `ArcGauge` on **25–100%**), {feed_note_en}.{cur_h}"
        )

    if target == "light":
        cur_l = f" *(Current light: **{latest.get('light')} lux**)*" if latest else ""
        return (
            f"☀️ The **Light Intensity Graph** plots **BH1750** light (`lux`) over up to **40 recent timestamps** (**X-axis:** `HH:MM:SS`, **Y-axis:** **0–3500 lux**, plus a `0–3500 lux` spectrum bar), {feed_note_en}.{cur_l}"
        )

    # General Analytics & Charts overview
    if lang == "tanglish":
        return (
            f"📊 **SMARTPOLY Website Charts** (`Analytics` page) real-time **4 sensor history data** vachu varaiyudhu — {feed_note_tg}.\n\n"
            "- **Source:** Last **40 historical sensor records** (`SHT31` temp & humidity, `FC-28` soil moisture, `BH1750` lux) every **2 seconds** DB la irundhu edukkum.\n"
            "- **X-axis:** Time (`HH:MM:SS`, left la old to right la latest).\n"
            "- **Y-axis:** Sensor values (Temp `20–42°C` + 32°C/28°C fan lines, Humidity `35–95%`, Soil `0–100%`, Light `0–3500 lux`), plus top gauges & Economics comparison bar charts.\n\n"
            "Idhu operator ku greenhouse temperature rise, soil drying, & light changes ah trend aa paakka help pannum!"
        )
    if lang == "ta":
        return (
            f"📊 **SMARTPOLY வரைபடங்கள்** `SHT31`, `FC-28`, `BH1750` சென்சார்களின் கடைசி **40 வரலாற்றுப் பதிவுகளை** (2 வினாடிக்கு ஒருமுறை) கொண்டு இயங்குகின்றன.\n\n"
            "- **X-axis:** நேரம் (`HH:MM:SS`)\n"
            "- **Y-axis:** வெப்பநிலை (`20–42°C`), ஈரப்பதம் (`35–95%`), மண் ஈரப்பதம் (`0–100%`), ஒளி (`0–3500 lux`)."
        )
    return (
        f"📊 SMARTPOLY's **Analytics charts** visualize live & historical readings from all four greenhouse sensors ({feed_note_en}):\n\n"
        "- **Data Source:** Up to **40 recent historical rows** fetched every **2 seconds** from `/api/sensors/history?limit=40` (`SHT31`, `FC-28`, `BH1750`).\n"
        "- **X-axis:** Chronological timestamps (`HH:MM:SS`).\n"
        "- **Y-axis:** Sensor values — **Temperature (`20–42°C` with 32°C/28°C threshold lines)**, **Humidity (`35–95%`)**, **Soil Moisture (`0–100%`)**, and **Light (`0–3500 lux`)**, alongside live gauges and Economics revenue bars.\n\n"
        "They help operators monitor climate stability, fan trigger proximity, soil drying, and canopy light trends."
    )


def _synthesize_grounded_reply(
    message: str,
    history: list[dict[str, str]],
    telemetry_ctx: dict[str, Any],
    lang_style: str,
    stress_evaluator: Callable[[str], dict[str, Any]] | None = None,
    market_price_lookup: Callable[[str, str], dict[str, Any]] | None = None,
    weather_lookup: Callable[[], dict[str, Any]] | None = None,
) -> str:
    history_ctx = _extract_history_context(history)
    intent, entity, sub_dim = _detect_intent(message, history_ctx)
    latest = telemetry_ctx.get("latest")
    status = telemetry_ctx.get("data_status", "UNAVAILABLE")

    if intent == "GREETING":
        return _render_greeting(lang_style)
    if intent == "DEV_ARCHITECTURE":
        return _render_kb_chunk("architecture_tech", "en")
    if intent == "UNSUPPORTED_CAPABILITY":
        return (
            "ℹ️ **Honest Scope Note:** SMARTPOLY does not currently include a soil pH/NPK/EC sensor, drone spraying, hydroponics hardware, or an automatic water pump relay. "
            "**FC-28** measures **soil moisture (%) only**, and only the **exhaust fan relay** is automated (`>=32°C ON / <=28°C OFF`)."
        )
    if intent == "CHART_EXPLANATION":
        return _render_chart_explanation(entity or "all", telemetry_ctx, lang_style)
    if intent == "WEBSITE_PURPOSE":
        return _render_kb_chunk("website_purpose", lang_style)
    if intent == "DIFFERENCE_TULSI_ROSE":
        return _render_kb_chunk("difference_tulsi_rose", lang_style)
    if intent == "CONCEPT_GREENHOUSE":
        return _render_kb_chunk("concept_greenhouse", lang_style)
    if intent == "CONCEPT_DIGITAL_TWIN":
        return _render_kb_chunk("concept_digital_twin", lang_style)
    if intent == "CONCEPT_IOT_TECH":
        return _render_kb_chunk("concept_iot_precision_pm", lang_style)
    if intent == "AI_FARMING_INFO":
        return _render_kb_chunk("module_ai_farming", lang_style)
    if intent == "MARKET_PRICE":
        crop = entity or "tomato"
        market_data = market_price_lookup(crop, "Tamil Nadu") if market_price_lookup else None
        return _render_market_price(crop, market_data, lang_style)
    if intent == "CROP_ECONOMICS":
        return _render_economics(entity or "tulsi", lang_style)
    if intent in ("STRESS_CHECK", "STRESS_WHY"):
        target_crop = entity if entity in ("tulsi", "rose") else "tulsi"
        adv = stress_evaluator(target_crop) if stress_evaluator else None
        return _render_stress_result(
            crop=target_crop,
            dimension=sub_dim or "overall",
            advisory=adv,
            telemetry_ctx=telemetry_ctx,
            lang=lang_style,
            explain_why=(intent == "STRESS_WHY"),
        )
    if intent == "STRESS_MODEL_INFO":
        return _render_kb_chunk("ml_plant_stress", lang_style)
    if intent == "CROP_RECOMMENDATIONS":
        weather_data = weather_lookup() if weather_lookup else None
        return _render_crop_recommendations(telemetry_ctx, weather_data, lang_style)
    if intent == "CUSTOM_CROP":
        return _render_custom_crop(entity, lang_style)
    if intent == "CROP_STEPS":
        return _render_crop_steps(entity or "tomato", lang_style)
    if intent == "CROP_TEMPERATURE":
        return _render_crop_temperature(entity or "tulsi", latest if status != "UNAVAILABLE" else None, lang_style)
    if intent == "CROP_FEASIBILITY":
        return _render_crop_feasibility(entity or "tomato", latest, status, lang_style)
    if intent == "FAN_AUTOMATION":
        return _render_fan_automation(telemetry_ctx, lang_style)
    if intent in ("FAN_ML_EXPLAIN", "ML_EXPLANATION"):
        fan_ml = telemetry_ctx.get("fan_ml") or {}
        extra = f"\n\n*(Current Predictive Fan ML output: **{fan_ml.get('prediction')}**.)*" if fan_ml.get("prediction") else ""
        return _render_kb_chunk("ml_predictive_fan", lang_style) + extra
    if intent == "LIVE_METRIC":
        return _render_live_metric(entity, telemetry_ctx, lang_style)
    if intent in ("SENSOR_INFO", "SENSOR_WHY"):
        return _render_sensor_info(entity or "all", intent == "SENSOR_WHY", latest if status != "UNAVAILABLE" else None, lang_style)
    if intent == "HARDWARE_INFO":
        return _render_kb_chunk("hardware_esp8266", lang_style)
    if intent == "DIGITAL_TWIN":
        growth = telemetry_ctx.get("growth")
        g_line = f"\n\n*(Current simulated growth stage: **{growth.get('current_stage')}**, {growth.get('simulated_height_cm')} cm.)*" if growth else ""
        return _render_kb_chunk("module_digital_twin", lang_style) + g_line
    if intent == "ANALYTICS_MODULE":
        return _render_kb_chunk("module_analytics", lang_style)
    if intent == "OUTDOOR_WEATHER":
        w = weather_lookup() if weather_lookup else None
        if w and w.get("status") == "OK" and w.get("current"):
            cur = w["current"]
            return (
                f"🌤️ Live outdoor weather (**{cur.get('location', 'Tamil Nadu')}** via {w.get('provider')}): "
                f"**{cur.get('temperature_c')}°C**, humidity **{cur.get('humidity_pct')}%**, condition **{cur.get('condition')}**."
            )
        return "🌤️ SMARTPOLY fetches outdoor weather via **Open-Meteo** (no API key needed) inside **AI Farming**. Live outdoor weather is currently **UNAVAILABLE** from this host."
    if intent == "PROJECT_OVERVIEW":
        return _render_kb_chunk("overview_system", lang_style)

    # RAG lookup over verified knowledge chunks
    chunks = retrieve_kb_chunks(message, top_k=2)
    if chunks:
        return "\n\n".join(c.get(lang_style) or c["en"] for c in chunks)
    return _render_kb_chunk("overview_system", lang_style)


def generate_assistant_response(
    message: str,
    history: list[dict[str, str]],
    telemetry_ctx: dict[str, Any],
    preferred_language: str = "auto",
    gemini_api_key: str = "",  # Unused; strictly zero external AI API calls
    stress_evaluator: Callable[[str], dict[str, Any]] | None = None,
    market_price_lookup: Callable[[str, str], dict[str, Any]] | None = None,
    weather_lookup: Callable[[], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Main SMARTPOLY AI Assistant backend entry point.
    Zero external LLM API calls; executes real SMARTPOLY modules & RAG grounding.
    """
    del gemini_api_key
    allowed, reason_code = check_domain_policy(message, history)
    if not allowed:
        return {
            "reply": OUT_OF_DOMAIN_RESPONSE,
            "in_domain": False,
            "policy_reason": reason_code,
            "engine": "domain_guard",
            "language": detect_language_style(message, preferred_language),
            "telemetry_status": telemetry_ctx.get("data_status", "UNAVAILABLE"),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    lang_style = detect_language_style(message, preferred_language)
    reply_text = _synthesize_grounded_reply(
        message=message,
        history=history,
        telemetry_ctx=telemetry_ctx,
        lang_style=lang_style,
        stress_evaluator=stress_evaluator,
        market_price_lookup=market_price_lookup,
        weather_lookup=weather_lookup,
    )

    return {
        "reply": reply_text,
        "in_domain": True,
        "policy_reason": reason_code,
        "engine": "smartpoly_integrated_intelligence",
        "language": lang_style,
        "telemetry_status": telemetry_ctx.get("data_status", "UNAVAILABLE"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
