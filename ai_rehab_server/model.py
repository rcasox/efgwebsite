# model.py (v1.1: feature_columns 지원 + 구버전 pkl 호환)
# - 모델 미로드 방어(크래시 방지)
# - config.ini 경로를 파일 위치 기준으로 고정
# - logging 통일
# - (구버전) pickle: (model, preprocessor, num_features)
# - (신버전) pickle: (model, preprocessor, num_features, feature_columns)
# - 신버전이면 feature_columns로 컬럼 정합성 강제(reindex)

import os
import configparser
import pickle
import logging
import numpy as np
import pandas as pd
from db_connector import save_play_result, get_last_level

logger = logging.getLogger("ai-rehab.model")

# -----------------------------
# config.ini 로드 (파일 위치 기준)
# -----------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

config = configparser.ConfigParser()
config_path = os.path.join(BASE_DIR, "config.ini")
read_ok = config.read(config_path)

if not read_ok:
    logger.warning(f"config.ini를 읽지 못했습니다: {config_path} (경로/권한 확인 필요)")

if "ML_MODEL" not in config:
    logger.warning("config.ini에 [ML_MODEL] 섹션이 없습니다. 기본값/환경변수 또는 파일을 확인하세요.")
    ML_CONFIG = {}
else:
    ML_CONFIG = config["ML_MODEL"]

# --- 전역 변수 및 모델 로드 ---
ML_MODEL = None
PREPROCESSOR = None
NUM_FEATURES = 0
FEATURE_COLUMNS = None  # type: ignore[assignment]


def _get_cfg(key: str, default=None):
    """config.ini 값 안전 접근 헬퍼"""
    try:
        return ML_CONFIG.get(key, default)  # type: ignore[attr-defined]
    except Exception:
        return default


def _ensure_model_loaded():
    """모델/전처리기 미로드 상태에서 예측이 호출되는 것을 방지"""
    if ML_MODEL is None or PREPROCESSOR is None:
        raise RuntimeError(
            "ML model is not loaded. Check MODEL_PATH in config.ini and run train_model.py."
        )


def load_model() -> bool:
    """모델을 로드합니다. (구버전/신버전 pkl 모두 호환)"""
    global ML_MODEL, PREPROCESSOR, NUM_FEATURES, FEATURE_COLUMNS

    model_path = _get_cfg("MODEL_PATH", "trained_model.pkl")

    # 상대경로면 파일 위치 기준으로 보정
    if not os.path.isabs(model_path):
        model_path = os.path.join(BASE_DIR, model_path)

    try:
        with open(model_path, "rb") as f:
            payload = pickle.load(f)

        # 구버전: (model, preprocessor, num_features)
        # 신버전: (model, preprocessor, num_features, feature_columns)
        if isinstance(payload, tuple) and len(payload) == 3:
            ML_MODEL, PREPROCESSOR, NUM_FEATURES = payload
            FEATURE_COLUMNS = None
            logger.info(f"ML Model loaded (legacy format). path={model_path}, features={NUM_FEATURES}")
            return True

        if isinstance(payload, tuple) and len(payload) == 4:
            ML_MODEL, PREPROCESSOR, NUM_FEATURES, FEATURE_COLUMNS = payload
            # 안전: feature_columns 타입 확인
            if FEATURE_COLUMNS is not None and not isinstance(FEATURE_COLUMNS, list):
                logger.warning("feature_columns 타입이 list가 아닙니다. feature_columns 무시합니다.")
                FEATURE_COLUMNS = None

            logger.info(
                f"ML Model loaded (with feature_columns). path={model_path}, features={NUM_FEATURES}, "
                f"feature_columns={len(FEATURE_COLUMNS) if FEATURE_COLUMNS else 'None'}"
            )
            return True

        # 예상치 못한 포맷
        logger.error(f"Unexpected model payload format from {model_path}: type={type(payload)}")
        ML_MODEL, PREPROCESSOR, NUM_FEATURES, FEATURE_COLUMNS = None, None, 0, None
        return False

    except FileNotFoundError:
        logger.warning(f"WARNING: Model file not found: {model_path}. Run train_model.py first.")
        ML_MODEL, PREPROCESSOR, NUM_FEATURES, FEATURE_COLUMNS = None, None, 0, None
        return False

    except Exception as e:
        logger.exception(f"ERROR: Failed to load model from {model_path}: {e}")
        ML_MODEL, PREPROCESSOR, NUM_FEATURES, FEATURE_COLUMNS = None, None, 0, None
        return False


