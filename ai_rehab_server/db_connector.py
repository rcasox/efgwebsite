# db_connector.py (개선 버전)
# - Firebase Admin 초기화(키 경로 환경변수 지원)
# - Firestore 카운터 문서로 get_data_count() O(1) 처리
# - save_play_result()에서 결과 저장 + 카운터 증가를 트랜잭션으로 처리
# - logging 통일
# - 운영에서 더미 사용 방지 옵션(ALLOW_DUMMY_DB)

import os
import stat
import logging
import configparser
import pandas as pd
import numpy as np

import firebase_admin
from firebase_admin import credentials, firestore

logger = logging.getLogger("ai-rehab.db")

# --- 환경 설정 로드 (파일 위치 기준 권장) ---
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
config = configparser.ConfigParser()
config.read(os.path.join(BASE_DIR, "config.ini"))

# Firebase 초기화 상태
FIREBASE_INITIALIZED = False
db = None

# 더미 DB 허용 여부(운영에서는 false 권장)
ALLOW_DUMMY_DB = os.getenv("ALLOW_DUMMY_DB", "true").lower() == "true"

# 카운터 문서 경로
COUNTER_DOC_PATH = os.getenv("FIRESTORE_COUNTER_DOC", "metadata/game_results_counter")

# 기본값
DEFAULT_LAST_LEVEL = int(os.getenv("DEFAULT_LAST_LEVEL", "5"))


def init_firebase() -> bool:
    """
    Firebase Admin SDK 초기화.
    - FIREBASE_ADMIN_KEY_PATH 환경변수 우선
    - 없으면 프로젝트 내 기본 키 파일 경로 사용(권장 X, 개발용)
    """
    global FIREBASE_INITIALIZED, db

    if FIREBASE_INITIALIZED:
        return True

    try:
        # 이미 initialize_app 된 경우(재로드/중복 import 상황)
        if firebase_admin._apps:
            db = firestore.client()
            FIREBASE_INITIALIZED = True
            logger.info("✅ Firebase already initialized. Reusing existing app.")
            return True

        cred_path = os.getenv("FIREBASE_ADMIN_KEY_PATH")

        if not cred_path:
            default_path = os.path.join(
                BASE_DIR, "luy99-72fd4-firebase-adminsdk-fbsvc-efac1f24f0.json"
            )
            if os.path.exists(default_path):
                cred_path = default_path
                logger.warning(
                    "ℹ️ Using default Firebase key file path (dev only). "
                    "For better security, move the key file outside the repository and set FIREBASE_ADMIN_KEY_PATH."
                )
            else:
                logger.error("❌ Firebase service account key not found.")
                logger.error("Set FIREBASE_ADMIN_KEY_PATH or place the key file in the server directory.")
                FIREBASE_INITIALIZED = False
                return False

        if not os.path.exists(cred_path):
            logger.error(f"❌ Firebase key not found at: {cred_path}")
            FIREBASE_INITIALIZED = False
            return False

        # 파일 권한 경고(UNIX 계열)
        if os.name != "nt":
            file_stat = os.stat(cred_path)
            if (file_stat.st_mode & stat.S_IROTH) or (file_stat.st_mode & stat.S_IWOTH):
                logger.warning(
                    f"⚠️ Key file has world-accessible permissions. Consider: chmod 600 {cred_path}"
                )

        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred)
        db = firestore.client()
        FIREBASE_INITIALIZED = True
        logger.info("✅ Firebase initialized successfully!")
        return True

    except Exception as e:
        logger.exception(f"❌ Firebase initialization error: {e}")
        FIREBASE_INITIALIZED = False
        return False


# import 시 초기화 시도(기존 동작 유지)
init_firebase()


def _ensure_db_available():
    """
    Firebase 미초기화 시 동작 정책:
    - ALLOW_DUMMY_DB=true: 더미 모드로 진행(개발)
    - false: 예외로 막음(운영 권장)
    """
    if FIREBASE_INITIALIZED and db is not None:
        return
    if ALLOW_DUMMY_DB:
        return
    raise RuntimeError("Firebase is not initialized and ALLOW_DUMMY_DB=false. Check Firebase credentials.")


