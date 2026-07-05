# app.py
from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, validator
from typing import Optional, Deque, Dict
from collections import defaultdict, deque
import configparser
import threading
import time
import os
import json
import logging

from model import update_user_theta, recommend_difficulty, preprocess_data, reload_model
from db_connector import get_data_count, get_user_heatmap, analyze_heatmap, get_daily_heatmap_snapshots, save_daily_heatmap_snapshot


# -----------------------------
# Logging (운영 기본 세팅)
# -----------------------------
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
logging.basicConfig(
    level=LOG_LEVEL,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai-rehab")


app = FastAPI()


# -----------------------------
# Rate Limiting (DDoS 방지)
# - 메모리 기반(단일 프로세스용)
# - 운영에서는 Redis/WAF 권장
# -----------------------------
RATE_LIMIT_WINDOW = int(os.getenv("RATE_LIMIT_WINDOW", "60"))          # 초
RATE_LIMIT_MAX_REQUESTS = int(os.getenv("RATE_LIMIT_MAX_REQUESTS", "100"))  # window 내 최대 요청 수
RATE_LIMIT_MAX_KEYS = int(os.getenv("RATE_LIMIT_MAX_KEYS", "50000"))   # 너무 많은 IP가 쌓이지 않도록 상한

# IP -> deque[timestamps]
RATE_LIMIT_STORAGE: Dict[str, Deque[float]] = defaultdict(lambda: deque(maxlen=RATE_LIMIT_MAX_REQUESTS * 2))
RATE_LIMIT_LOCK = threading.Lock()


def _get_client_ip(request: Request) -> str:
    """
    클라이언트 IP 추출.
    - TRUST_X_FORWARDED_FOR=true 인 경우에만 X-Forwarded-For 사용
    - 신뢰 가능한 프록시/로드밸런서 뒤에서만 true로 설정하세요.
    """
    trust_xff = os.getenv("TRUST_X_FORWARDED_FOR", "false").lower() == "true"

    if trust_xff:
        xff = request.headers.get("x-forwarded-for")
        # "client, proxy1, proxy2" 형태일 수 있음 → 가장 앞이 원 IP인 경우가 많음
        if xff:
            ip = xff.split(",")[0].strip()
            if ip:
                return ip

    return request.client.host if request.client else "unknown"


def check_rate_limit(client_ip: str) -> bool:
    """슬라이딩 윈도우 Rate Limiting 체크"""
    now = time.time()

    with RATE_LIMIT_LOCK:
        # 키 폭증 방지: 일정 이상이면 가장 오래된 키들을 정리하는 전략이 필요하지만
        # 여기서는 간단히 상한 초과 시 신규 IP를 차단(보수적)합니다.
        if client_ip not in RATE_LIMIT_STORAGE and len(RATE_LIMIT_STORAGE) >= RATE_LIMIT_MAX_KEYS:
            return False

        dq = RATE_LIMIT_STORAGE[client_ip]

        # 오래된 요청 제거
        while dq and (now - dq[0]) >= RATE_LIMIT_WINDOW:
            dq.popleft()

        # 요청 수 확인
        if len(dq) >= RATE_LIMIT_MAX_REQUESTS:
            return False

        dq.append(now)
        return True


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    # 정적 파일은 제외
    if request.url.path.startswith("/static") or request.url.path == "/favicon.ico":
        return await call_next(request)

    client_ip = _get_client_ip(request)

    if not check_rate_limit(client_ip):
        return JSONResponse(
            status_code=429,
            content={
                "error": "Too Many Requests",
                "message": "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
                "retry_after": RATE_LIMIT_WINDOW,
            },
        )

    return await call_next(request)


# -----------------------------
# CORS 설정
# -----------------------------
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:8080,http://127.0.0.1:5500,http://localhost:5500,https://luy99-72fd4.firebaseapp.com",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Token"],
)


