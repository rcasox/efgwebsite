# train_model.py (개선 버전)
# - config.ini 경로를 파일 위치 기준으로 고정
# - sklearn OneHotEncoder 파라미터 호환(sparse_output vs sparse)
# - 학습에 사용한 feature_columns를 함께 저장(예측 정합성 향상)
# - 기본적인 결측치 처리/검증 추가
# - print 대신 logging 사용 권장

import os
import configparser
import pickle
import logging
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.compose import ColumnTransformer
from db_connector import load_all_data_for_training

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai-rehab.train")

# -----------------------------
# config.ini 로드 (파일 위치 기준)
# -----------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

config = configparser.ConfigParser()
config_path = os.path.join(BASE_DIR, "config.ini")
read_ok = config.read(config_path)

if not read_ok:
    logger.error(f"FATAL ERROR: config.ini를 읽지 못했습니다: {config_path}")
    raise SystemExit(1)

if "ML_MODEL" not in config:
    logger.error("FATAL ERROR: config.ini 파일에서 [ML_MODEL] 섹션을 찾을 수 없습니다.")
    raise SystemExit(1)

ML_CONFIG = config["ML_MODEL"]


def _make_onehot_encoder():
    """
    sklearn 버전 호환:
    - new: OneHotEncoder(sparse_output=True/False)
    - old: OneHotEncoder(sparse=True/False)
    """
    try:
        return OneHotEncoder(handle_unknown="ignore", sparse_output=True)
    except TypeError:
        return OneHotEncoder(handle_unknown="ignore", sparse=True)


def train_and_save_model():
    """
    Logistic Regression 모델을 학습하고 전처리 객체와 함께 파일로 저장합니다.
    저장 포맷:
      (model, preprocessor, num_features, feature_columns)
    """
    logger.info("--- Starting Model Training ---")

    # 1) 데이터 로드
    df = load_all_data_for_training()
    if df is None or df.empty:
        logger.error("Error: No data loaded for training. Aborting.")
        return False

    # 2) 피처/타겟 정의
    TARGET = "actual_success"

    NUMERICAL_FEATURES = [
        "normalized_time",
        "normalized_accuracy",
        "normalized_jitter",
        "level_speed",
        "level_size",
    ]

    CATEGORICAL_FEATURES = ["user_id", "game_id"]

    required_cols = set([TARGET, "current_level"] + NUMERICAL_FEATURES + CATEGORICAL_FEATURES)
    missing = required_cols - set(df.columns)
    if missing:
        logger.error(f"Training data missing required columns: {sorted(list(missing))}")
        return False

    # 3) 결측치 처리(최소)
    # 운영에서는 더 정교한 처리 권장(예: 사용자별 통계 대치 등)
    df = df.copy()
    df[NUMERICAL_FEATURES] = df[NUMERICAL_FEATURES].apply(pd.to_numeric, errors="coerce")
    df[NUMERICAL_FEATURES] = df[NUMERICAL_FEATURES].fillna(0.5)

    # target도 안전하게
    df[TARGET] = pd.to_numeric(df[TARGET], errors="coerce").fillna(0).astype(int)
    df[TARGET] = df[TARGET].clip(0, 1)

    # current_level은 삭제(기존 로직 유지)
    X = df.drop(columns=[TARGET, "current_level"])
    y = df[TARGET].values

    # ✅ 학습에 사용한 컬럼 목록 저장(예측 정합성용)
    feature_columns = list(X.columns)

    # 4) 전처리 파이프라인
    preprocessor = ColumnTransformer(
        transformers=[
            ("cat", _make_onehot_encoder(), CATEGORICAL_FEATURES),
            ("num", StandardScaler(), NUMERICAL_FEATURES),
        ],
        remainder="drop",
    )

    logger.info("Fitting preprocessor and transforming data...")
    X_transformed = preprocessor.fit_transform(X)

    num_features = X_transformed.shape[1]
    logger.info(f"Data transformed. Total feature count: {num_features}")

    # 5) 모델 학습
    model = LogisticRegression(
        max_iter=1000,
        C=1.0,
        solver="lbfgs",
    )

    logger.info("Model fitting...")
    model.fit(X_transformed, y)
    logger.info("Model training completed.")

    train_accuracy = model.score(X_transformed, y)
    logger.info(f"Training accuracy: {train_accuracy:.3f}")

    # 6) 저장 (경로 보정)
    model_path = ML_CONFIG.get("MODEL_PATH", "trained_model.pkl")
    if not os.path.isabs(model_path):
        model_path = os.path.join(BASE_DIR, model_path)

    with open(model_path, "wb") as f:
        pickle.dump((model, preprocessor, num_features, feature_columns), f)

    logger.info(f"Model and preprocessor saved successfully to {model_path}")
    return True


if __name__ == "__main__":
    ok = train_and_save_model()
    raise SystemExit(0 if ok else 1)