def _counter_doc_ref():
    # "metadata/game_results_counter" → collection/doc 파싱
    parts = COUNTER_DOC_PATH.split("/")
    if len(parts) != 2:
        # 기본값으로 강제
        col, doc = "metadata", "game_results_counter"
    else:
        col, doc = parts
    return db.collection(col).document(doc)


def save_play_result(result_data: dict):
    """
    게임 결과를 Firebase에 저장합니다.
    - Firestore 사용 시: game_results 컬렉션에 저장 + 카운터 문서(count) 증가(트랜잭션)
    - 더미 모드: 로그만 출력
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Saving play result for User {result_data.get('user_id', 'unknown')}")
        return

    try:
        # 트랜잭션으로 결과 저장 + 카운터 증가
        transaction = db.transaction()
        counter_ref = _counter_doc_ref()

        @firestore.transactional
        def _save_and_inc(tx: firestore.Transaction):
            # 1) 결과 저장
            result_ref = db.collection("game_results").document()  # add() 대신 document()로 제어
            tx.set(result_ref, {**result_data, "timestamp": firestore.SERVER_TIMESTAMP})

            # 2) 카운터 증가
            snap = counter_ref.get(transaction=tx)
            if snap.exists:
                current = int(snap.to_dict().get("count", 0))
                tx.update(counter_ref, {"count": current + 1})
            else:
                tx.set(counter_ref, {"count": 1})

        _save_and_inc(transaction)

        logger.info(
            f"DB: Saved result for User {result_data.get('user_id')} in Game {result_data.get('game_id')}"
        )
    except Exception as e:
        logger.exception(f"DB Error (save_play_result): {e}")


def load_all_data_for_training() -> pd.DataFrame:
    """
    Firebase에서 게임 데이터를 로드하거나, 없으면 더미 데이터를 생성합니다.

    ⚠️ 주의:
    - 데이터가 매우 커지면 전체 로드는 비효율/비용 증가.
    - 운영에서는 최근 N개만/기간 필터/별도 저장소(BigQuery 등) 권장.
    """
    _ensure_db_available()

    if FIREBASE_INITIALIZED:
        try:
            logger.info("DB: Loading data from Firebase (stream all)...")
            docs = db.collection("game_results").stream()
            data = [doc.to_dict() for doc in docs]

            if len(data) > 0:
                df = pd.DataFrame(data)
                logger.info(f"DB: Loaded {len(df)} records from Firebase")

                required_cols = [
                    "user_id",
                    "game_id",
                    "current_level",
                    "normalized_time",
                    "normalized_accuracy",
                    "actual_success",
                ]

                for col in required_cols:
                    if col not in df.columns:
                        logger.warning(f"Missing column {col}, using default")
                        if col in ["normalized_time", "normalized_accuracy"]:
                            df[col] = 0.5
                        elif col == "actual_success":
                            df[col] = 1
                        elif col == "current_level":
                            df[col] = DEFAULT_LAST_LEVEL
                        else:
                            df[col] = "unknown"

                # 추가 피처 생성
                if "normalized_jitter" not in df.columns:
                    df["normalized_jitter"] = 0.5  # 운영에서는 임의 생성보다 고정값이 안전
                if "level_speed" not in df.columns:
                    df["level_speed"] = df["current_level"] / 10.0
                if "level_size" not in df.columns:
                    df["level_size"] = df["current_level"] / 10.0

                # dtype 정리(학습 쪽에서 to_numeric 처리도 하므로 여기선 최소만)
                df["user_id"] = df["user_id"].astype("category")
                df["game_id"] = df["game_id"].astype("category")

                return df

        except Exception as e:
            logger.exception(f"Firebase load error: {e}")

    # 더미 데이터 생성(개발용)
    if not ALLOW_DUMMY_DB:
        # 운영에서 더미 금지면 빈 DF 반환(학습이 중단되도록)
        logger.error("Dummy DB is disabled (ALLOW_DUMMY_DB=false). Returning empty DataFrame.")
        return pd.DataFrame()

    logger.warning("DB: Generating 1000 synthetic data points for model training (DUMMY)...")

    N = 1000
    np.random.seed(42)
    user_ids = [f"P_{i:02d}" for i in range(20)]

    data = {
        "user_id": np.random.choice(user_ids, N),
        "game_id": np.random.randint(1, 6, N),
        "current_level": np.random.randint(1, 11, N),
        "normalized_time": np.random.beta(a=3, b=2, size=N),
        "normalized_accuracy": np.random.beta(a=2, b=1.5, size=N),
        "normalized_jitter": np.random.beta(a=4, b=1, size=N),
        "level_speed": np.random.rand(N),
        "level_size": np.random.rand(N),
    }

    df = pd.DataFrame(data)

    difficulty_score = (df["current_level"] / 10.0) * 0.5 + df["level_speed"] * 0.3 + df["level_size"] * 0.2
    ability_score = (df["normalized_time"] * 0.4 + df["normalized_accuracy"] * 0.4 + df["normalized_jitter"] * 0.2
    )
    success_prob = 1 / (1 + np.exp(difficulty_score - ability_score - 0.2))
    df["actual_success"] = (np.random.rand(N) < success_prob).astype(int)

    df["user_id"] = df["user_id"].astype("category")
    df["game_id"] = df["game_id"].astype("category")

    logger.info(f"DB: Dummy data generation complete. {len(df)} rows created.")
    return df


def get_data_count() -> int:
    """
    Firebase에 저장된 게임 결과 데이터 수를 반환합니다.
    - 카운터 문서(metadata/game_results_counter)의 count 필드를 사용 (O(1))
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        return 0

    try:
        counter_ref = _counter_doc_ref()
        snap = counter_ref.get()
        if not snap.exists:
            return 0
        return int(snap.to_dict().get("count", 0))
    except Exception as e:
        logger.exception(f"Error getting data count: {e}")
        return 0