# -----------------------------
# config.ini 로드 + 필수 키 검증
# -----------------------------
config = configparser.ConfigParser()
read_ok = config.read("config.ini")
if not read_ok:
    logger.warning("config.ini를 읽지 못했습니다. (파일 경로/권한 확인 필요)")

def _get_target_success_rate() -> float:
    try:
        return float(config["ML_MODEL"]["TARGET_SUCCESS_RATE"])
    except Exception:
        # 안전한 기본값(원하시는 값으로 바꾸세요)
        return float(os.getenv("TARGET_SUCCESS_RATE", "0.7"))


# -----------------------------
# 자동 재학습 상태(영속화)
# -----------------------------
AUTO_RETRAIN_THRESHOLD = int(os.getenv("AUTO_RETRAIN_THRESHOLD", "100"))  # 100개 이상이면 재학습
RETRAIN_DELTA = int(os.getenv("AUTO_RETRAIN_DELTA", "50"))                # 마지막 학습 이후 50개 이상 추가 시 재학습
STATE_FILE = os.getenv("SERVER_STATE_FILE", "server_state.json")

TRAINING_LOCK = threading.Lock()
is_training = False
last_trained_count = 0


def load_state():
    global last_trained_count
    try:
        if os.path.exists(STATE_FILE):
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            last_trained_count = int(data.get("last_trained_count", 0))
            logger.info(f"서버 상태 로드 완료: last_trained_count={last_trained_count}")
    except Exception as e:
        logger.warning(f"서버 상태 로드 실패: {e}")


