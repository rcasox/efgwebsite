# check_user_heatmaps.py
# user_heatmaps 컬렉션 내용 확인 스크립트

import os
import json
import logging
from db_connector import init_firebase, get_user_heatmap, get_all_user_heatmaps, FIREBASE_INITIALIZED

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("check-heatmaps")


def analyze_heatmap_structure(heatmap_data: dict):
    """히트맵 데이터 구조 분석"""
    analysis = {
        "grid_h": heatmap_data.get("grid_h", "N/A"),
        "grid_w": heatmap_data.get("grid_w", "N/A"),
        "has_left": "left" in heatmap_data,
        "has_right": "right" in heatmap_data,
        "left_rows": 0,
        "right_rows": 0,
    }
    
    if "left" in heatmap_data:
        left_data = heatmap_data["left"]
        if isinstance(left_data, dict):
            analysis["left_rows"] = len(left_data)
            # 각 행의 데이터 길이 확인
            row_lengths = []
            for key, value in left_data.items():
                if isinstance(value, dict) and "row" in value:
                    row_lengths.append(len(value["row"]))
            if row_lengths:
                analysis["left_row_lengths"] = {
                    "min": min(row_lengths),
                    "max": max(row_lengths),
                    "avg": sum(row_lengths) // len(row_lengths)
                }
    
    if "right" in heatmap_data:
        right_data = heatmap_data["right"]
        if isinstance(right_data, dict):
            analysis["right_rows"] = len(right_data)
            row_lengths = []
            for key, value in right_data.items():
                if isinstance(value, dict) and "row" in value:
                    row_lengths.append(len(value["row"]))
            if row_lengths:
                analysis["right_row_lengths"] = {
                    "min": min(row_lengths),
                    "max": max(row_lengths),
                    "avg": sum(row_lengths) // len(row_lengths)
                }
    
    return analysis


def check_user_heatmaps_collection():
    """user_heatmaps 컬렉션의 모든 문서를 읽어서 출력"""
    if not FIREBASE_INITIALIZED:
        logger.error("❌ Firebase가 초기화되지 않았습니다.")
        return

    try:
        logger.info("📊 user_heatmaps 컬렉션 조회 중...")
        
        # db_connector의 함수 사용
        heatmaps = get_all_user_heatmaps()
        
        # 결과 출력
        logger.info(f"✅ 총 {len(heatmaps)}개의 문서를 찾았습니다.\n")
        
        if len(heatmaps) == 0:
            logger.info("⚠️ user_heatmaps 컬렉션에 문서가 없습니다.")
            return
        
        # 각 문서 출력
        for i, heatmap_info in enumerate(heatmaps, 1):
            user_id = heatmap_info["user_id"]
            data = heatmap_info["data"]
            
            print(f"\n{'='*70}")
            print(f"문서 #{i}: {user_id}")
            print(f"{'='*70}")
            
            # 구조 분석
            analysis = analyze_heatmap_structure(data)
            print(f"\n📐 그리드 정보:")
            print(f"  - 높이 (grid_h): {analysis['grid_h']}")
            print(f"  - 너비 (grid_w): {analysis['grid_w']}")
            
            if analysis["has_left"]:
                print(f"\n👈 왼쪽 손 히트맵:")
                print(f"  - 행 개수: {analysis['left_rows']}")
                if "left_row_lengths" in analysis:
                    rl = analysis["left_row_lengths"]
                    print(f"  - 행 데이터 길이: 최소={rl['min']}, 최대={rl['max']}, 평균={rl['avg']}")
            
            if analysis["has_right"]:
                print(f"\n👉 오른쪽 손 히트맵:")
                print(f"  - 행 개수: {analysis['right_rows']}")
                if "right_row_lengths" in analysis:
                    rl = analysis["right_row_lengths"]
                    print(f"  - 행 데이터 길이: 최소={rl['min']}, 최대={rl['max']}, 평균={rl['avg']}")
            
            # 전체 데이터 출력 (선택사항)
            print(f"\n📄 전체 데이터 (JSON):")
            print(json.dumps(data, indent=2, ensure_ascii=False, default=str))
        
        # 요약 정보
        print(f"\n{'='*70}")
        print("📋 전체 요약")
        print(f"{'='*70}")
        print(f"총 문서 수: {len(heatmaps)}")
        
        # 통계
        if heatmaps:
            grid_h_values = [h["data"].get("grid_h") for h in heatmaps if h["data"].get("grid_h")]
            grid_w_values = [h["data"].get("grid_w") for h in heatmaps if h["data"].get("grid_w")]
            
            if grid_h_values:
                print(f"\n그리드 높이 통계: 최소={min(grid_h_values)}, 최대={max(grid_h_values)}")
            if grid_w_values:
                print(f"그리드 너비 통계: 최소={min(grid_w_values)}, 최대={max(grid_w_values)}")
            
            left_count = sum(1 for h in heatmaps if "left" in h["data"])
            right_count = sum(1 for h in heatmaps if "right" in h["data"])
            print(f"\n왼쪽 손 데이터: {left_count}개 문서")
            print(f"오른쪽 손 데이터: {right_count}개 문서")
        
    except Exception as e:
        logger.exception(f"❌ 오류 발생: {e}")


if __name__ == "__main__":
    # Firebase 초기화 확인
    if not init_firebase():
        logger.error("Firebase 초기화 실패. 종료합니다.")
        exit(1)
    
    # 전체 컬렉션 확인
    check_user_heatmaps_collection()
    
    # 특정 사용자 확인 (명령줄 인자로 받을 수도 있음)
    import sys
    if len(sys.argv) > 1:
        user_id = sys.argv[1]
        logger.info(f"\n🔍 특정 사용자 조회: {user_id}")
        heatmap_data = get_user_heatmap(user_id)
        if heatmap_data:
            analysis = analyze_heatmap_structure(heatmap_data)
            print(json.dumps(analysis, indent=2, ensure_ascii=False))
            print("\n전체 데이터:")
            print(json.dumps(heatmap_data, indent=2, ensure_ascii=False, default=str))