def get_last_level(user_id: str, game_id: int) -> int:
    """
    사용자의 해당 게임 마지막 플레이 난이도를 가져옵니다.
    - where + order_by 조합은 인덱스가 필요할 수 있습니다.
    - 실패 시 기본값 반환
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        return DEFAULT_LAST_LEVEL

    try:
        docs = (
            db.collection("game_results")
            .where("user_id", "==", user_id)
            .where("game_id", "==", game_id)
            .order_by("timestamp", direction=firestore.Query.DESCENDING)
            .limit(1)
            .stream()
        )

        for doc in docs:
            data = doc.to_dict()
            lvl = data.get("current_level", DEFAULT_LAST_LEVEL)
            try:
                return int(lvl)
            except Exception:
                return DEFAULT_LAST_LEVEL

        return DEFAULT_LAST_LEVEL

    except Exception as e:
        # 인덱스/쿼리 실패 포함
        logger.warning(
            f"get_last_level query failed (maybe missing index). user_id={user_id}, game_id={game_id}, err={e}"
        )
        return DEFAULT_LAST_LEVEL


# -----------------------------
# user_heatmaps 컬렉션 관련 함수
# -----------------------------
def save_user_heatmap(user_id: str, heatmap_data: dict):
    """
    사용자 히트맵 데이터를 저장합니다.
    
    Args:
        user_id: 사용자 ID
        heatmap_data: 히트맵 데이터 딕셔너리
            - grid_h: int (그리드 높이)
            - grid_w: int (그리드 너비)
            - left: dict (왼쪽 손 히트맵, 키는 행 인덱스, 값은 {"row": [int, ...]})
            - right: dict (오른쪽 손 히트맵, 선택사항)
            - timestamp: timestamp (선택사항, 없으면 서버 타임스탬프 사용)
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Saving heatmap for User {user_id}")
        return

    try:
        doc_ref = db.collection("user_heatmaps").document(user_id)
        
        # 타임스탬프 추가
        data_to_save = heatmap_data.copy()
        if "timestamp" not in data_to_save:
            data_to_save["timestamp"] = firestore.SERVER_TIMESTAMP
        
        doc_ref.set(data_to_save, merge=True)
        logger.info(f"DB: Saved heatmap for User {user_id}")
        
    except Exception as e:
        logger.exception(f"DB Error (save_user_heatmap): {e}")