def save_state():
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump({"last_trained_count": last_trained_count}, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.warning(f"서버 상태 저장 실패: {e}")


load_state()


# -----------------------------
# 요청 바디 구조 정의
# -----------------------------
class GameResult(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=100)
    user_name: Optional[str] = Field(None, max_length=50)
    game_id: int = Field(..., ge=1, le=10)  # 1~10
    actual_success: int = Field(..., ge=0, le=1)  # 0 또는 1
    normalized_time: float = Field(..., ge=0.0, le=1.0)  # 0.0 ~ 1.0
    normalized_accuracy: float = Field(..., ge=0.0, le=1.0)  # 0.0 ~ 1.0
    current_level: int = Field(..., ge=1, le=20)  # 1~20
    level_speed: float = Field(..., ge=0.0, le=10.0)
    level_size: Optional[float] = Field(0.5, ge=0.0, le=1.0)
    normalized_jitter: Optional[float] = Field(0.5, ge=0.0, le=1.0)

    @validator("user_id")
    def validate_user_id(cls, v):
        # user_id는 영문/숫자/_/-
        if not v.replace("_", "").replace("-", "").isalnum():
            raise ValueError("user_id는 영문, 숫자, _, - 만 사용 가능합니다")
        return v


# -----------------------------
# 재학습 로직
# -----------------------------
def auto_retrain():
    """백그라운드에서 자동 재학습 실행"""
    global last_trained_count, is_training

    # 학습 동시 실행 방지
    with TRAINING_LOCK:
        if is_training:
            return
        is_training = True

    try:
        logger.info("🔄 자동 재학습 시작...")
        from train_model import train_and_save_model

        train_and_save_model()
        reload_model()

        last_trained_count = get_data_count()
        save_state()
        logger.info(f"✅ 자동 재학습 완료! (데이터 {last_trained_count}개)")
    except Exception as e:
        logger.exception(f"❌ 자동 재학습 실패: {e}")
    finally:
        with TRAINING_LOCK:
            is_training = False


def check_and_retrain(background_tasks: BackgroundTasks):
    """데이터가 충분하면 재학습 예약"""
    global last_trained_count

    current_count = get_data_count()
    needs = (current_count >= AUTO_RETRAIN_THRESHOLD) and ((current_count - last_trained_count) >= RETRAIN_DELTA)
    if needs:
        logger.info(f"📊 데이터 {current_count}개 - 재학습 예약됨 (last={last_trained_count})")
        background_tasks.add_task(auto_retrain)


# -----------------------------
# 관리자 인증(간단 토큰 방식)
# -----------------------------
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")  # 운영에서 반드시 설정 권장

def require_admin(request: Request):
    """
    단순 관리자 토큰 인증.
    - 헤더: X-Admin-Token: <token>
    - ADMIN_TOKEN이 비어있으면(미설정) 보안상 차단
    """
    if not ADMIN_TOKEN:
        raise HTTPException(status_code=503, detail="관리자 토큰이 설정되지 않았습니다(ADMIN_TOKEN).")

    token = request.headers.get("X-Admin-Token", "")
    if token != ADMIN_TOKEN:
        raise HTTPException(status_code=403, detail="관리자 권한이 필요합니다.")


# -----------------------------
# Routes
# -----------------------------
@app.get("/")
async def root():
    current_count = get_data_count()
    return {
        "message": "AI Rehab Server is running!",
        "status": "ok",
        "data_count": current_count,
        "auto_retrain_threshold": AUTO_RETRAIN_THRESHOLD,
        "auto_retrain_delta": RETRAIN_DELTA,
        "is_training": is_training,
    }


@app.get("/api/v1/status")
async def get_status():
    current_count = get_data_count()
    needs = current_count >= AUTO_RETRAIN_THRESHOLD and (current_count - last_trained_count) >= RETRAIN_DELTA
    return {
        "data_count": current_count,
        "last_trained_count": last_trained_count,
        "auto_retrain_threshold": AUTO_RETRAIN_THRESHOLD,
        "auto_retrain_delta": RETRAIN_DELTA,
        "is_training": is_training,
        "needs_retrain": needs,
    }


@app.post("/api/v1/retrain")
async def manual_retrain(background_tasks: BackgroundTasks, request: Request):
    """수동 재학습 트리거 (관리자 전용)"""
    require_admin(request)

    with TRAINING_LOCK:
        if is_training:
            return {"message": "이미 학습 중입니다", "status": "busy"}

    background_tasks.add_task(auto_retrain)
    return {"message": "재학습이 시작되었습니다", "status": "started"}


@app.post("/api/v1/difficulty/recommend")
async def recommend_next_difficulty(result: GameResult, background_tasks: BackgroundTasks, request: Request):
    """
    게임 결과를 반영하고 다음 최적 난이도를 추천하는 엔드포인트.
    인증: 선택사항 (향후 Firebase Auth 토큰 검증 추가 가능)
    """
    # 추가 입력 검증 (서버 사이드)
    if not (0.0 <= result.normalized_time <= 1.0):
        raise HTTPException(status_code=400, detail="normalized_time는 0.0~1.0 범위여야 합니다")
    if not (0.0 <= result.normalized_accuracy <= 1.0):
        raise HTTPException(status_code=400, detail="normalized_accuracy는 0.0~1.0 범위여야 합니다")

    # ✅ 버그 수정: 0.0도 검증되도록 is not None
    if result.normalized_jitter is not None and not (0.0 <= result.normalized_jitter <= 1.0):
        raise HTTPException(status_code=400, detail="normalized_jitter는 0.0~1.0 범위여야 합니다")

    game_data = result.dict()

    try:
        # 히트맵 데이터 가져오기 및 피처 추가
        heatmap_data = get_user_heatmap(result.user_id)
        if heatmap_data:
            heatmap_analysis = analyze_heatmap(heatmap_data)
            # 히트맵 피처 추가
            game_data["heatmap_weak_zone_count"] = heatmap_analysis.get("weak_zone_count", 0)
            game_data["heatmap_balance_score"] = heatmap_analysis.get("balance_score", 0.5)
            game_data["heatmap_left_total"] = heatmap_analysis.get("left_total", 0)
            game_data["heatmap_right_total"] = heatmap_analysis.get("right_total", 0)
            game_data["heatmap_total_touches"] = heatmap_analysis.get("total_touches", 0)
            # 정규화된 피처
            total_touches = game_data["heatmap_total_touches"]
            if total_touches > 0:
                game_data["heatmap_left_ratio"] = game_data["heatmap_left_total"] / total_touches
                game_data["heatmap_right_ratio"] = game_data["heatmap_right_total"] / total_touches
            else:
                game_data["heatmap_left_ratio"] = 0.5
                game_data["heatmap_right_ratio"] = 0.5
        else:
            # 히트맵 데이터가 없으면 기본값
            game_data["heatmap_weak_zone_count"] = 0
            game_data["heatmap_balance_score"] = 0.5
            game_data["heatmap_left_total"] = 0
            game_data["heatmap_right_total"] = 0
            game_data["heatmap_total_touches"] = 0
            game_data["heatmap_left_ratio"] = 0.5
            game_data["heatmap_right_ratio"] = 0.5
        
        # 1) 전처리
        X_transformed = preprocess_data(game_data)

        # 2) 저장/업데이트
        update_user_theta(game_data, X_transformed)

        # 3) 자동 재학습 체크
        check_and_retrain(background_tasks)

        # 4) 추천
        recommended_level, predicted_prob = recommend_difficulty(
            user_id=game_data["user_id"],
            game_id=game_data["game_id"],
            result_data=game_data,
        )

    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"입력 데이터 오류: {str(e)}")
    except Exception as e:
        # 상세는 로그에만
        logger.exception(f"Recommendation Logic Failed: {e}")
        raise HTTPException(status_code=500, detail="서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.")

    return {
        "user_id": result.user_id,
        "recommended_game_id": result.game_id,
        "recommended_level": recommended_level,
        "predicted_success_probability": round(float(predicted_prob), 3),
        "target_success_rate": _get_target_success_rate(),
    }


