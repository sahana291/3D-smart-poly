"""
Inference engine for the SMARTPOLY Multi-Parameter Predictive Fan Control model.

Guarantees:
1. Requires ALL FOUR mandatory inputs (temperature, humidity, soil_moisture,
   light_intensity); never substitutes zero for missing or invalid sensors.
2. Uses scikit-learn joblib pipeline when installed, OR evaluates the exact
   trained Random Forest exported trees (`random_forest_fan_trees.json`) in pure
   Python so FastAPI runs reliably without scikit-learn in minimal environments.
3. Never confuses ML prediction with actual physical relay status or overrides
   the independent deterministic safety rule (`>= 32 C -> ON`, `<= 28 C -> OFF`).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

MODULE_DIR = Path(__file__).resolve().parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from feature_config import (  # noqa: E402
    CORE_FEATURES,
    DATASET_TYPE,
    MODEL_VERSION,
    SensorValidationError,
    engineer_feature_row,
    validate_four_sensors,
)

MODEL_JOBLIB_PATH = MODULE_DIR / "models" / "random_forest_fan_model.joblib"
MODEL_TREES_JSON_PATH = MODULE_DIR / "models" / "random_forest_fan_trees.json"

_CACHED_JSON_MODEL: dict | None = None
_CACHED_SK_MODEL: dict | None = None


def deterministic_fan_safety_fallback(
    temperature_c: float | None,
    prev_fan_status: str = "OFF",
) -> dict[str, str]:
    """
    Independent deterministic safety controller (`receiver.py` invariant):
    - temperature >= 32.0 C -> ON
    - temperature <= 28.0 C -> OFF
    - 28.0 < temperature < 32.0 -> preserve previous state
    """
    prev = "ON" if str(prev_fan_status or "OFF").strip().upper() == "ON" else "OFF"
    if temperature_c is None:
        return {"fan_status": prev, "rule_state": "MISSING_TEMPERATURE_HOLD"}
    temp = float(temperature_c)
    if temp >= 32.0:
        return {"fan_status": "ON", "rule_state": "SAFETY_HEAT_OVERRIDE_ON"}
    if temp <= 28.0:
        return {"fan_status": "OFF", "rule_state": "SAFETY_COOL_OFF"}
    return {"fan_status": prev, "rule_state": "HYSTERESIS_DEADBAND_HOLD"}


def _load_json_forest() -> dict:
    global _CACHED_JSON_MODEL
    if _CACHED_JSON_MODEL is None:
        _CACHED_JSON_MODEL = json.loads(MODEL_TREES_JSON_PATH.read_text(encoding="utf-8"))
    return _CACHED_JSON_MODEL


def _predict_with_json_forest(feature_vec: list[float]) -> tuple[str, float, dict]:
    forest = _load_json_forest()
    means = forest["scaler_mean"]
    scales = forest["scaler_scale"]
    scaled = [
        (feature_vec[i] - means[i]) / (scales[i] if abs(scales[i]) > 1e-12 else 1.0)
        for i in range(len(feature_vec))
    ]
    classes = forest["classes"]
    n_classes = len(classes)
    totals = [0.0] * n_classes

    for tr in forest["trees"]:
        node = 0
        left = tr["children_left"]
        right = tr["children_right"]
        feat = tr["feature"]
        thresh = tr["threshold"]
        while left[node] != -1 and right[node] != -1:
            f_idx = feat[node]
            if scaled[f_idx] <= thresh[node]:
                node = left[node]
            else:
                node = right[node]
        probs = tr["probs"][node]
        for c_idx in range(n_classes):
            totals[c_idx] += probs[c_idx]

    n_trees = max(1, len(forest["trees"]))
    avg_probs = [totals[c_idx] / n_trees for c_idx in range(n_classes)]
    best_idx = max(range(n_classes), key=lambda idx: avg_probs[idx])
    return classes[best_idx], round(float(avg_probs[best_idx]), 4), forest


def _predict_with_sklearn_or_json(feature_vec: list[float]) -> tuple[str, float, dict]:
    global _CACHED_SK_MODEL
    try:
        import joblib  # type: ignore

        if _CACHED_SK_MODEL is None and MODEL_JOBLIB_PATH.exists():
            _CACHED_SK_MODEL = joblib.load(MODEL_JOBLIB_PATH)
        if _CACHED_SK_MODEL is not None:
            pipe = _CACHED_SK_MODEL["pipeline"]
            probs = pipe.predict_proba([feature_vec])[0]
            classes = [str(c) for c in pipe.named_steps["rf"].classes_]
            best_idx = max(range(len(classes)), key=lambda i: probs[i])
            meta = {
                "model_version": _CACHED_SK_MODEL.get("model_version", MODEL_VERSION),
                "dataset_type": _CACHED_SK_MODEL.get("dataset_type", DATASET_TYPE),
            }
            return classes[best_idx], round(float(probs[best_idx]), 4), meta
    except Exception:
        pass

    return _predict_with_json_forest(feature_vec)


def predict_fan_state(
    payload: dict[str, Any],
    prev_fan_status: str = "OFF",
) -> dict[str, Any]:
    """
    Validates all four mandatory sensor readings and runs the Random Forest
    multi-parameter fan prediction cleanly without zero-substituting missing inputs.
    """
    try:
        clean, availability = validate_four_sensors(payload)
    except SensorValidationError as exc:
        avail_map = {}
        for feat in CORE_FEATURES:
            val = payload.get(feat) if isinstance(payload, dict) else None
            avail_map[feat] = "UNAVAILABLE" if val is None else ("INVALID" if feat in exc.missing_or_invalid else "OK")
        temp_safe = None
        if isinstance(payload, dict) and payload.get("temperature") is not None:
            try:
                val = float(payload["temperature"])
                if -20.0 <= val <= 85.0:
                    temp_safe = val
            except (TypeError, ValueError):
                temp_safe = None
        safety = deterministic_fan_safety_fallback(temp_safe, prev_fan_status=prev_fan_status)
        return {
            "status": "unavailable",
            "model": "Random Forest",
            "model_type": DATASET_TYPE,
            "model_version": MODEL_VERSION,
            "dataset_type": DATASET_TYPE,
            "prediction": "UNAVAILABLE",
            "confidence": None,
            "features_used": [],
            "sensor_availability": avail_map,
            "safety_override_status": safety["fan_status"],
            "safety_rule_state": safety["rule_state"],
            "error": str(exc),
        }

    feature_vec = engineer_feature_row(
        temperature=clean["temperature"],
        humidity=clean["humidity"],
        soil_moisture=clean["soil_moisture"],
        light_intensity=clean["light_intensity"],
    )

    prediction, confidence, meta = _predict_with_sklearn_or_json(feature_vec)
    safety = deterministic_fan_safety_fallback(clean["temperature"], prev_fan_status=prev_fan_status)

    return {
        "status": "success",
        "model": "Random Forest",
        "model_type": meta.get("dataset_type", DATASET_TYPE),
        "model_version": meta.get("model_version", MODEL_VERSION),
        "dataset_type": meta.get("dataset_type", DATASET_TYPE),
        "prediction": prediction,
        "confidence": confidence,
        "features_used": list(CORE_FEATURES),
        "sensor_availability": availability,
        "validated_inputs": clean,
        "safety_override_status": safety["fan_status"],
        "safety_rule_state": safety["rule_state"],
    }


def main():
    parser = argparse.ArgumentParser(description="Run SMARTPOLY 4-sensor Random Forest fan prediction.")
    parser.add_argument("--temp", type=float, default=None, help="SHT31 Temperature in Celsius")
    parser.add_argument("--humidity", type=float, default=None, help="SHT31 Humidity percent")
    parser.add_argument("--soil", type=float, default=None, help="FC-28 Soil Moisture percent")
    parser.add_argument("--light", type=float, default=None, help="BH1750 Light Intensity in lux")
    parser.add_argument("--prev-fan", default="OFF", choices=["ON", "OFF"], help="Previous relay state")
    args = parser.parse_args()

    out = predict_fan_state(
        {
            "temperature": args.temp,
            "humidity": args.humidity,
            "soil_moisture": args.soil,
            "light_intensity": args.light,
        },
        prev_fan_status=args.prev_fan,
    )
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
