/**
 * NovaChat Web — Audio Studio (Batch 3, v11)
 * Zero innerHTML/XSS. Web Audio API + OfflineAudioContext WAV studio mirroring Android AudioStudioModels.kt:
 *  - Record live from microphone (MediaRecorder) OR import any audio file
 *  - Real waveform canvas with visual trim window & live playhead
 *  - All 10 AudioVoicePresets with exact EQ/FX values from AudioStudioModels.kt
 *  - 5-band EQ (100Hz, 300Hz, 1200Hz, 3500Hz, 8000Hz, -12..+12 dB)
 *  - Trim Start/End, Speed (0.5x..2.0x), Pitch (-12..+12 st), Reverse audio
 *  - Reverb, Echo Delay, Robot Ring-Mod, Vintage Phone Bandpass, Fade In/Out, Gain dB, Normalize Peak
 *  - Real-time Play/Stop preview + OfflineAudioContext 16-bit PCM WAV Download & Encrypted Send
 */
import { el, clear, svgIcon, openModal, closeModal, formatDuration, showToast } from "./ui-helpers.js";

const VOICE_PRESETS = [
  {
    id: "original", ar: "أصلي", en: "Original", emoji: "🎙️",
    pitch: 0, eq: [0, 0, 0, 0, 0], comp: 0, norm: false, reverb: 0, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  },
  {
    id: "studio_podcast", ar: "بودكاست استوديو", en: "Studio Podcast", emoji: "🎧",
    pitch: 0, eq: [3.5, 2.0, 1.5, 4.0, 2.5], comp: 0.65, norm: true, reverb: 0.08, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  },
  {
    id: "crystal_clear", ar: "صوت فائق النقاء", en: "Crystal Clear", emoji: "💎",
    pitch: 0, eq: [-2.0, -2.5, 3.5, 5.5, 4.0], comp: 0.55, norm: true, reverb: 0, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  },
  {
    id: "radio_bass", ar: "إذاعي عميق", en: "Radio Bass", emoji: "📻",
    pitch: -1.0, eq: [7.5, 4.5, 1.0, 3.0, -1.0], comp: 0.8, norm: true, reverb: 0.05, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  },
  {
    id: "concert_hall", ar: "صدى قاعة", en: "Concert Hall", emoji: "🏛️",
    pitch: 0, eq: [1.5, 1.0, 1.5, 2.5, 3.5], comp: 0.4, norm: true, reverb: 0.68, echo: 0.15, delayMs: 260, robotHz: 0, vintage: false
  },
  {
    id: "echo_delay", ar: "تكرار سينمائي", en: "Echo Delay", emoji: "🔊",
    pitch: 0, eq: [0, 0, 2.0, 3.0, 0], comp: 0.45, norm: true, reverb: 0.22, echo: 0.55, delayMs: 280, robotHz: 0, vintage: false
  },
  {
    id: "vintage_phone", ar: "هاتف كلاسيكي", en: "Vintage Phone", emoji: "☎️",
    pitch: 0, eq: [-8, -3, 6.5, 4.0, -9], comp: 0.7, norm: true, reverb: 0.05, echo: 0, delayMs: 240, robotHz: 0, vintage: true
  },
  {
    id: "robot_scifi", ar: "روبوت رقمي", en: "Robot Sci-Fi", emoji: "🤖",
    pitch: -2.0, eq: [2.0, 0, 4.0, 5.0, 0], comp: 0.6, norm: true, reverb: 0.28, echo: 0.18, delayMs: 220, robotHz: 56, vintage: false
  },
  {
    id: "deep_voice", ar: "صوت رخيم", en: "Deep Voice", emoji: "🦁",
    pitch: -4.5, eq: [5.0, 3.0, 1.5, 2.0, 0], comp: 0.55, norm: true, reverb: 0.12, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  },
  {
    id: "high_chipmunk", ar: "صوت سريع حاد", en: "High Pitch", emoji: "🐿️",
    pitch: 5.5, eq: [-2.0, 0, 2.0, 3.5, 2.0], comp: 0.45, norm: true, reverb: 0.08, echo: 0, delayMs: 240, robotHz: 0, vintage: false
  }
];