@app.get("/api/v1/heatmap/analysis/{user_id}")
async def analyze_user_heatmap(user_id: str):
    """
    사용자의 히트맵 데이터를 분석하여 약한 영역, 균형도, 개선 추천을 반환합니다.
    
    Returns:
        - weak_zones: 약한 영역 리스트 (터치 빈도가 낮은 영역)
        - balance_score: 왼손/오른손 균형도 (0.0~1.0, 1.0이 완벽한 균형)
        - left_total: 왼손 총 터치 수
        - right_total: 오른손 총 터치 수
        - recommendations: 개선 추천 리스트
    """
    try:
        # 히트맵 데이터 가져오기
        heatmap_data = get_user_heatmap(user_id)
        
        if not heatmap_data:
            return {
                "user_id": user_id,
                "status": "no_data",
                "message": "히트맵 데이터가 없습니다. 게임을 플레이해주세요.",
                "weak_zones": [],
                "balance_score": 0.5,
                "left_total": 0,
                "right_total": 0,
                "total_touches": 0,
                "recommendations": ["게임을 플레이하여 히트맵 데이터를 수집해주세요."]
            }
        
        # 히트맵 분석
        analysis_result = analyze_heatmap(heatmap_data)
        
        return {
            "user_id": user_id,
            "status": "success",
            **analysis_result
        }
        
    except Exception as e:
        logger.exception(f"Heatmap Analysis Failed for user {user_id}: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"히트맵 분석 중 오류가 발생했습니다: {str(e)}"
        )


