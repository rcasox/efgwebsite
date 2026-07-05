# 표정 분석 모델 학습 (4·5단계)

## 사용법

1. **레이블된 CSV 준비**  
   관리자 페이지에서 "3단계: CSV 내보내기"로 `face_analysis_labeled_YYYY-MM-DD.csv` 다운로드.

2. **의존성 설치**
   ```bash
   pip install -r requirements.txt
   ```

3. **학습 실행**
   ```bash
   python train.py face_analysis_labeled_2025-02-17.csv
   ```
   (파일명은 실제 다운로드한 이름으로 변경)

4. **배포**  
   생성된 `model_config.json`을 프로젝트 루트의 `functions/model_config.json`에 복사한 뒤:
   ```bash
   cd ../functions
   firebase deploy --only functions
   ```
   이후 표정 앱의 "AI 예측"이 학습된 모델을 사용합니다.

## 학습 데이터 없이 기본 설정만 만들기

```bash
python train.py
```
→ `model_config.json`만 생성(규칙 기반). 이 파일을 `functions/model_config.json`에 복사해 배포하면 규칙 기반 예측이 동작합니다.