const EQ_BAND_META = [
  { key: "bassDb", freq: 100, type: "lowshelf", ar: "الباص (100Hz)", en: "Bass (100Hz)" },
  { key: "warmthDb", freq: 300, type: "peaking", ar: "الدفء (300Hz)", en: "Warmth (300Hz)" },
  { key: "vocalDb", freq: 1200, type: "peaking", ar: "الصوت (1.2kHz)", en: "Vocal (1.2kHz)" },
  { key: "presenceDb", freq: 3500, type: "peaking", ar: "الوضوح (3.5kHz)", en: "Presence (3.5kHz)" },
  { key: "airDb", freq: 8000, type: "highshelf", ar: "الهواء (8kHz)", en: "Air (8kHz)" }
];

function createDefaultAudioState() {
  return {
    tab: "PRESETS",
    presetId: "original",
    trimStart: 0,
    trimEnd: 1,
    speed: 1.0,
    pitch: 0,
    reverse: false,
    eq: { bassDb: 0, warmthDb: 0, vocalDb: 0, presenceDb: 0, airDb: 0 },
    compressor: 0,
    normalize: false,
    reverb: 0,
    echo: 0,
    echoDelayMs: 240,
    robotModHz: 0,
    vintageBandpass: false,
    fadeInSec: 0,
    fadeOutSec: 0,
    gainDb: 0
  };
}

function dbToLinear(db) {
  return Math.pow(10, db / 20);
}

function buildTrimmedBuffer(ctx, srcBuffer, st) {
  const sr = srcBuffer.sampleRate;
  const totalFrames = srcBuffer.length;
  const startFrame = Math.max(0, Math.min(totalFrames - 1, Math.floor(st.trimStart * totalFrames)));
  const endFrame = Math.max(startFrame + 1, Math.min(totalFrames, Math.floor(st.trimEnd * totalFrames)));
  const len = endFrame - startFrame;
  const out = ctx.createBuffer(srcBuffer.numberOfChannels, len, sr);
  for (let ch = 0; ch < srcBuffer.numberOfChannels; ch++) {
    const srcData = srcBuffer.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    if (st.reverse) {
      for (let i = 0; i < len; i++) {
        dstData[i] = srcData[endFrame - 1 - i];
      }
    } else {
      dstData.set(srcData.subarray(startFrame, endFrame));
    }
  }
  return out;
}

function createReverbImpulse(ctx, seconds = 1.6, decay = 2.6) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return impulse;
}

