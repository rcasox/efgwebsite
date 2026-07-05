// 음성 분석 기반 파킨슨병 감지 시스템
// ⚠️ 연구 및 모니터링 목적으로만 사용, 의료진단 대체 불가

// DOM 요소들
const textDisplay = document.getElementById('textDisplay');
const newTextBtn = document.getElementById('newTextBtn');
const startRecordBtn = document.getElementById('startRecordBtn');
const stopRecordBtn = document.getElementById('stopRecordBtn');
const recordingIndicator = document.getElementById('recordingIndicator');
const progressFill = document.getElementById('progressFill');
const audioVisualizer = document.getElementById('audioVisualizer');
const visualizerCanvas = document.getElementById('visualizerCanvas');
const resultsSection = document.getElementById('resultsSection');

// 분석 결과 표시 요소들
const pitchValue = document.getElementById('pitchValue');
const jitterValue = document.getElementById('jitterValue');
const shimmerValue = document.getElementById('shimmerValue');
const pauseValue = document.getElementById('pauseValue');
const speedValue = document.getElementById('speedValue');
const clarityValue = document.getElementById('clarityValue');

const pitchStatus = document.getElementById('pitchStatus');
const jitterStatus = document.getElementById('jitterStatus');
const shimmerStatus = document.getElementById('shimmerStatus');
const pauseStatus = document.getElementById('pauseStatus');
const speedStatus = document.getElementById('speedStatus');
const clarityStatus = document.getElementById('clarityStatus');

const assessmentResult = document.getElementById('assessmentResult');
const recommendationsList = document.getElementById('recommendationsList');

// 음성 분석 변수들
let mediaRecorder = null;
let audioContext = null;
let analyser = null;
let microphone = null;
let dataArray = null;
let isRecording = false;
let recordingStartTime = 0;
let audioChunks = [];
let animationId = null;

// 파킨슨병 감지를 위한 랜덤 문장들
const testSentences = [
    "안녕하세요, 오늘 날씨가 참 좋습니다.",
    "가을이 되면 단풍잎이 아름답게 물듭니다.",
    "우리 가족은 매주 일요일에 함께 산책을 합니다.",
    "책을 읽는 것은 마음의 양식이 됩니다.",
    "건강한 생활을 위해 규칙적인 운동이 중요합니다.",
    "친구들과 함께하는 시간이 가장 즐겁습니다.",
    "맛있는 음식을 만들어 가족과 나누어 먹습니다.",
    "새로운 취미를 배우는 것은 삶의 활력소입니다.",
    "자연 속에서 보내는 시간이 마음을 편안하게 합니다.",
    "감사하는 마음으로 하루하루를 살아갑니다.",
    "음악을 들으며 여유로운 시간을 보냅니다.",
    "정원에 꽃을 심어 아름다운 공간을 만듭니다.",
    "독서는 지식과 상상력을 키워주는 좋은 습관입니다.",
    "운동 후 느끼는 상쾌함이 하루를 활기차게 합니다.",
    "가족과 함께하는 저녁 식사 시간이 소중합니다."
];

// 음성 분석 데이터
let voiceAnalysisData = {
    pitch: [],
    amplitude: [],
    frequency: [],
    silencePeriods: [],
    recordingDuration: 0,
    averagePitch: 0,
    jitter: 0,
    shimmer: 0,
    pauseCount: 0,
    speechRate: 0,
    clarity: 0
};

// 초기화
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    generateNewText();
});

// 이벤트 리스너 설정
function setupEventListeners() {
    newTextBtn.addEventListener('click', generateNewText);
    startRecordBtn.addEventListener('click', startRecording);
    stopRecordBtn.addEventListener('click', stopRecording);
}

// 새로운 문장 생성
function generateNewText() {
    const randomIndex = Math.floor(Math.random() * testSentences.length);
    const selectedSentence = testSentences[randomIndex];
    textDisplay.textContent = selectedSentence;
    textDisplay.style.background = '#f8f9fa';
    
    // 결과 섹션 숨기기
    resultsSection.classList.remove('show');
    resetAnalysisResults();
}

// 분석 결과 초기화
function resetAnalysisResults() {
    const valueElements = [pitchValue, jitterValue, shimmerValue, pauseValue, speedValue, clarityValue];
    const statusElements = [pitchStatus, jitterStatus, shimmerStatus, pauseStatus, speedStatus, clarityStatus];
    
    valueElements.forEach(el => el.textContent = '--');
    statusElements.forEach(el => {
        el.textContent = '분석 대기';
        el.className = 'metric-status';
    });
    
    assessmentResult.textContent = '분석을 완료한 후 결과가 표시됩니다.';
    recommendationsList.innerHTML = '<li><i class="fas fa-info-circle"></i> 분석 결과에 따른 맞춤형 권장사항이 여기에 표시됩니다.</li>';
}

