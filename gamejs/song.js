/**
 * PULSE — Real-time audio visualizer (Web Audio API + Canvas)
 * Smoothed spectrum, waveform glow, idle state. English UI for global reach.
 */
(function () {
    const canvas = document.getElementById("visCanvas");
    const ctx = canvas.getContext("2d");
    const playPauseBtn = document.getElementById("playPauseBtn");
    const micBtn = document.getElementById("micBtn");
    const fileBtn = document.getElementById("fileBtn");
    const fileInput = document.getElementById("fileInput");
    const sensitivitySlider = document.getElementById("sensitivity");
    const statusText = document.getElementById("statusText");
    const idleMsg = document.getElementById("idleMsg");

    if (!canvas || !ctx) return;

    let audioCtx = null;
    let analyser = null;
    let sourceNode = null;
    let dataArray = null;
    let bufferLength = 0;
    const BAR_COUNT = 96;
    const SMOOTH = 0.28;
    let smoothedBars = new Float32Array(BAR_COUNT);
    let idlePhase = 0;

    function resizeCanvas() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = w + "px";
        canvas.style.height = h + "px";
    }
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    function ensureAudioContext() {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (!analyser) {
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 2048;
            analyser.smoothingTimeConstant = 0.75;
            bufferLength = analyser.frequencyBinCount;
            dataArray = new Uint8Array(bufferLength);
        }
    }

    function clearSource() {
        if (sourceNode) {
            try { sourceNode.disconnect(); } catch (_) {}
            if (sourceNode.stop) try { sourceNode.stop(0); } catch (_) {}
        }
        sourceNode = null;
    }

    function connectSource(node) {
        clearSource();
        ensureAudioContext();
        node.connect(analyser);
        analyser.connect(audioCtx.destination);
        sourceNode = node;
    }

    function setStatus(text) {
        statusText.textContent = text || "";
    }

    function setActive(active) {
        if (idleMsg) idleMsg.classList.toggle("hidden", active);
    }

    async function playFile(file) {
        ensureAudioContext();
        setStatus("Loading…");
        setActive(true);
        const arrayBuffer = await file.arrayBuffer();
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        const bufferSource = audioCtx.createBufferSource();
        bufferSource.buffer = audioBuffer;
        connectSource(bufferSource);
        bufferSource.onended = () => {
            playPauseBtn.textContent = "Play";
            setStatus("");
            setActive(false);
        };
        bufferSource.start(0);
        playPauseBtn.textContent = "Pause";
        setStatus("Playing");
        if (audioCtx.state === "suspended") audioCtx.resume();
    }

    async function startMic() {
        ensureAudioContext();
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            const micSource = audioCtx.createMediaStreamSource(stream);
            connectSource(micSource);
            playPauseBtn.textContent = "Pause";
            setStatus("Live mic");
            setActive(true);
            if (audioCtx.state === "suspended") audioCtx.resume();
        } catch (e) {
            setStatus("Mic access denied");
        }
    }

    playPauseBtn.addEventListener("click", () => {
        if (!audioCtx) {
            startMic();
            return;
        }
        if (audioCtx.state === "suspended") {
            audioCtx.resume();
            playPauseBtn.textContent = "Pause";
        } else {
            audioCtx.suspend();
            playPauseBtn.textContent = "Play";
        }
    });
    micBtn.addEventListener("click", startMic);
    fileBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) playFile(file);
        e.target.value = "";
    });

    function drawIdle(time) {
        const w = canvas.width;
        const h = canvas.height;
        idlePhase = (idlePhase + time * 0.0003) % (Math.PI * 2);
        const r = 0.5 + 0.08 * Math.sin(idlePhase);
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * r);
        g.addColorStop(0, "rgba(80, 60, 140, 0.15)");
        g.addColorStop(0.5, "rgba(40, 30, 80, 0.06)");
        g.addColorStop(1, "rgba(10, 8, 20, 0)");
        ctx.fillStyle = "#06060a";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
    }

    function draw(time) {
        requestAnimationFrame(draw);
        const w = canvas.width;
        const h = canvas.height;

        if (!analyser) {
            drawIdle(time);
            return;
        }

        analyser.getByteFrequencyData(dataArray);
        const sens = parseFloat(sensitivitySlider?.value || "1");
        const step = Math.floor(bufferLength / BAR_COUNT);

        for (let i = 0; i < BAR_COUNT; i++) {
            const raw = dataArray[i * step] / 255;
            const target = Math.pow(raw, 1.35) * sens;
            smoothedBars[i] += (target - smoothedBars[i]) * SMOOTH;
        }

        const centerY = h / 2;
        const barW = w / BAR_COUNT;
        const maxBarH = h * 0.42;

        ctx.fillStyle = "#06060a";
        ctx.fillRect(0, 0, w, h);

        for (let i = 0; i < BAR_COUNT; i++) {
            const v = smoothedBars[i];
            const barH = v * maxBarH;
            const x = i * barW;
            const t = i / BAR_COUNT;
            const r = Math.floor(120 + t * 80);
            const g = Math.floor(80 + t * 60);
            const b = Math.floor(200 + t * 55);
            const alpha = 0.2 + v * 0.85;
            ctx.shadowColor = `rgba(${r},${g},${b},0.6)`;
            ctx.shadowBlur = 12 + v * 20;
            ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
            ctx.fillRect(x + 1, centerY - barH, barW - 2, barH);
            ctx.fillRect(x + 1, centerY, barW - 2, barH);
        }
        ctx.shadowBlur = 0;

        analyser.getByteTimeDomainData(dataArray);
        const sliceW = w / bufferLength;
        ctx.beginPath();
        for (let i = 0; i < bufferLength; i++) {
            const v = (dataArray[i] - 128) / 128;
            const y = centerY * 0.4 + v * h * 0.08 * sens;
            const x = i * sliceW;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = "rgba(180, 140, 255, 0.5)";
        ctx.lineWidth = 1.5;
        ctx.shadowColor = "rgba(180, 140, 255, 0.4)";
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.shadowBlur = 0;

        const bass = smoothedBars[0] + smoothedBars[1] + smoothedBars[2];
        const coreR = 18 + bass * 35;
        const coreG = ctx.createRadialGradient(w / 2, centerY, 0, w / 2, centerY, coreR * 2);
        coreG.addColorStop(0, "rgba(200, 160, 255, 0.35)");
        coreG.addColorStop(0.5, "rgba(140, 100, 220, 0.12)");
        coreG.addColorStop(1, "transparent");
        ctx.fillStyle = coreG;
        ctx.beginPath();
        ctx.arc(w / 2, centerY, coreR * 2, 0, Math.PI * 2);
        ctx.fill();
    }

    draw(0);
})();