def reload_model() -> bool:
    """모델을 다시 로드합니다 (재학습 후 호출)"""
    logger.info("🔄 모델 리로드 중...")
    return load_model()


# 초기 로드
load_model()


# --- 1. 실시간 데이터 전처리 ---
def preprocess_data(data: dict) -> np.ndarray:
    """
    단일 요청 데이터를 모델 입력 형식에 맞게 전처리합니다.

    - 신버전 모델(4튜플)에서는 feature_columns로 컬럼 정합성 강제합니다.
      누락 컬럼은 NaN이 되므로, 학습 파이프라인에서 결측 처리 정책이 중요합니다.
      (현재 train_model.py 개선버전은 수치형 결측을 0.5로 채우도록 학습 전 처리)
    """
    _ensure_model_loaded()

    df = pd.DataFrame([data])

    # 학습 시 사용된 피처 순서와 동일하게 유지(가능한 경우)
    X_raw = df.drop(columns=["current_level", "actual_success"], errors="ignore")

    if FEATURE_COLUMNS:
        # ✅ 컬럼 정합성 강제: 학습에 사용한 컬럼만, 동일 순서로 재구성
        # 누락 컬럼은 NaN으로 생성됨
        X = X_raw.reindex(columns=FEATURE_COLUMNS)
    else:
        # 구버전 호환(컬럼 목록 없을 때)
        X = X_raw

    try:
        X_transformed = PREPROCESSOR.transform(X)
    except Exception as e:
        logger.exception(
            f"Preprocess failed. Columns={list(X.columns)} "
            f"FeatureColumns={'set' if FEATURE_COLUMNS else 'None'} Error={e}"
        )
        raise

    return X_transformed


# --- 2. 실시간 theta 업데이트 ---
def update_user_theta(result_data: dict, X_transformed: np.ndarray):
    """
    결과를 DB에 저장합니다.
    (현재 X_transformed는 사용하지 않지만 향후 온라인 업데이트 대비로 유지)
    """
    save_play_result(result_data)
    logger.info(f"ML: User {result_data.get('user_id')} result saved.")


# --- 3. 최적 난이도 검색 및 추천 ---
def recommend_difficulty(user_id: str, game_id: int, result_data: dict) -> tuple:
    """
    모델을 기반으로 다음 게임의 최적 난이도를 추천합니다.
    """
    _ensure_model_loaded()

    level_min = int(_get_cfg("LEVEL_MIN", 1))
    level_max = int(_get_cfg("LEVEL_MAX", 20))
    target_prob = float(_get_cfg("TARGET_SUCCESS_RATE", 0.7))
    max_change = int(_get_cfg("MAX_LEVEL_CHANGE", 3))

    ALL_LEVELS = range(level_min, level_max + 1)

    best_difficulty = None
    min_prob_diff = float("inf")
    best_prob = 0.5

    # 1) 마지막 플레이 난이도 로드 (안전장치용)
    last_level = get_last_level(user_id, game_id)

    # 2) 난이도별 성공 확률 예측
    for level in ALL_LEVELS:
        mock_data = result_data.copy()
        mock_data["current_level"] = level

        # 난이도 피처 정규화(기존 로직 유지)
        mock_data["level_speed"] = level / float(level_max)
        mock_data["level_size"] = level / float(level_max)

        try:
            X_test = preprocess_data(mock_data)
            predicted_prob = ML_MODEL.predict_proba(X_test)[0][1]

            diff = abs(predicted_prob - target_prob)
            if diff < min_prob_diff:
                min_prob_diff = diff
                best_difficulty = level
                best_prob = float(predicted_prob)

        except Exception as e:
            logger.warning(f"Error predicting for level {level}: {e}")
            continue

    # 기본값
    if best_difficulty is None:
        best_difficulty = last_level if last_level is not None else 5

    # 3) 안전장치(급변 방지)
    if last_level is not None:
        if best_difficulty > last_level + max_change:
            best_difficulty = last_level + max_change
        elif best_difficulty < last_level - max_change:
            best_difficulty = last_level - max_change

    # 4) 범위 제한
    best_difficulty = max(level_min, min(level_max, int(best_difficulty)))

    return best_difficulty, best_prob