@app.get("/api/v1/heatmap/tracking/{user_id}")
async def get_heatmap_tracking(user_id: str, days: int = 7):
    """
    사용자의 히트맵 진행 추적 데이터를 반환합니다.
    일별 히트맵 스냅샷 데이터를 사용하여 정확한 추적 정보를 제공합니다.
    
    Args:
        user_id: 사용자 ID
        days: 조회할 일수 (기본값: 7일)
    
    Returns:
        일별 히트맵 통계 데이터
    """
    try:
        # 일별 히트맵 스냅샷 가져오기
        snapshots = get_daily_heatmap_snapshots(user_id, days)
        
        if not snapshots:
            # 스냅샷이 없으면 최신 히트맵 데이터로 대체 (하위 호환성)
            heatmap_data = get_user_heatmap(user_id)
            if not heatmap_data:
                return JSONResponse(
                    status_code=200,
                    content={
                        "user_id": user_id,
                        "status": "no_data",
                        "message": "히트맵 데이터가 없습니다.",
                        "daily_stats": []
                    }
                )
            
            # 최신 데이터 분석
            analysis = analyze_heatmap(heatmap_data)
            from datetime import datetime, timedelta
            
            daily_stats = []
            for i in range(days):
                date = datetime.now() - timedelta(days=days - 1 - i)
                date_str = date.strftime("%Y-%m-%d")
                
                daily_stats.append({
                    "date": date_str,
                    "total_touches": analysis.get("total_touches", 0),
                    "left_total": analysis.get("left_total", 0),
                    "right_total": analysis.get("right_total", 0),
                    "balance_score": analysis.get("balance_score", 0.5),
                    "weak_zone_count": analysis.get("weak_zone_count", 0)
                })
            
            return {
                "user_id": user_id,
                "status": "success",
                "daily_stats": daily_stats,
                "note": "일별 스냅샷이 없어 최신 데이터를 사용합니다."
            }
        
        # 일별 스냅샷 데이터 분석
        daily_stats = []
        for snapshot in snapshots:
            date_str = snapshot["date"]
            snapshot_data = snapshot["data"]
            
            # 각 스냅샷 분석
            analysis = analyze_heatmap(snapshot_data)
            
            daily_stats.append({
                "date": date_str,
                "total_touches": analysis.get("total_touches", 0),
                "left_total": analysis.get("left_total", 0),
                "right_total": analysis.get("right_total", 0),
                "balance_score": analysis.get("balance_score", 0.5),
                "weak_zone_count": analysis.get("weak_zone_count", 0)
            })
        
        # 날짜 범위 채우기 (스냅샷이 없는 날짜는 0으로)
        from datetime import datetime, timedelta
        today = datetime.now()
        all_dates = {}
        for stat in daily_stats:
            all_dates[stat["date"]] = stat
        
        complete_daily_stats = []
        for i in range(days):
            date = today - timedelta(days=days - 1 - i)
            date_str = date.strftime("%Y-%m-%d")
            
            if date_str in all_dates:
                complete_daily_stats.append(all_dates[date_str])
            else:
                # 스냅샷이 없는 날짜는 0으로 채움
                complete_daily_stats.append({
                    "date": date_str,
                    "total_touches": 0,
                    "left_total": 0,
                    "right_total": 0,
                    "balance_score": 0.5,
                    "weak_zone_count": 0
                })
        
        return {
            "user_id": user_id,
            "status": "success",
            "daily_stats": complete_daily_stats,
            "snapshot_count": len(snapshots)
        }
        
    except Exception as e:
        logger.exception(f"Heatmap Tracking Failed for user {user_id}: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"히트맵 추적 데이터 조회 중 오류가 발생했습니다: {str(e)}"
        )


@app.get("/api/v1/heatmap/raw/{user_id}")
async def get_user_heatmap_raw(user_id: str):
    """
    사용자의 원본 히트맵 데이터를 반환합니다.
    """
    try:
        heatmap_data = get_user_heatmap(user_id)
        
        if not heatmap_data:
            return JSONResponse(
                status_code=200,
                content={
                    "user_id": user_id,
                    "status": "no_data",
                    "message": "히트맵 데이터가 없습니다. 게임을 플레이해주세요.",
                    "heatmap_data": None
                }
            )
        
        return {
            "user_id": user_id,
            "status": "success",
            "heatmap_data": heatmap_data
        }
        
    except Exception as e:
        logger.exception(f"Get Heatmap Failed for user {user_id}: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"히트맵 데이터 조회 중 오류가 발생했습니다: {str(e)}"
        )