// 오디오 비주얼라이저 설정
function setupAudioVisualizer() {
    const canvas = visualizerCanvas;
    const ctx = canvas.getContext('2d');
    
    // 캔버스 크기 설정
    canvas.width = canvas.offsetWidth || 600;
    canvas.height = 100;
    
    function drawWaveform() {
        if (!isRecording || !analyser) return;
        
        animationId = requestAnimationFrame(drawWaveform);
        
        const bufferLength = analyser.fftSize;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteTimeDomainData(dataArray);
        
        // 캔버스 클리어
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // 파형 그리기
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#3498db';
        ctx.beginPath();
        
        const sliceWidth = canvas.width / bufferLength;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
            const v = dataArray[i] / 128.0;
            const y = v * canvas.height / 2;
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
            
            x += sliceWidth;
        }
        
        ctx.stroke();
        
        // 중앙선 그리기
        ctx.strokeStyle = '#e9ecef';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
    }
    
    function drawFrequencyBars() {
        if (!isRecording || !analyser) return;
        
        animationId = requestAnimationFrame(drawFrequencyBars);
        
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(dataArray);
        
        // 캔버스 클리어
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // 주파수 바 그리기
        const barWidth = (canvas.width / bufferLength) * 2.5;
        let barHeight;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
            barHeight = (dataArray[i] / 255) * canvas.height;
            
            // 색상 그라데이션
            const hue = (i / bufferLength) * 360;
            ctx.fillStyle = `hsl(${200 + hue * 0.1}, 70%, 50%)`;
            
            ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
            x += barWidth + 1;
        }
    }
    
    // 파형과 주파수 바를 번갈아 표시 (기본은 파형)
    let visualizationMode = 'waveform';
    
    function startVisualization() {
        if (visualizationMode === 'waveform') {
            drawWaveform();
        } else {
            drawFrequencyBars();
        }
    }
    
    // 시각화 모드 전환 (필요시 사용)
    window.toggleVisualizationMode = function() {
        visualizationMode = visualizationMode === 'waveform' ? 'frequency' : 'waveform';
    };
    
    return startVisualization;
}

// 녹음 시작
async function startRecording() {
    try {
        // 마이크 권한 요청
        const stream = await navigator.mediaDevices.getUserMedia({ 
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                sampleRate: 44100
            } 
        });
        
        // Web Audio API 설정
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        microphone = audioContext.createMediaStreamSource(stream);
        
        analyser.fftSize = 2048;
        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        
        microphone.connect(analyser);
        
        // MediaRecorder 설정
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        
        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };
        
        mediaRecorder.onstop = () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
            processAudioData(audioBlob);
        };
        
        // 녹음 시작
        mediaRecorder.start();
        isRecording = true;
        recordingStartTime = Date.now();
        
        // UI 업데이트
        startRecordBtn.disabled = true;
        stopRecordBtn.disabled = false;
        recordingIndicator.classList.add('active');
        audioVisualizer.classList.add('active');
        textDisplay.style.background = '#e8f5e8';
        
        // 실시간 분석 시작
        startRealtimeAnalysis();
        
        // 오디오 시각화 시작
        const startVisualization = setupAudioVisualizer();
        startVisualization();
        
        console.log('녹음 시작됨');
        
    } catch (error) {
        console.error('녹음 시작 실패:', error);
        alert('마이크 접근 권한이 필요합니다. 브라우저 설정을 확인해주세요.');
    }
}

// 녹음 중지
function stopRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
    }
    
    if (microphone) {
        microphone.disconnect();
    }
    
    if (audioContext) {
        audioContext.close();
    }
    
    // 애니메이션 중지
    if (animationId) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }
    
    isRecording = false;
    voiceAnalysisData.recordingDuration = (Date.now() - recordingStartTime) / 1000;
    
    // UI 업데이트
    startRecordBtn.disabled = false;
    stopRecordBtn.disabled = true;
    recordingIndicator.classList.remove('active');
    audioVisualizer.classList.remove('active');
    textDisplay.style.background = '#f8f9fa';
    
    console.log('녹음 중지됨');
}

