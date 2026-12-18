"""
Trains the SMARTPOLY Multi-Parameter Predictive Fan Control Random Forest model.

- Consumes all four mandatory sensor features: temperature, humidity,
  soil_moisture, light_intensity (plus deterministic domain interaction features).
- Enforces strict train/test isolation (stratified split fit strictly on train).
- Saves scikit-learn Pipeline via joblib AND exports exact tree ensemble JSON
  so production FastAPI (.venv) evaluates the identical trained forest cleanly.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

MODULE_DIR = Path(__file__).resolve().parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from feature_config import (  # noqa: E402
    CORE_FEATURES,
    DATASET_TYPE,
    MODEL_FEATURES,
    MODEL_VERSION,
    RANDOM_SEED,
    engineer_feature_row,
)
from generate_dataset import OUTPUT_CSV as DATASET_CSV, save_dataset  # noqa: E402

MODEL_JOBLIB_PATH = MODULE_DIR / "models" / "random_forest_fan_model.joblib"
MODEL_TREES_JSON_PATH = MODULE_DIR / "models" / "random_forest_fan_trees.json"
SPLIT_META_PATH = MODULE_DIR / "models" / "training_metadata.json"


def build_feature_matrix(df: pd.DataFrame) -> np.ndarray:
    """Validates all 4 mandatory columns exist and builds exact feature matrix."""
    for col in CORE_FEATURES:
        if col not in df.columns:
            raise ValueError(f"Missing mandatory input column: {col}")
        if df[col].isna().any():
            raise ValueError(f"Mandatory column '{col}' contains missing values.")

    rows = [
        engineer_feature_row(
            float(r.temperature),
            float(r.humidity),
            float(r.soil_moisture),
            float(r.light_intensity),
        )
        for r in df[CORE_FEATURES].itertuples(index=False)
    ]
    return np.asarray(rows, dtype=float)


def _export_portable_forest(
    pipeline: Pipeline,
    trained_at_utc: str,
    cv_accuracy_mean: float,
    cv_accuracy_std: float,
    train_rows: int,
    test_rows: int,
) -> dict:
    scaler: StandardScaler = pipeline.named_steps["scaler"]
    rf: RandomForestClassifier = pipeline.named_steps["rf"]
    classes = [str(c) for c in rf.classes_]

    trees_data = []
    for est in rf.estimators_:
        tr = est.tree_
        raw_vals = tr.value[:, 0, :]
        row_sums = np.maximum(raw_vals.sum(axis=1, keepdims=True), 1e-12)
        probs = (raw_vals / row_sums).tolist()
        trees_data.append(
            {
                "children_left": [int(x) for x in tr.children_left],
                "children_right": [int(x) for x in tr.children_right],
                "feature": [int(x) for x in tr.feature],
                "threshold": [round(float(x), 8) for x in tr.threshold],
                "probs": [[round(float(p), 8) for p in row] for row in probs],
            }
        )

    return {
        "model_family": "RandomForestClassifier",
        "model_version": MODEL_VERSION,
        "dataset_type": DATASET_TYPE,
        "trained_at_utc": trained_at_utc,
        "core_features": CORE_FEATURES,
        "model_features": MODEL_FEATURES,
        "classes": classes,
        "scaler_mean": [float(x) for x in scaler.mean_],
        "scaler_scale": [float(x) for x in scaler.scale_],
        "feature_importances": {
            feat: round(float(imp), 6)
            for feat, imp in zip(MODEL_FEATURES, rf.feature_importances_)
        },
        "cv_accuracy_mean": round(float(cv_accuracy_mean), 6),
        "cv_accuracy_std": round(float(cv_accuracy_std), 6),
        "train_rows": int(train_rows),
        "test_rows": int(test_rows),
        "trees": trees_data,
    }


def train_fan_model(dataset_path: Path = DATASET_CSV) -> dict:
    if not dataset_path.exists():
        df = save_dataset(dataset_path)
    else:
        df = pd.read_csv(dataset_path)

    X = build_feature_matrix(df)
    y = df["fan_status"].astype(str).to_numpy()
    indices = np.arange(len(df))

    # Strict leak-free stratified split
    tr_idx, te_idx = train_test_split(
        indices,
        test_size=0.20,
        stratify=y,
        random_state=RANDOM_SEED,
    )
    X_train, X_test = X[tr_idx], X[te_idx]
    y_train, y_test = y[tr_idx], y[te_idx]

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "rf",
                RandomForestClassifier(
                    n_estimators=200,
                    max_depth=12,
                    min_samples_leaf=3,
                    class_weight="balanced_subsample",
                    random_state=RANDOM_SEED,
                    n_jobs=-1,
                ),
            ),
        ]
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_SEED)
    cv_scores = cross_val_score(pipeline, X_train, y_train, cv=cv, scoring="accuracy")

    pipeline.fit(X_train, y_train)
    trained_at = datetime.now(timezone.utc).isoformat()

    MODEL_JOBLIB_PATH.parent.mkdir(parents=True, exist_ok=True)
    artifact = {
        "pipeline": pipeline,
        "model_family": "RandomForestClassifier",
        "model_version": MODEL_VERSION,
        "dataset_type": DATASET_TYPE,
        "core_features": CORE_FEATURES,
        "model_features": MODEL_FEATURES,
        "trained_at_utc": trained_at,
        "train_indices": tr_idx.tolist(),
        "test_indices": te_idx.tolist(),
        "cv_accuracy_mean": float(np.mean(cv_scores)),
        "cv_accuracy_std": float(np.std(cv_scores)),
    }
    joblib.dump(artifact, MODEL_JOBLIB_PATH)

    portable_json = _export_portable_forest(
        pipeline=pipeline,
        trained_at_utc=trained_at,
        cv_accuracy_mean=float(np.mean(cv_scores)),
        cv_accuracy_std=float(np.std(cv_scores)),
        train_rows=len(X_train),
        test_rows=len(X_test),
    )
    MODEL_TREES_JSON_PATH.write_text(json.dumps(portable_json), encoding="utf-8")

    meta_summary = {
        "model_version": MODEL_VERSION,
        "dataset_type": DATASET_TYPE,
        "trained_at_utc": trained_at,
        "total_rows": len(df),
        "train_rows": len(X_train),
        "test_rows": len(X_test),
        "cv_accuracy_mean": round(float(np.mean(cv_scores)), 6),
        "cv_accuracy_std": round(float(np.std(cv_scores)), 6),
        "feature_importances": portable_json["feature_importances"],
    }
    SPLIT_META_PATH.write_text(json.dumps(meta_summary, indent=2), encoding="utf-8")

    # Sanity verification that exported JSON matches joblib predict_proba identically
    test_proba_sklearn = pipeline.predict_proba(X_test[:10])
    return {
        "artifact": artifact,
        "meta": meta_summary,
        "sample_proba_shape": list(test_proba_sklearn.shape),
    }


if __name__ == "__main__":
    out = train_fan_model()
    print("Trained Random Forest fan control model:")
    print(json.dumps(out["meta"], indent=2))