def get_user_heatmap(user_id: str) -> dict:
    """
    사용자의 히트맵 데이터를 가져옵니다.
    
    Args:
        user_id: 사용자 ID
        
    Returns:
        히트맵 데이터 딕셔너리, 없으면 None
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Getting heatmap for User {user_id}")
        return None

    try:
        doc_ref = db.collection("user_heatmaps").document(user_id)
        doc = doc_ref.get()
        
        if doc.exists:
            data = doc.to_dict()
            logger.info(f"DB: Loaded heatmap for User {user_id}")
            return data
        else:
            logger.info(f"DB: No heatmap found for User {user_id}")
            return None
            
    except Exception as e:
        logger.exception(f"DB Error (get_user_heatmap): {e}")
        return None


def update_user_heatmap_row(user_id: str, side: str, row_index: int, row_data: list):
    """
    사용자 히트맵의 특정 행을 업데이트합니다.
    
    Args:
        user_id: 사용자 ID
        side: "left" 또는 "right"
        row_index: 행 인덱스 (0부터 시작)
        row_data: 행 데이터 배열 [int, ...]
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Updating heatmap row for User {user_id}, {side}[{row_index}]")
        return

    try:
        doc_ref = db.collection("user_heatmaps").document(user_id)
        
        # 특정 행만 업데이트
        update_path = f"{side}.{row_index}.row"
        doc_ref.update({
            update_path: row_data,
            "timestamp": firestore.SERVER_TIMESTAMP
        })
        
        logger.info(f"DB: Updated heatmap row for User {user_id}, {side}[{row_index}]")
        
    except Exception as e:
        logger.exception(f"DB Error (update_user_heatmap_row): {e}")


def get_all_user_heatmaps() -> list:
    """
    모든 사용자의 히트맵 데이터를 가져옵니다.
    
    Returns:
        히트맵 데이터 리스트 [{"user_id": str, "data": dict}, ...]
    """
    _ensure_db_available()

    if not FIREBASE_INITIALIZED:
        logger.info("DB: [DUMMY] Getting all heatmaps")
        return []

    try:
        docs = db.collection("user_heatmaps").stream()
        heatmaps = []
        
        for doc in docs:
            data = doc.to_dict()
            heatmaps.append({
                "user_id": doc.id,
                "data": data
            })
        
        logger.info(f"DB: Loaded {len(heatmaps)} heatmaps")
        return heatmaps
        
    except Exception as e:
        logger.exception(f"DB Error (get_all_user_heatmaps): {e}")
        return []


# -----------------------------
# 일별 히트맵 스냅샷 함수
# -----------------------------
def save_daily_heatmap_snapshot(user_id: str, heatmap_data: dict) -> bool:
    """
    사용자의 일별 히트맵 스냅샷을 저장합니다.
    
    Args:
        user_id: 사용자 ID
        heatmap_data: 히트맵 데이터 딕셔너리 (left, right, grid_w, grid_h 포함)
    
    Returns:
        저장 성공 여부
    """
    _ensure_db_available()
    
    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Saving daily heatmap snapshot for User {user_id}")
        return True
    
    try:
        from datetime import datetime
        
        # 오늘 날짜 (YYYY-MM-DD 형식)
        today = datetime.now()
        date_str = today.strftime("%Y-%m-%d")
        
        # 일별 스냅샷 저장 경로: user_heatmaps_daily/{user_id}/daily/{date}
        doc_ref = db.collection("user_heatmaps_daily").document(user_id).collection("daily").document(date_str)
        
        # 스냅샷 데이터 준비 (히트맵 데이터 + 날짜 정보)
        snapshot_data = {
            "date": date_str,
            "left": heatmap_data.get("left", {}),
            "right": heatmap_data.get("right", {}),
            "grid_w": heatmap_data.get("grid_w", 8),
            "grid_h": heatmap_data.get("grid_h", 6),
            "timestamp": firestore.SERVER_TIMESTAMP,
            "created_at": firestore.SERVER_TIMESTAMP
        }
        
        # merge=True로 설정하여 같은 날짜에 여러 번 저장해도 덮어쓰기
        doc_ref.set(snapshot_data, merge=True)
        
        logger.info(f"DB: Saved daily heatmap snapshot for User {user_id}, Date: {date_str}")
        return True
        
    except Exception as e:
        logger.exception(f"DB Error (save_daily_heatmap_snapshot): {e}")
        return False