// 실시간 음성 분석
function startRealtimeAnalysis() {
    function analyze() {
        if (!isRecording || !analyser) return;
        
        analyser.getByteFrequencyData(dataArray);
        analyser.getByteTimeDomainData(dataArray);
        
        // 음높이 분석 (기본적인 주파수 분석)
        const pitch = calculatePitch(dataArray);
        if (pitch > 0) {
            voiceAnalysisData.pitch.push(pitch);
        }
        
        // 진폭 분석
        const amplitude = calculateAmplitude(dataArray);
        voiceAnalysisData.amplitude.push(amplitude);
        
        // 무음 구간 감지
        if (amplitude < 0.01) {
            const currentTime = Date.now();
            if (voiceAnalysisData.silencePeriods.length === 0 || 
                currentTime - voiceAnalysisData.silencePeriods[voiceAnalysisData.silencePeriods.length - 1] > 500) {
                voiceAnalysisData.silencePeriods.push(currentTime);
            }
        }
        
        // 진행률 업데이트
        const elapsed = (Date.now() - recordingStartTime) / 1000;
        const progress = Math.min((elapsed / 10) * 100, 100); // 10초 기준
        progressFill.style.width = `${progress}%`;
        
        if (isRecording) {
            requestAnimationFrame(analyze);
        }
    }
    
    analyze();
}

// 음높이 계산 (기본적인 자기상관 방법)
function calculatePitch(dataArray) {
    let maxCorrelation = 0;
    let bestOffset = 0;
    const sampleRate = audioContext.sampleRate;
    
    for (let offset = 50; offset < dataArray.length / 2; offset++) {
        let correlation = 0;
        
        for (let i = 0; i < dataArray.length - offset; i++) {
            correlation += Math.abs(dataArray[i] - 128) * Math.abs(dataArray[i + offset] - 128);
        }
        
        if (correlation > maxCorrelation) {
            maxCorrelation = correlation;
            bestOffset = offset;
        }
    }
    
    return bestOffset > 0 ? sampleRate / bestOffset : 0;
}

// 진폭 계산
function calculateAmplitude(dataArray) {
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
        const sample = (dataArray[i] - 128) / 128;
        sum += sample * sample;
    }
    return Math.sqrt(sum / dataArray.length);
}

// 오디오 데이터 처리 및 분석
async function processAudioData(audioBlob) {
    console.log('오디오 데이터 처리 시작...');
    
    try {
        // 기본 분석 수행
        await performVoiceAnalysis();
        
        // 결과 표시
        displayAnalysisResults();
        
        // 결과 섹션 표시
        resultsSection.classList.add('show');
        
    } catch (error) {
        console.error('오디오 분석 실패:', error);
        alert('음성 분석 중 오류가 발생했습니다.');
    }
}

// 음성 분석 수행
async function performVoiceAnalysis() {
    // 평균 음높이 계산
    if (voiceAnalysisData.pitch.length > 0) {
        voiceAnalysisData.averagePitch = voiceAnalysisData.pitch.reduce((a, b) => a + b) / voiceAnalysisData.pitch.length;
    }
    
    // Jitter 계산 (음높이 변동성)
    if (voiceAnalysisData.pitch.length > 1) {
        let jitterSum = 0;
        for (let i = 1; i < voiceAnalysisData.pitch.length; i++) {
            jitterSum += Math.abs(voiceAnalysisData.pitch[i] - voiceAnalysisData.pitch[i-1]);
        }
        voiceAnalysisData.jitter = (jitterSum / (voiceAnalysisData.pitch.length - 1)) / voiceAnalysisData.averagePitch * 100;
    }
    
    // Shimmer 계산 (진폭 변동성)
    if (voiceAnalysisData.amplitude.length > 1) {
        const avgAmplitude = voiceAnalysisData.amplitude.reduce((a, b) => a + b) / voiceAnalysisData.amplitude.length;
        let shimmerSum = 0;
        for (let i = 1; i < voiceAnalysisData.amplitude.length; i++) {
            shimmerSum += Math.abs(voiceAnalysisData.amplitude[i] - voiceAnalysisData.amplitude[i-1]);
        }
        voiceAnalysisData.shimmer = (shimmerSum / (voiceAnalysisData.amplitude.length - 1)) / avgAmplitude * 100;
    }
    
    // 정지 횟수 계산
    voiceAnalysisData.pauseCount = voiceAnalysisData.silencePeriods.length;
    
    // 발화 속도 추정 (문장 길이 / 녹음 시간)
    const sentenceLength = textDisplay.textContent.length;
    voiceAnalysisData.speechRate = sentenceLength / voiceAnalysisData.recordingDuration;
    
    // 발음 명료도 추정 (진폭 기반 간단한 추정)
    const avgAmplitude = voiceAnalysisData.amplitude.reduce((a, b) => a + b) / voiceAnalysisData.amplitude.length;
    voiceAnalysisData.clarity = Math.min(avgAmplitude * 100, 100);
    
    console.log('음성 분석 완료:', voiceAnalysisData);
}