function wireAudioGraph(ctx, srcBuffer, st, startTime = 0) {
  const trimmed = buildTrimmedBuffer(ctx, srcBuffer, st);
  const source = ctx.createBufferSource();
  source.buffer = trimmed;
  // Combine speed & pitch semitone shift smoothly
  const pitchFactor = Math.pow(2, (st.pitch || 0) / 12);
  const effectiveRate = Math.max(0.25, Math.min(4.0, (st.speed || 1) * pitchFactor));
  source.playbackRate.value = effectiveRate;
  const playDuration = trimmed.duration / effectiveRate;

  let head = source;

  // Vintage Phone Bandpass
  if (st.vintageBandpass) {
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 320;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3400;
    head.connect(hp);
    hp.connect(lp);
    head = lp;
  }

  // 5-band EQ
  for (const band of EQ_BAND_META) {
    const gainVal = Number(st.eq[band.key] || 0);
    if (Math.abs(gainVal) < 0.05) continue;
    const filter = ctx.createBiquadFilter();
    filter.type = band.type;
    filter.frequency.value = band.freq;
    if (band.type === "peaking") filter.Q.value = 1.1;
    filter.gain.value = gainVal;
    head.connect(filter);
    head = filter;
  }

  // Robot Ring Modulator (amplitude modulation via Oscillator)
  let modOsc = null;
  if (st.robotModHz > 1) {
    const modGain = ctx.createGain();
    modGain.gain.value = 0.5;
    modOsc = ctx.createOscillator();
    modOsc.type = "sine";
    modOsc.frequency.value = st.robotModHz;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    modOsc.connect(depth);
    depth.connect(modGain.gain);
    head.connect(modGain);
    head = modGain;
    modOsc.start(startTime);
    modOsc.stop(startTime + playDuration + 0.5);
  }

  // Dynamics Compressor
  if (st.compressor > 0.02) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12 - st.compressor * 24;
    comp.ratio.value = 2 + st.compressor * 8;
    comp.attack.value = 0.008;
    comp.release.value = 0.14;
    head.connect(comp);
    head = comp;
  }

  // Master Fade / Gain stage
  const dryBus = ctx.createGain();
  const baseGain = dbToLinear(st.gainDb || 0);
  const fadeIn = Math.min(st.fadeInSec || 0, playDuration * 0.48);
  const fadeOut = Math.min(st.fadeOutSec || 0, playDuration * 0.48);

  if (fadeIn > 0.02) {
    dryBus.gain.setValueAtTime(0.0001, startTime);
    dryBus.gain.linearRampToValueAtTime(baseGain, startTime + fadeIn);
  } else {
    dryBus.gain.setValueAtTime(baseGain, startTime);
  }
  if (fadeOut > 0.02) {
    const outStart = Math.max(startTime + fadeIn, startTime + playDuration - fadeOut);
    dryBus.gain.setValueAtTime(baseGain, outStart);
    dryBus.gain.linearRampToValueAtTime(0.0001, startTime + playDuration);
  }

  head.connect(dryBus);

  const mixer = ctx.createGain();
  mixer.gain.value = 1;
  dryBus.connect(mixer);

  // Reverb send
  let tailSec = 0;
  if (st.reverb > 0.02) {
    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx, 1.5, 2.5);
    const wet = ctx.createGain();
    wet.gain.value = st.reverb * 0.65;
    dryBus.connect(convolver);
    convolver.connect(wet);
    wet.connect(mixer);
    tailSec = Math.max(tailSec, 1.3);
  }

  // Echo Delay send
  if (st.echo > 0.02) {
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = Math.max(0.08, Math.min(0.65, (st.echoDelayMs || 240) / 1000));
    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.62, st.echo * 0.58);
    const wet = ctx.createGain();
    wet.gain.value = st.echo * 0.55;
    dryBus.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(mixer);
    tailSec = Math.max(tailSec, delay.delayTime.value * 3.2);
  }

  mixer.connect(ctx.destination);
  return { source, modOsc, playDuration, tailSec };
}

function encodeAudioBufferToWav(buffer, normalizePeak = false) {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;

  let peak = 0;
  if (normalizePeak) {
    for (let ch = 0; ch < numChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < numFrames; i++) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
    }
  }
  const scale = normalizePeak && peak > 0.001 ? Math.min(4.0, 0.96 / peak) : 1.0;

  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const wavBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuffer);

  const writeStr = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const channels = [];
  for (let ch = 0; ch < numChannels; ch++) channels.push(buffer.getChannelData(ch));
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] * scale));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([wavBuffer], { type: "audio/wav" });
}

function drawWaveform(canvas, buffer, st, playFraction = -1) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(0, 0, w, h);

  if (!buffer) return;
  const data = buffer.getChannelData(0);
  const bars = 96;
  const step = Math.max(1, Math.floor(data.length / bars));
  const barW = w / bars;
  const mid = h / 2;

  for (let i = 0; i < bars; i++) {
    let max = 0;
    const base = i * step;
    for (let j = 0; j < step; j++) {
      const v = Math.abs(data[base + j] || 0);
      if (v > max) max = v;
    }
    const frac = i / bars;
    const inTrim = frac >= st.trimStart && frac <= st.trimEnd;
    const barH = Math.max(4, max * h * 0.88);
    ctx.fillStyle = inTrim ? "#00a884" : "rgba(134,150,160,0.35)";
    ctx.fillRect(i * barW + 1, mid - barH / 2, Math.max(2, barW - 2), barH);
  }

  // Trim shade
  if (st.trimStart > 0) {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, st.trimStart * w, h);
  }
  if (st.trimEnd < 1) {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(st.trimEnd * w, 0, (1 - st.trimEnd) * w, h);
  }

  // Trim boundary lines
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(st.trimStart * w, 0, 2, h);
  ctx.fillRect(st.trimEnd * w - 2, 0, 2, h);

  if (playFraction >= 0 && playFraction <= 1) {
    const px = playFraction * w;
    ctx.fillStyle = "#ffd740";
    ctx.fillRect(px - 1, 0, 2, h);
  }
}

