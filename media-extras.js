/**
 * NovaChat Web — Image Annotator & Circular Video Note Recorder (Batch 4, v12)
 * Zero innerHTML/XSS. Mirrors Android:
 *  - PdfAnnotatorDialog.kt (exact ink palette: Dark #111827, Blue #1D4ED8, Red #DC2626, Yellow Highlighter)
 *  - VideoNoteRecorderModal.kt (30s circular MediaRecorder with SVG progress ring, flip camera, retake, send)
 */
import { el, clear, svgIcon, openModal, closeModal, formatDuration, showToast } from "./ui-helpers.js";

const INK_COLORS = [
  { hex: "#111827", ar: "حبر داكن", en: "Dark Ink", alpha: 1 },
  { hex: "#1d4ed8", ar: "قلم أزرق", en: "Blue Pen", alpha: 1 },
  { hex: "#dc2626", ar: "أحمر مراجعة", en: "Red Review", alpha: 1 },
  { hex: "#facc15", ar: "تظليل أصفر", en: "Highlighter", alpha: 0.45 }
];

const QUICK_STAMPS_AR = ["موافق ✓", "مهم!", "تمت المراجعة", "يُرجى التعديل"];
const QUICK_STAMPS_EN = ["Approved ✓", "Important!", "Reviewed", "Please Revise"];
const MAX_VIDEO_NOTE_SEC = 30;
const SVG_NS = "http://www.w3.org/2000/svg";

/* ==================== IMAGE ANNOTATOR ==================== */