// 분석 결과 표시
function displayAnalysisResults() {
    // 음높이
    pitchValue.textContent = voiceAnalysisData.averagePitch.toFixed(1);
    updateMetricStatus(pitchStatus, voiceAnalysisData.averagePitch, [80, 120], [120, 200]);
    
    // Jitter (음성 떨림)
    jitterValue.textContent = voiceAnalysisData.jitter.toFixed(2);
    updateMetricStatus(jitterStatus, voiceAnalysisData.jitter, [0, 1], [1, 3]);
    
    // Shimmer (진폭 변화)
    shimmerValue.textContent = voiceAnalysisData.shimmer.toFixed(2);
    updateMetricStatus(shimmerStatus, voiceAnalysisData.shimmer, [0, 3], [3, 6]);
    
    // 정지 횟수
    pauseValue.textContent = voiceAnalysisData.pauseCount.toString();
    updateMetricStatus(pauseStatus, voiceAnalysisData.pauseCount, [0, 2], [2, 5]);
    
    // 발화 속도
    speedValue.textContent = voiceAnalysisData.speechRate.toFixed(1);
    updateMetricStatus(speedStatus, voiceAnalysisData.speechRate, [3, 8], [2, 3]);
    
    // 발음 명료도
    clarityValue.textContent = voiceAnalysisData.clarity.toFixed(0);
    updateMetricStatus(clarityStatus, voiceAnalysisData.clarity, [70, 100], [50, 70]);
    
    // 종합 평가
    performOverallAssessment();
}

// 지표 상태 업데이트
function updateMetricStatus(statusElement, value, normalRange, warningRange) {
    statusElement.className = 'metric-status';
    
    if (value >= normalRange[0] && value <= normalRange[1]) {
        statusElement.classList.add('status-normal');
        statusElement.textContent = '정상 범위';
    } else if (value >= warningRange[0] && value <= warningRange[1]) {
        statusElement.classList.add('status-warning');
        statusElement.textContent = '주의 필요';
    } else {
        statusElement.classList.add('status-danger');
        statusElement.textContent = '이상 감지';
    }
}

// 종합 평가 수행
function performOverallAssessment() {
    let riskScore = 0;
    let riskFactors = [];
    
    // 각 지표별 위험도 점수 계산
    if (voiceAnalysisData.jitter > 2) {
        riskScore += 2;
        riskFactors.push('음성 떨림이 평균보다 높습니다');
    }
    
    if (voiceAnalysisData.shimmer > 5) {
        riskScore += 2;
        riskFactors.push('음성 진폭 변화가 큽니다');
    }
    
    if (voiceAnalysisData.pauseCount > 4) {
        riskScore += 1;
        riskFactors.push('발화 중 정지가 빈번합니다');
    }
    
    if (voiceAnalysisData.speechRate < 2.5) {
        riskScore += 1;
        riskFactors.push('발화 속도가 느립니다');
    }
    
    if (voiceAnalysisData.clarity < 60) {
        riskScore += 1;
        riskFactors.push('발음 명료도가 낮습니다');
    }
    
    // 종합 평가 결과
    let assessment = '';
    let recommendations = [];
    
    if (riskScore === 0) {
        assessment = '정상 범위 - 음성 패턴이 양호합니다';
        recommendations = [
            '현재 음성 상태가 양호합니다',
            '정기적인 음성 건강 체크를 권장합니다',
            '충분한 수분 섭취와 발성 연습을 유지하세요'
        ];
    } else if (riskScore <= 2) {
        assessment = '경미한 주의 - 일부 지표에서 변화가 감지됩니다';
        recommendations = [
            '음성 치료사와 상담을 고려해보세요',
            '발성 연습과 호흡 운동을 늘려보세요',
            '스트레스 관리와 충분한 휴식을 취하세요'
        ];
    } else {
        assessment = '전문가 상담 권장 - 여러 지표에서 변화가 관찰됩니다';
        recommendations = [
            '신경과 전문의 진료를 받아보시기 바랍니다',
            '음성 치료 프로그램 참여를 고려하세요',
            '정기적인 음성 모니터링이 필요합니다'
        ];
    }
    
    // 결과 표시
    assessmentResult.textContent = assessment;
    
    // 권장사항 표시
    recommendationsList.innerHTML = '';
    recommendations.forEach(rec => {
        const li = document.createElement('li');
        li.innerHTML = `<i class="fas fa-check-circle"></i> ${rec}`;
        recommendationsList.appendChild(li);
    });
    
    // 위험 요소 추가
    if (riskFactors.length > 0) {
        riskFactors.forEach(factor => {
            const li = document.createElement('li');
            li.innerHTML = `<i class="fas fa-exclamation-triangle"></i> ${factor}`;
            recommendationsList.appendChild(li);
        });
    }
}

// 페이지 언로드 시 정리
window.addEventListener('beforeunload', () => {
    if (isRecording) {
        stopRecording();
    }
    
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
});

console.log('음성 분석 시스템 초기화 완료');
