# 4·5단계: 표정 분석 학습 스크립트
# 사용법: CSV 내보내기 후 이 디렉터리에서
#   pip install -r requirements.txt
#   python train.py face_analysis_labeled_YYYY-MM-DD.csv
# 출력: model.joblib, model_config.json (Cloud Function 배포용)

import sys
import json
import argparse
from pathlib import Path

import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.preprocessing import StandardScaler
import joblib

FEATURE_COLS = [
    "blinkRatePerMin",
    "meanInterBlinkIntervalMs",
    "expressionAmplitude",
    "expressionVelocity",
    "motorSymmetryScore",
    "microMovementLevel",
]
LABEL_COL = "label"
CLASSES = ["normal", "suspicious", "high_risk"]


def load_csv(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, encoding="utf-8")
    # 숫자 컬럼 정리
    for c in FEATURE_COLS + [LABEL_COL]:
        if c not in df.columns:
            continue
        if c == LABEL_COL:
            df[c] = df[c].astype(str).str.strip().str.lower()
            df = df[df[c].isin(CLASSES)]
        else:
            df[c] = pd.to_numeric(df[c], errors="coerce")
    df = df.dropna(subset=FEATURE_COLS + [LABEL_COL], how="any")
    return df


def main():
    parser = argparse.ArgumentParser(description="Train face analysis classifier")
    parser.add_argument("csv", nargs="?", default=None, help="Path to labeled CSV (from 3단계 export)")
    parser.add_argument("--out-dir", default=".", help="Output directory for model and config")
    args = parser.parse_args()

    if not args.csv or not Path(args.csv).exists():
        # 기본: rule-based model_config만 생성 (학습 데이터 없을 때)
        out_path = Path(args.out_dir) / "model_config.json"
        default_config = {
            "type": "rule_based",
            "version": "1.0",
            "classes": CLASSES,
            "rules": {
                "blinkRatePerMin": {"min": 15, "max": 20},
                "expressionAmplitude": {"min": 15},
                "expressionVelocity": {"min": 20},
                "motorSymmetryScore": {"min": 85},
            },
        }
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(default_config, f, indent=2, ensure_ascii=False)
        print("No CSV provided or file not found. Wrote rule_based model_config.json to", out_path)
        return

    df = load_csv(args.csv)
    if len(df) < 10:
        print("Need at least 10 labeled rows. Found:", len(df))
        sys.exit(1)

    X = df[FEATURE_COLS].fillna(0).values
    y = df[LABEL_COL].map(lambda s: CLASSES.index(s) if s in CLASSES else 0).values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)

    model = LogisticRegression(max_iter=1000, random_state=42)
    model.fit(X_train_s, y_train)
    y_pred = model.predict(X_test_s)
    acc = accuracy_score(y_test, y_pred)
    print("Test accuracy:", round(acc, 4))
    print(classification_report(y_test, y_pred, target_names=CLASSES))

    try:
        y_prob = model.predict_proba(X_test_s)
        auc = roc_auc_score(y_test, y_prob, multi_class="ovr", average="weighted")
        print("Weighted AUC (ovr):", round(auc, 4))
    except Exception as e:
        print("AUC skip:", e)

    out_dir = Path(args.out_dir)
    joblib.dump({"model": model, "scaler": scaler, "features": FEATURE_COLS}, out_dir / "model.joblib")

    # Cloud Function용 JSON (스케일 평균/분산 + 로지스틱 계수)
    config = {
        "type": "logistic",
        "version": "1.0",
        "classes": CLASSES,
        "featureOrder": FEATURE_COLS,
        "scaler": {
            "mean": scaler.mean_.tolist(),
            "scale": scaler.scale_.tolist(),
        },
        "intercept": model.intercept_.tolist(),
        "coef": model.coef_.tolist(),
    }
    with open(out_dir / "model_config.json", "w", encoding="utf-8") as f:
        json.dump(config, f, indent=2)

    print("Saved model.joblib and model_config.json to", out_dir)


if __name__ == "__main__":
    main()