def get_daily_heatmap_snapshots(user_id: str, days: int = 30) -> list:
    """
    사용자의 일별 히트맵 스냅샷을 가져옵니다.
    
    Args:
        user_id: 사용자 ID
        days: 조회할 일수 (기본값: 30일)
    
    Returns:
        일별 히트맵 스냅샷 리스트 [{"date": str, "data": dict}, ...]
    """
    _ensure_db_available()
    
    if not FIREBASE_INITIALIZED:
        logger.info(f"DB: [DUMMY] Getting daily heatmap snapshots for User {user_id}")
        return []
    
    try:
        from datetime import datetime, timedelta
        
        # 조회할 날짜 범위 계산
        today = datetime.now()
        date_list = []
        for i in range(days):
            date = today - timedelta(days=i)
            date_str = date.strftime("%Y-%m-%d")
            date_list.append(date_str)
        
        # 일별 스냅샷 조회
        snapshots = []
        daily_ref = db.collection("user_heatmaps_daily").document(user_id).collection("daily")
        
        for date_str in date_list:
            doc = daily_ref.document(date_str).get()
            if doc.exists:
                data = doc.to_dict()
                snapshots.append({
                    "date": date_str,
                    "data": data
                })
        
        # 날짜순 정렬 (오래된 것부터)
        snapshots.sort(key=lambda x: x["date"])
        
        logger.info(f"DB: Loaded {len(snapshots)} daily heatmap snapshots for User {user_id}")
        return snapshots
        
    except Exception as e:
        logger.exception(f"DB Error (get_daily_heatmap_snapshots): {e}")
        return []