export function openImageAnnotatorModal({ isEn = false, initialFile = null, onSendFile }) {
  let bgImg = null;
  let colorIdx = 0;
  let wideMode = false;
  let strokes = [];
  let stamps = [];
  let activeStroke = null;
  let draggingStampIdx = -1;

  const canvas = el("canvas", { class: "studio-canvas annotator-canvas" });
  const fileInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  const emptyBox = el("div", { class: "studio-empty" },
    svgIcon("edit", { size: 34 }),
    el("div", {
      style: { fontWeight: "700", fontSize: "14px" },
      text: isEn ? "Pick a photo or document snapshot to sign & annotate" : "اختر صورة أو لقطة مستند للتوقيع والتعليق عليها"
    }),
    el("button", {
      type: "button",
      class: "btn btn-primary btn-xs",
      text: isEn ? "Choose Image" : "اختيار صورة",
      onclick: () => fileInput.click()
    })
  );
  const canvasWrap = el("div", { class: "studio-canvas-wrap" }, emptyBox, canvas);

  const redraw = () => {
    if (!bgImg) return;
    const maxDim = 1100;
    const scale = Math.min(1, maxDim / Math.max(bgImg.naturalWidth, bgImg.naturalHeight));
    const w = Math.max(120, Math.round(bgImg.naturalWidth * scale));
    const h = Math.max(120, Math.round(bgImg.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bgImg, 0, 0, w, h);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes) {
      if (!s.points.length) continue;
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = s.hex;
      ctx.lineWidth = Math.max(3, s.widthRatio * w);
      ctx.beginPath();
      s.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
        else ctx.lineTo(p.x * w, p.y * h);
      });
      if (s.points.length === 1) ctx.lineTo(s.points[0].x * w + 0.1, s.points[0].y * h);
      ctx.stroke();
      ctx.restore();
    }

    const fontSize = Math.max(20, Math.round(w * 0.036));
    ctx.font = `800 ${fontSize}px 'Cairo', 'Inter', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const st of stamps) {
      const tx = st.x * w;
      const ty = st.y * h;
      const metrics = ctx.measureText(st.text);
      const pw = metrics.width + 20;
      const ph = fontSize + 14;
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.strokeStyle = st.hex;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(tx - pw / 2, ty - ph / 2, pw, ph, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = st.hex;
      ctx.fillText(st.text, tx, ty + 1);
      ctx.restore();
    }
  };

  const loadFile = (file) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      bgImg = img;
      strokes = [];
      stamps = [];
      emptyBox.classList.add("hidden");
      canvas.classList.remove("hidden");
      saveBtn.disabled = false;
      sendBtn.disabled = false;
      redraw();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast(isEn ? "Could not load image." : "تعذر تحميل الصورة.");
    };
    img.src = url;
  };

  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    fileInput.value = "";
    if (f) loadFile(f);
  });

  const getNorm = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / (r.height || 1)))
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!bgImg) return;
    const pt = getNorm(e);
    const hitStamp = stamps.findIndex((s) => Math.hypot(s.x - pt.x, s.y - pt.y) < 0.08);
    if (hitStamp >= 0) {
      draggingStampIdx = hitStamp;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const ink = INK_COLORS[colorIdx];
    activeStroke = {
      hex: ink.hex,
      alpha: ink.alpha,
      widthRatio: wideMode || ink.alpha < 1 ? 0.028 : 0.006,
      points: [pt]
    };
    strokes.push(activeStroke);
    redraw();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!bgImg) return;
    const pt = getNorm(e);
    if (draggingStampIdx >= 0) {
      stamps[draggingStampIdx].x = pt.x;
      stamps[draggingStampIdx].y = pt.y;
      redraw();
    } else if (activeStroke) {
      activeStroke.points.push(pt);
      redraw();
    }
  });

  const stopPtr = () => {
    activeStroke = null;
    draggingStampIdx = -1;
  };
  canvas.addEventListener("pointerup", stopPtr);
  canvas.addEventListener("pointercancel", stopPtr);

  const controls = el("div", { class: "studio-panel" });
  const renderControls = () => {
    clear(controls);
    const inkRow = el("div", { class: "studio-chip-row", style: { alignItems: "center" } });
    INK_COLORS.forEach((ink, i) => {
      inkRow.appendChild(el("button", {
        type: "button",
        class: `studio-swatch${colorIdx === i ? " active" : ""}`,
        style: { background: ink.hex, opacity: String(ink.alpha < 1 ? 0.78 : 1) },
        title: isEn ? ink.en : ink.ar,
        "aria-label": isEn ? ink.en : ink.ar,
        onclick: () => {
          colorIdx = i;
          renderControls();
        }
      }));
    });
    inkRow.appendChild(el("button", {
      type: "button",
      class: `chip${wideMode ? " active" : ""}`,
      text: isEn ? "Marker" : "قلم عريض",
      onclick: () => {
        wideMode = !wideMode;
        renderControls();
      }
    }));
    inkRow.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-xs",
      onclick: () => {
        if (strokes.length) strokes.pop();
        else if (stamps.length) stamps.pop();
        redraw();
      }
    }, svgIcon("undo", { size: 14 }), el("span", { text: isEn ? "Undo" : "تراجع" })));
    inkRow.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-xs",
      text: isEn ? "Clear" : "مسح",
      onclick: () => {
        strokes = [];
        stamps = [];
        redraw();
      }
    }));

    const stampInput = el("input", {
      type: "text",
      class: "input",
      maxlength: "32",
      placeholder: isEn ? "Add stamp/signature text..." : "أضف نص ختم أو توقيع..."
    });
    const stampRow = el("div", { class: "studio-chip-row" });
    for (const lbl of (isEn ? QUICK_STAMPS_EN : QUICK_STAMPS_AR)) {
      stampRow.appendChild(el("button", {
        type: "button",
        class: "chip",
        text: lbl,
        onclick: () => {
          if (!bgImg) return;
          stamps.push({ text: lbl, x: 0.5, y: 0.5, hex: INK_COLORS[colorIdx].hex });
          redraw();
        }
      }));
    }
    const addStampBtn = el("button", {
      type: "button",
      class: "btn btn-primary btn-xs",
      text: isEn ? "Add Text" : "إضافة",
      onclick: () => {
        const val = stampInput.value.trim();
        if (!val || !bgImg) return;
        stamps.push({ text: val, x: 0.5, y: 0.5, hex: INK_COLORS[colorIdx].hex });
        stampInput.value = "";
        redraw();
      }
    });

    controls.appendChild(inkRow);
    controls.appendChild(el("div", { class: "studio-chip-row" }, stampInput, addStampBtn));
    controls.appendChild(stampRow);
  };

  const changeBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: () => fileInput.click()
  }, svgIcon("upload", { size: 15 }), el("span", { text: isEn ? "Image" : "صورة" }));

  const saveBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    disabled: true,
    onclick: () => {
      if (!bgImg) return;
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `novachat-annotated-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(isEn ? "Annotated image saved." : "تم حفظ الصورة الموقّعة.");
    }
  }, svgIcon("download", { size: 15 }), el("span", { text: isEn ? "Save" : "حفظ" }));

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    disabled: true,
    onclick: () => {
      if (!bgImg) return;
      sendBtn.disabled = true;
      canvas.toBlob(async (blob) => {
        if (!blob) {
          sendBtn.disabled = false;
          return;
        }
        const file = new File([blob], `annotated-${Date.now()}.png`, { type: "image/png" });
        closeModal();
        await onSendFile?.(file);
      }, "image/png");
    }
  }, svgIcon("send", { size: 15 }), el("span", { text: isEn ? "Send to Chat" : "إرسال للدردشة" }));

  canvas.classList.add("hidden");
  renderControls();

  openModal({
    title: isEn ? "Annotate & Sign Image" : "التعليق والتوقيع على صورة",
    wide: true,
    bodyNodes: [fileInput, canvasWrap, controls],
    footerNodes: [changeBtn, saveBtn, sendBtn]
  });

  if (initialFile) loadFile(initialFile);
}