export function openAudioStudioModal({ isEn = false, initialFile = null, onSendFile }) {
  let st = createDefaultAudioState();
  let decodedBuffer = null;
  let audioCtx = null;
  let activeSource = null;
  let playRaf = 0;
  let playStartedAt = 0;
  let playTotalSec = 0;
  let mediaRecorder = null;
  let recStream = null;
  let recChunks = [];
  let recTimer = null;
  let recSeconds = 0;

  const stopPlayback = () => {
    cancelAnimationFrame(playRaf);
    if (activeSource) {
      try { activeSource.stop(); } catch { /* already stopped */ }
      activeSource = null;
    }
    playBtnLabel.textContent = isEn ? "Preview" : "معاينة";
    drawWaveform(waveCanvas, decodedBuffer, st, -1);
  };

  const stopRecordingStream = () => {
    clearInterval(recTimer);
    recTimer = null;
    if (recStream) {
      recStream.getTracks().forEach((t) => t.stop());
      recStream = null;
    }
    if (mediaRecorder && mediaRecorder.state === "recording") {
      try { mediaRecorder.stop(); } catch { /* ignore */ }
    }
    recordBtnLabel.textContent = isEn ? "Record Mic" : "تسجيل مايك";
    recordBtn.classList.remove("btn-danger");
    recordBtn.classList.add("btn-secondary");
  };

  const cleanupAll = () => {
    stopPlayback();
    stopRecordingStream();
    if (audioCtx) {
      try { audioCtx.close(); } catch { /* ignore */ }
      audioCtx = null;
    }
  };

  const ensureAudioCtx = () => {
    if (!audioCtx || audioCtx.state === "closed") {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  };

  const fileInput = el("input", { type: "file", accept: "audio/*", class: "hidden" });
  const waveCanvas = el("canvas", { class: "studio-waveform", width: 640, height: 112 });
  const infoText = el("div", {
    class: "prod-card-meta",
    style: { textAlign: "center" },
    text: isEn ? "Record your voice or import an audio file to edit." : "سجّل صوتك أو اختر ملفاً صوتياً لبدء التعديل."
  });

  const recordBtnLabel = el("span", { text: isEn ? "Record Mic" : "تسجيل مايك" });
  const recordBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: async () => {
      if (mediaRecorder && mediaRecorder.state === "recording") {
        stopRecordingStream();
        return;
      }
      stopPlayback();
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("UNSUPPORTED");
        recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recChunks = [];
        recSeconds = 0;
        mediaRecorder = new MediaRecorder(recStream);
        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
        };
        mediaRecorder.onstop = async () => {
          const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || "audio/webm" });
          if (blob.size > 100) await loadAudioBlob(blob, isEn ? "Recorded Voice" : "تسجيل صوتي");
        };
        mediaRecorder.start();
        recordBtn.classList.remove("btn-secondary");
        recordBtn.classList.add("btn-danger");
        recordBtnLabel.textContent = `${isEn ? "Stop" : "إيقاف"} 00:00`;
        recTimer = setInterval(() => {
          recSeconds += 1;
          recordBtnLabel.textContent = `${isEn ? "Stop" : "إيقاف"} ${formatDuration(recSeconds)}`;
        }, 1000);
      } catch {
        showToast(isEn ? "Microphone permission denied or unavailable." : "تعذر الوصول للميكروفون. اسمح بالإذن من المتصفح.");
      }
    }
  }, svgIcon("mic", { size: 15 }), recordBtnLabel);

  const importBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: () => fileInput.click()
  }, svgIcon("upload", { size: 15 }), el("span", { text: isEn ? "Import Audio" : "استيراد ملف" }));

  const playBtnLabel = el("span", { text: isEn ? "Preview" : "معاينة" });
  const playBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    disabled: true,
    onclick: () => {
      if (!decodedBuffer) return;
      if (activeSource) {
        stopPlayback();
        return;
      }
      const ctx = ensureAudioCtx();
      const { source, playDuration } = wireAudioGraph(ctx, decodedBuffer, st, ctx.currentTime);
      activeSource = source;
      playStartedAt = ctx.currentTime;
      playTotalSec = Math.max(0.05, playDuration);
      playBtnLabel.textContent = isEn ? "Stop" : "إيقاف";
      source.onended = () => {
        if (activeSource === source) stopPlayback();
      };
      source.start(ctx.currentTime);

      const tick = () => {
        if (!activeSource) return;
        const elapsed = ctx.currentTime - playStartedAt;
        const localFrac = Math.min(1, Math.max(0, elapsed / playTotalSec));
        const visualFrac = st.trimStart + localFrac * (st.trimEnd - st.trimStart);
        drawWaveform(waveCanvas, decodedBuffer, st, visualFrac);
        playRaf = requestAnimationFrame(tick);
      };
      playRaf = requestAnimationFrame(tick);
    }
  }, svgIcon("play", { size: 14 }), playBtnLabel);

  const sourceBar = el("div", { class: "studio-chip-row", style: { justifyContent: "center" } },
    recordBtn, importBtn, playBtn
  );

  const loadAudioBlob = async (blob, label = "Audio") => {
    try {
      stopPlayback();
      const ctx = ensureAudioCtx();
      const arrayBuf = await blob.arrayBuffer();
      decodedBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
      st.trimStart = 0;
      st.trimEnd = 1;
      infoText.textContent = `${label} • ${formatDuration(decodedBuffer.duration)} • ${decodedBuffer.sampleRate} Hz`;
      playBtn.disabled = false;
      downloadBtn.disabled = false;
      sendBtn.disabled = false;
      resetBtn.disabled = false;
      drawWaveform(waveCanvas, decodedBuffer, st, -1);
    } catch {
      showToast(isEn ? "Could not decode this audio file." : "تعذر قراءة هذا الملف الصوتي.");
    }
  };

  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    fileInput.value = "";
    if (f) loadAudioBlob(f, f.name);
  });

  const tabsRow = el("div", { class: "studio-tabs" });
  const panel = el("div", { class: "studio-panel" });

  const makeSlider = (label, value, min, max, step, onInput, fmt) => {
    const valSpan = el("span", { class: "studio-slider-val", text: fmt ? fmt(value) : String(value) });
    const input = el("input", {
      type: "range",
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      class: "studio-range"
    });
    input.addEventListener("input", () => {
      const v = Number(input.value);
      valSpan.textContent = fmt ? fmt(v) : String(v);
      onInput(v);
      drawWaveform(waveCanvas, decodedBuffer, st, -1);
    });
    return el("div", { class: "studio-slider-row" },
      el("span", { class: "studio-slider-label", text: label }),
      input,
      valSpan
    );
  };

  const renderPanel = () => {
    clear(tabsRow);
    const tabs = [
      { id: "PRESETS", ar: "قوالب الصوت", en: "Presets" },
      { id: "TRIM", ar: "قص وسرعة", en: "Trim & Speed" },
      { id: "EQ", ar: "الموازن EQ", en: "EQ" },
      { id: "FX", ar: "صدى ومؤثرات", en: "Space & FX" }
    ];
    for (const tb of tabs) {
      tabsRow.appendChild(el("button", {
        type: "button",
        class: `chip${st.tab === tb.id ? " active" : ""}`,
        text: isEn ? tb.en : tb.ar,
        onclick: () => {
          st.tab = tb.id;
          renderPanel();
        }
      }));
    }

    clear(panel);
    if (st.tab === "PRESETS") {
      const grid = el("div", { class: "studio-preset-grid" });
      for (const p of VOICE_PRESETS) {
        grid.appendChild(el("button", {
          type: "button",
          class: `chip${st.presetId === p.id ? " active" : ""}`,
          text: `${p.emoji} ${isEn ? p.en : p.ar}`,
          onclick: () => {
            stopPlayback();
            st.presetId = p.id;
            st.pitch = p.pitch;
            st.eq = {
              bassDb: p.eq[0],
              warmthDb: p.eq[1],
              vocalDb: p.eq[2],
              presenceDb: p.eq[3],
              airDb: p.eq[4]
            };
            st.compressor = p.comp;
            st.normalize = p.norm;
            st.reverb = p.reverb;
            st.echo = p.echo;
            st.echoDelayMs = p.delayMs;
            st.robotModHz = p.robotHz;
            st.vintageBandpass = p.vintage;
            renderPanel();
          }
        }));
      }
      panel.appendChild(grid);
      return;
    }

    if (st.tab === "TRIM") {
      panel.appendChild(makeSlider(
        isEn ? "Trim Start" : "بداية القص",
        st.trimStart, 0, 0.9, 0.01,
        (v) => { st.trimStart = Math.min(v, st.trimEnd - 0.05); },
        (v) => `${Math.round(v * 100)}%`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Trim End" : "نهاية القص",
        st.trimEnd, 0.1, 1, 0.01,
        (v) => { st.trimEnd = Math.max(v, st.trimStart + 0.05); },
        (v) => `${Math.round(v * 100)}%`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Speed" : "السرعة",
        st.speed, 0.5, 2.0, 0.05,
        (v) => { st.speed = v; },
        (v) => `${v.toFixed(2)}x`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Pitch (st)" : "طبقة الصوت",
        st.pitch, -12, 12, 0.5,
        (v) => { st.pitch = v; },
        (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`
      ));
      const revCheck = el("input", { type: "checkbox", checked: st.reverse });
      revCheck.addEventListener("change", () => { st.reverse = revCheck.checked; });
      panel.appendChild(el("label", { class: "toggle-row" },
        el("span", { text: isEn ? "Reverse Audio" : "عكس الصوت" }),
        revCheck
      ));
      return;
    }

    if (st.tab === "EQ") {
      for (const band of EQ_BAND_META) {
        panel.appendChild(makeSlider(
          isEn ? band.en : band.ar,
          st.eq[band.key], -12, 12, 0.5,
          (v) => { st.eq[band.key] = v; },
          (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}dB`
        ));
      }
      panel.appendChild(makeSlider(
        isEn ? "Compressor" : "ضاغط الصوت",
        st.compressor, 0, 1, 0.05,
        (v) => { st.compressor = v; },
        (v) => `${Math.round(v * 100)}%`
      ));
      return;
    }

    if (st.tab === "FX") {
      panel.appendChild(makeSlider(
        isEn ? "Reverb" : "صدى القاعة",
        st.reverb, 0, 1, 0.05,
        (v) => { st.reverb = v; },
        (v) => `${Math.round(v * 100)}%`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Echo Delay" : "التكرار (Echo)",
        st.echo, 0, 1, 0.05,
        (v) => { st.echo = v; },
        (v) => `${Math.round(v * 100)}%`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Echo Time" : "زمن التكرار",
        st.echoDelayMs, 100, 550, 10,
        (v) => { st.echoDelayMs = v; },
        (v) => `${Math.round(v)}ms`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Robot Mod" : "تأثير روبوت",
        st.robotModHz, 0, 120, 2,
        (v) => { st.robotModHz = v; },
        (v) => `${Math.round(v)}Hz`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Gain (dB)" : "مستوى الصوت",
        st.gainDb, -12, 12, 0.5,
        (v) => { st.gainDb = v; },
        (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}dB`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Fade In" : "تلاشي دخول",
        st.fadeInSec, 0, 3, 0.1,
        (v) => { st.fadeInSec = v; },
        (v) => `${v.toFixed(1)}s`
      ));
      panel.appendChild(makeSlider(
        isEn ? "Fade Out" : "تلاشي خروج",
        st.fadeOutSec, 0, 3, 0.1,
        (v) => { st.fadeOutSec = v; },
        (v) => `${v.toFixed(1)}s`
      ));
      const vCheck = el("input", { type: "checkbox", checked: st.vintageBandpass });
      vCheck.addEventListener("change", () => { st.vintageBandpass = vCheck.checked; });
      const nCheck = el("input", { type: "checkbox", checked: st.normalize });
      nCheck.addEventListener("change", () => { st.normalize = nCheck.checked; });
      panel.appendChild(el("label", { class: "toggle-row" },
        el("span", { text: isEn ? "Vintage Phone Filter" : "فلتر هاتف قديم" }),
        vCheck
      ));
      panel.appendChild(el("label", { class: "toggle-row" },
        el("span", { text: isEn ? "Normalize Peak" : "توحيد مستوى الذروة" }),
        nCheck
      ));
    }
  };

  const renderToWavBlob = async () => {
    if (!decodedBuffer) return null;
    const sampleRate = Math.min(44100, decodedBuffer.sampleRate || 44100);
    const trimmedLenSec = Math.max(0.1, decodedBuffer.duration * (st.trimEnd - st.trimStart));
    const pitchFactor = Math.pow(2, (st.pitch || 0) / 12);
    const effectiveRate = Math.max(0.25, Math.min(4.0, (st.speed || 1) * pitchFactor));
    const estOutSec = (trimmedLenSec / effectiveRate) + (st.reverb > 0.02 ? 1.3 : 0) + (st.echo > 0.02 ? 0.9 : 0);
    const totalFrames = Math.max(1024, Math.ceil(Math.min(180, estOutSec) * sampleRate));
    const offline = new OfflineAudioContext(Math.min(2, decodedBuffer.numberOfChannels), totalFrames, sampleRate);
    const { source } = wireAudioGraph(offline, decodedBuffer, st, 0);
    source.start(0);
    const rendered = await offline.startRendering();
    return encodeAudioBufferToWav(rendered, st.normalize);
  };

  const resetBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    disabled: true,
    text: isEn ? "Reset" : "إعادة ضبط",
    onclick: () => {
      stopPlayback();
      const prevTab = st.tab;
      st = createDefaultAudioState();
      st.tab = prevTab;
      drawWaveform(waveCanvas, decodedBuffer, st, -1);
      renderPanel();
    }
  });

  const downloadBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    disabled: true,
    onclick: async () => {
      if (!decodedBuffer) return;
      downloadBtn.disabled = true;
      try {
        const blob = await renderToWavBlob();
        if (!blob) throw new Error("WAV_FAILED");
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `novachat-audio-${Date.now()}.wav`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(isEn ? "WAV saved." : "تم حفظ الملف الصوتي WAV.");
      } catch {
        showToast(isEn ? "Failed to export audio." : "فشل تصدير الملف الصوتي.");
      } finally {
        downloadBtn.disabled = false;
      }
    }
  }, svgIcon("download", { size: 15 }), el("span", { text: isEn ? "Save WAV" : "حفظ WAV" }));

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    disabled: true,
    onclick: async () => {
      if (!decodedBuffer) return;
      sendBtn.disabled = true;
      try {
        const blob = await renderToWavBlob();
        if (!blob) throw new Error("WAV_FAILED");
        const file = new File([blob], `studio-audio-${Date.now()}.wav`, { type: "audio/wav" });
        cleanupAll();
        closeModal();
        await onSendFile?.(file);
      } catch {
        showToast(isEn ? "Failed to process audio." : "فشل معالجة الصوت.");
        sendBtn.disabled = false;
      }
    }
  }, svgIcon("send", { size: 15 }), el("span", { text: isEn ? "Send to Chat" : "إرسال للدردشة" }));

  drawWaveform(waveCanvas, null, st, -1);
  renderPanel();

  openModal({
    title: isEn ? "Audio Studio" : "استوديو الصوت",
    wide: true,
    bodyNodes: [fileInput, sourceBar, waveCanvas, infoText, tabsRow, panel],
    footerNodes: [resetBtn, downloadBtn, sendBtn]
  });

  if (initialFile) {
    loadAudioBlob(initialFile, initialFile.name || (isEn ? "Audio" : "صوت"));
  }

  const overlay = document.getElementById("modal-overlay");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const cleanupOnOutside = (e) => {
    if (e.target === overlay) {
      cleanupAll();
      overlay.removeEventListener("click", cleanupOnOutside);
    }
  };
  overlay?.addEventListener("click", cleanupOnOutside);
  modalCloseBtn?.addEventListener("click", cleanupAll, { once: true });
}