# -----------------------------
# 히트맵 분석 함수
# -----------------------------
def analyze_heatmap(heatmap_data: dict) -> dict:
    """
    히트맵 데이터를 분석하여 약한 영역, 균형도, 개선 추천을 반환합니다.
    
    Args:
        heatmap_data: 히트맵 데이터 딕셔너리
        
    Returns:
        분석 결과 딕셔너리:
        - weak_zones: 약한 영역 리스트
        - balance_score: 왼손/오른손 균형도 (0.0~1.0, 1.0이 완벽한 균형)
        - left_total: 왼손 총 터치 수
        - right_total: 오른손 총 터치 수
        - recommendations: 개선 추천 리스트
    """
    if not heatmap_data:
        return {
            "weak_zones": [],
            "balance_score": 0.5,
            "left_total": 0,
            "right_total": 0,
            "recommendations": ["히트맵 데이터가 없습니다. 게임을 플레이해주세요."]
        }
    
    grid_w = heatmap_data.get("grid_w", 8)
    grid_h = heatmap_data.get("grid_h", 6)
    
    # 왼손/오른손 데이터 추출
    left_data = heatmap_data.get("left", {})
    right_data = heatmap_data.get("right", {})
    
    # 각 영역별 터치 수 계산
    left_zones = {}
    right_zones = {}
    
    # 왼손 데이터 파싱
    for row_idx, row_data in left_data.items():
        if isinstance(row_data, dict) and "row" in row_data:
            row = int(row_idx)
            row_values = row_data["row"]
            # row가 리스트인 경우 (레거시 데이터)
            if isinstance(row_values, list):
                for col, value in enumerate(row_values):
                    zone_idx = row * grid_w + col
                    left_zones[zone_idx] = int(value) if isinstance(value, (int, float)) else 0
            # row가 딕셔너리(맵)인 경우 (현재 Firestore 저장 방식)
            elif isinstance(row_values, dict):
                for col_str, value in row_values.items():
                    col = int(col_str)
                    zone_idx = row * grid_w + col
                    left_zones[zone_idx] = int(value) if isinstance(value, (int, float)) else 0
    
    # 오른손 데이터 파싱
    for row_idx, row_data in right_data.items():
        if isinstance(row_data, dict) and "row" in row_data:
            row = int(row_idx)
            row_values = row_data["row"]
            # row가 리스트인 경우 (레거시 데이터)
            if isinstance(row_values, list):
                for col, value in enumerate(row_values):
                    zone_idx = row * grid_w + col
                    right_zones[zone_idx] = int(value) if isinstance(value, (int, float)) else 0
            # row가 딕셔너리(맵)인 경우 (현재 Firestore 저장 방식)
            elif isinstance(row_values, dict):
                for col_str, value in row_values.items():
                    col = int(col_str)
                    zone_idx = row * grid_w + col
                    right_zones[zone_idx] = int(value) if isinstance(value, (int, float)) else 0
    
    # 총 터치 수 계산
    left_total = sum(left_zones.values())
    right_total = sum(right_zones.values())
    total_touches = left_total + right_total
    
    # 균형도 계산 (0.0~1.0, 1.0이 완벽한 균형)
    if total_touches == 0:
        balance_score = 0.5
    else:
        left_ratio = left_total / total_touches
        right_ratio = right_total / total_touches
        # 균형도: 1.0 - |left_ratio - right_ratio| * 2
        # 예: 50:50 = 1.0, 70:30 = 0.6, 100:0 = 0.0
        balance_score = 1.0 - abs(left_ratio - right_ratio) * 2
        balance_score = max(0.0, min(1.0, balance_score))
    
    # 약한 영역 찾기 (터치 빈도가 낮은 영역)
    all_zones = {}
    for zone_idx in range(grid_w * grid_h):
        left_count = left_zones.get(zone_idx, 0)
        right_count = right_zones.get(zone_idx, 0)
        all_zones[zone_idx] = left_count + right_count
    
    # 평균 터치 수 계산
    if len(all_zones) > 0:
        avg_touches = sum(all_zones.values()) / len(all_zones)
    else:
        avg_touches = 0
    
    # 약한 영역: 평균의 50% 미만인 영역
    weak_zones = []
    for zone_idx, touch_count in all_zones.items():
        if avg_touches > 0 and touch_count < avg_touches * 0.5:
            row = zone_idx // grid_w
            col = zone_idx % grid_w
            weak_zones.append({
                "zone_index": zone_idx,
                "row": row,
                "col": col,
                "touch_count": touch_count,
                "avg_touch_count": round(avg_touches, 2),
                "weakness_ratio": round(touch_count / avg_touches if avg_touches > 0 else 0, 2)
            })
    
    # 약한 영역을 터치 수 기준으로 정렬 (가장 약한 것부터)
    weak_zones.sort(key=lambda x: x["touch_count"])
    
    # 개선 추천 생성
    recommendations = []
    
    if total_touches == 0:
        recommendations.append("게임을 플레이하여 히트맵 데이터를 수집해주세요.")
    else:
        # 균형도 기반 추천
        if balance_score < 0.7:
            if left_total < right_total:
                recommendations.append(f"왼손 사용이 부족합니다. (왼손: {left_total}, 오른손: {right_total})")
            else:
                recommendations.append(f"오른손 사용이 부족합니다. (왼손: {left_total}, 오른손: {right_total})")
        
        # 약한 영역 기반 추천
        if len(weak_zones) > 0:
            top_weak = weak_zones[:3]  # 상위 3개 약한 영역
            weak_zones_desc = ", ".join([f"({w['row']+1}행, {w['col']+1}열)" for w in top_weak])
            recommendations.append(f"약한 영역 {len(weak_zones)}개 발견. 특히 {weak_zones_desc} 영역에 집중 훈련을 권장합니다.")
        else:
            recommendations.append("모든 영역이 균형있게 사용되고 있습니다! 🎉")
        
        # 터치 빈도 기반 추천
        if total_touches < 50:
            recommendations.append("더 많은 게임 플레이를 통해 정확한 분석이 가능합니다. (현재: {total_touches}회)")
    
    return {
        "weak_zones": weak_zones,
        "weak_zone_count": len(weak_zones),
        "balance_score": round(balance_score, 3),
        "left_total": left_total,
        "right_total": right_total,
        "total_touches": total_touches,
        "recommendations": recommendations,
        "grid_size": {
            "width": grid_w,
            "height": grid_h,
            "total_zones": grid_w * grid_h
        }
    }