/* ==================== CIRCULAR VIDEO NOTE RECORDER ==================== */

export function openVideoNoteRecorderModal({ isEn = false, onSendVideoNote }) {
  let stream = null;
  let facingMode = "user";
  let mediaRecorder = null;
  let chunks = [];
  let recordedBlob = null;
  let timer = null;
  let elapsed = 0;

  const stopStream = () => {
    clearInterval(timer);
    timer = null;
    if (mediaRecorder && mediaRecorder.state === "recording") {
      try { mediaRecorder.stop(); } catch { /* ignore */ }
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  // Build SVG radial progress ring safely via createElementNS
  const radius = 114;
  const circumference = 2 * Math.PI * radius;
  const svgRing = document.createElementNS(SVG_NS, "svg");
  svgRing.setAttribute("viewBox", "0 0 248 248");
  svgRing.setAttribute("class", "videonote-ring-svg");
  const trackCircle = document.createElementNS(SVG_NS, "circle");
  trackCircle.setAttribute("cx", "124");
  trackCircle.setAttribute("cy", "124");
  trackCircle.setAttribute("r", String(radius));
  trackCircle.setAttribute("fill", "none");
  trackCircle.setAttribute("stroke", "rgba(255,255,255,0.18)");
  trackCircle.setAttribute("stroke-width", "6");
  const progCircle = document.createElementNS(SVG_NS, "circle");
  progCircle.setAttribute("cx", "124");
  progCircle.setAttribute("cy", "124");
  progCircle.setAttribute("r", String(radius));
  progCircle.setAttribute("fill", "none");
  progCircle.setAttribute("stroke", "#00a884");
  progCircle.setAttribute("stroke-width", "6");
  progCircle.setAttribute("stroke-linecap", "round");
  progCircle.setAttribute("stroke-dasharray", String(circumference));
  progCircle.setAttribute("stroke-dashoffset", String(circumference));
  progCircle.setAttribute("transform", "rotate(-90 124 124)");
  svgRing.appendChild(trackCircle);
  svgRing.appendChild(progCircle);

  const setProgress = (sec) => {
    const ratio = Math.max(0, Math.min(1, sec / MAX_VIDEO_NOTE_SEC));
    progCircle.setAttribute("stroke-dashoffset", String(circumference * (1 - ratio)));
    progCircle.setAttribute("stroke", ratio > 0.8 ? "#f15c6d" : "#00a884");
  };

  const liveVideo = el("video", { class: "videonote-circle-video mirror", autoplay: true, playsinline: true, muted: true });
  const playbackVideo = el("video", { class: "videonote-circle-video hidden", playsinline: true, controls: true, loop: true });
  const stage = el("div", { class: "videonote-stage" }, svgRing, liveVideo, playbackVideo);
  const timerLabel = el("div", { class: "videonote-timer", text: `00:00 / 00:${MAX_VIDEO_NOTE_SEC}` });
  const errBox = el("div", { class: "info-box hidden" });

  const startCamera = async () => {
    stopStream();
    errBox.classList.add("hidden");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("UNSUPPORTED");
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 480 }, height: { ideal: 480 } },
        audio: true
      });
      liveVideo.srcObject = stream;
      liveVideo.classList.toggle("mirror", facingMode === "user");
      liveVideo.classList.remove("hidden");
      playbackVideo.classList.add("hidden");
      recBtn.disabled = false;
    } catch {
      errBox.textContent = isEn
        ? "Camera & microphone access is required to record a circular video note."
        : "صلاحية الكاميرا والميكروفون مطلوبة لتسجيل رسالة فيديو دائرية.";
      errBox.classList.remove("hidden");
      recBtn.disabled = true;
    }
  };

  const stopRecording = () => {
    clearInterval(timer);
    timer = null;
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    }
    recBtn.classList.remove("btn-danger");
    recBtn.classList.add("btn-primary");
    recBtnText.textContent = isEn ? "Record" : "تسجيل";
  };

  const recBtnText = el("span", { text: isEn ? "Record" : "تسجيل" });
  const recBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    disabled: true,
    onclick: () => {
      if (!stream) return;
      if (mediaRecorder && mediaRecorder.state === "recording") {
        stopRecording();
        return;
      }
      chunks = [];
      recordedBlob = null;
      elapsed = 0;
      setProgress(0);
      timerLabel.textContent = `00:00 / 00:${MAX_VIDEO_NOTE_SEC}`;

      const mime = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
        .find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";
      try {
        mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch {
        mediaRecorder = new MediaRecorder(stream);
      }
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      mediaRecorder.onstop = () => {
        const finalMime = mediaRecorder?.mimeType || "video/webm";
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size < 200) return;
        recordedBlob = blob;
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
          stream = null;
        }
        playbackVideo.src = URL.createObjectURL(blob);
        liveVideo.classList.add("hidden");
        playbackVideo.classList.remove("hidden");
        recBtn.classList.add("hidden");
        flipBtn.classList.add("hidden");
        retakeBtn.classList.remove("hidden");
        sendBtn.classList.remove("hidden");
      };
      mediaRecorder.start(200);
      recBtn.classList.remove("btn-primary");
      recBtn.classList.add("btn-danger");
      recBtnText.textContent = isEn ? "Stop" : "إيقاف";
      timer = setInterval(() => {
        elapsed += 1;
        setProgress(elapsed);
        timerLabel.textContent = `${formatDuration(elapsed)} / 00:${MAX_VIDEO_NOTE_SEC}`;
        if (elapsed >= MAX_VIDEO_NOTE_SEC) stopRecording();
      }, 1000);
    }
  }, svgIcon("video", { size: 15 }), recBtnText);

  const flipBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    text: isEn ? "Flip Camera" : "تبديل الكاميرا",
    onclick: () => {
      facingMode = facingMode === "user" ? "environment" : "user";
      startCamera();
    }
  });

  const retakeBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs hidden",
    text: isEn ? "Retake" : "إعادة",
    onclick: () => {
      recordedBlob = null;
      elapsed = 0;
      setProgress(0);
      timerLabel.textContent = `00:00 / 00:${MAX_VIDEO_NOTE_SEC}`;
      playbackVideo.pause();
      playbackVideo.classList.add("hidden");
      retakeBtn.classList.add("hidden");
      sendBtn.classList.add("hidden");
      recBtn.classList.remove("hidden");
      flipBtn.classList.remove("hidden");
      startCamera();
    }
  });

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs hidden",
    onclick: async () => {
      if (!recordedBlob) return;
      sendBtn.disabled = true;
      const blob = recordedBlob;
      const dur = Math.max(1, elapsed);
      stopStream();
      closeModal();
      await onSendVideoNote?.(blob, dur);
    }
  }, svgIcon("send", { size: 15 }), el("span", { text: isEn ? "Send Video Note" : "إرسال الفيديو الدائري" }));

  const closeBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    text: isEn ? "Close" : "إغلاق",
    onclick: () => {
      stopStream();
      closeModal();
    }
  });

  openModal({
    title: isEn ? "Video Note" : "رسالة فيديو دائرية",
    bodyNodes: [errBox, stage, timerLabel],
    footerNodes: [closeBtn, flipBtn, retakeBtn, recBtn, sendBtn]
  });

  const overlay = document.getElementById("modal-overlay");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const cleanupOnOutside = (e) => {
    if (e.target === overlay) {
      stopStream();
      overlay.removeEventListener("click", cleanupOnOutside);
    }
  };
  overlay?.addEventListener("click", cleanupOnOutside);
  modalCloseBtn?.addEventListener("click", stopStream, { once: true });

  startCamera();
}
