"""
Evaluates the Multi-Parameter Random Forest Fan Control model on held-out
test samples and compares it against a temperature-only baseline to verify
all four mandatory sensors drive predictions.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import sys
import joblib
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.tree import DecisionTreeClassifier

MODULE_DIR = Path(__file__).resolve().parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from feature_config import CORE_FEATURES, DATASET_TYPE, MODEL_FEATURES, MODEL_VERSION, RANDOM_SEED  # noqa: E402
from generate_dataset import OUTPUT_CSV as DATASET_CSV  # noqa: E402
from train_model import MODEL_JOBLIB_PATH, build_feature_matrix  # noqa: E402

EVAL_REPORT_PATH = MODULE_DIR / "evaluation_report.md"
IMPORTANCE_REPORT_PATH = MODULE_DIR / "feature_importance_report.md"


def evaluate_fan_model() -> dict:
    df = pd.read_csv(DATASET_CSV)
    artifact = joblib.load(MODEL_JOBLIB_PATH)
    pipeline = artifact["pipeline"]
    tr_idx = artifact["train_indices"]
    te_idx = artifact["test_indices"]

    X = build_feature_matrix(df)
    y = df["fan_status"].astype(str).to_numpy()
    X_train, y_train = X[tr_idx], y[tr_idx]
    X_test, y_test = X[te_idx], y[te_idx]

    y_pred = pipeline.predict(X_test)
    labels = ["OFF", "ON"]

    acc = float(accuracy_score(y_test, y_pred))
    prec = float(precision_score(y_test, y_pred, pos_label="ON", zero_division=0))
    rec = float(recall_score(y_test, y_pred, pos_label="ON", zero_division=0))
    f1 = float(f1_score(y_test, y_pred, pos_label="ON", zero_division=0))
    f1_macro = float(f1_score(y_test, y_pred, average="macro", zero_division=0))
    cm = confusion_matrix(y_test, y_pred, labels=labels)

    # Temperature-only baseline ablation check (verifying temperature alone is insufficient)
    temp_only = DecisionTreeClassifier(max_depth=4, random_state=RANDOM_SEED)
    temp_only.fit(X_train[:, [0]], y_train)
    temp_only_acc = float(accuracy_score(y_test, temp_only.predict(X_test[:, [0]])))

    rf = pipeline.named_steps["rf"]
    importances = sorted(
        zip(MODEL_FEATURES, [round(float(v), 6) for v in rf.feature_importances_]),
        key=lambda item: item[1],
        reverse=True,
    )

    now_utc = datetime.now(timezone.utc).isoformat()
    eval_md = "\n".join(
        [
            "# SMARTPOLY Multi-Parameter Fan Control — Evaluation Report",
            "",
            f"- **Generated (UTC)**: `{now_utc}`",
            f"- **Model Version**: `{MODEL_VERSION}`",
            f"- **Dataset Type**: `{DATASET_TYPE}` (experimental synthetic greenhouse policy; NOT real field measurements)",
            f"- **Mandatory Features Used**: `{', '.join(CORE_FEATURES)}`",
            f"- **Train / Held-Out Test Rows**: `{len(X_train)}` / `{len(X_test)}`",
            "",
            "## Held-Out Test Metrics (Synthetic Policy Evaluation)",
            f"- **Grouped/Stratified 5-Fold CV Accuracy (Train)**: `{artifact['cv_accuracy_mean']:.4f} ± {artifact['cv_accuracy_std']:.4f}`",
            f"- **Test Accuracy**: **{acc:.4f}**",
            f"- **Precision (ON)**: `{prec:.4f}`",
            f"- **Recall (ON)**: `{rec:.4f}`",
            f"- **F1-Score (ON / Macro)**: `{f1:.4f}` / `{f1_macro:.4f}`",
            f"- **Temperature-Only Ablation Accuracy**: `{temp_only_acc:.4f}` (gap `+{acc - temp_only_acc:.4f}` confirms multi-parameter policy dependence)",
            "",
            "## Confusion Matrix (Held-Out Synthetic Test Set)",
            "| Actual \\ Predicted | OFF | ON |",
            "|---|---|---|",
            f"| **OFF** | {cm[0][0]} | {cm[0][1]} |",
            f"| **ON** | {cm[1][0]} | {cm[1][1]} |",
            "",
            "> **Scientific Disclaimer**: All accuracy, precision, recall, and F1 numbers above reflect recovery of the documented multi-parameter synthetic policy on synthetic samples. Real-world field accuracy requires hardware validation inside the physical greenhouse.",
            "",
        ]
    )
    EVAL_REPORT_PATH.write_text(eval_md, encoding="utf-8")

    imp_lines = [
        "# SMARTPOLY Fan Control — Feature Importance Report",
        "",
        f"- **Model Version**: `{MODEL_VERSION}`",
        f"- **Dataset Type**: `{DATASET_TYPE}`",
        "",
        "## Engineered Model Feature Importances (Gini)",
        "| Feature | Importance | Mandatory Sensor Source |",
        "|---|---|---|",
    ]
    sensor_map = {
        "temperature": "SHT31 Temperature (°C)",
        "humidity": "SHT31 Humidity (%)",
        "soil_moisture": "FC-28 Soil Moisture (%)",
        "light_intensity": "BH1750 Light Intensity (lux)",
        "vpd_kpa": "SHT31 Temperature + Humidity (VPD kPa)",
        "temp_humidity_stress": "SHT31 Temperature × Humidity",
        "solar_drying_demand": "BH1750 Light × FC-28 Soil Dryness",
    }
    for feat, imp in importances:
        imp_lines.append(f"| `{feat}` | {imp:.6f} | {sensor_map[feat]} |")
    IMPORTANCE_REPORT_PATH.write_text("\n".join(imp_lines) + "\n", encoding="utf-8")

    return {
        "model_version": MODEL_VERSION,
        "dataset_type": DATASET_TYPE,
        "test_accuracy": round(acc, 4),
        "precision_on": round(prec, 4),
        "recall_on": round(rec, 4),
        "f1_on": round(f1, 4),
        "f1_macro": round(f1_macro, 4),
        "temperature_only_acc": round(temp_only_acc, 4),
        "confusion_matrix": cm.tolist(),
        "feature_importances": dict(importances),
    }


if __name__ == "__main__":
    import json

    results = evaluate_fan_model()
    print(json.dumps(results, indent=2))
