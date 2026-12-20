/**
 * NovaChat Web — Photo Studio (Batch 3, v11)
 * Zero innerHTML/XSS. HTML5 Canvas editor mirroring Android PhotoStudioModels.kt:
 *  - 12 StudioFilterPresets (exact IDs & AR/EN labels)
 *  - Real-time adjustments (Brightness, Contrast, Saturation, Warmth, Fade, Vignette, Film Grain)
 *  - Crop ratios (FREE, 1:1, 4:5, 4:3, 3:4, 16:9, 9:16), Rotate 90°, Flip H/V, Straighten
 *  - Freehand Draw & Blur (Pen, Highlighter, Neon, Mosaic Blur, Eraser) + Undo/Clear
 *  - Text Overlays (Clean, Pill, Outline, Neon, Serif) + drag-to-position + Undo/Clear
 *  - Effects & Frame (Radial Bokeh, Color Pop B&W, Polaroid, Cinema, Neon Edge, Gold Classic)
 *  - Real JPEG export (Download or Send encrypted to active chat)
 */
import { el, clear, svgIcon, openModal, closeModal, showToast } from "./ui-helpers.js";

const FILTER_PRESETS = [
  { id: "original", ar: "الأصلية", en: "Original", css: "", warm: 0, fade: 0, vig: 0, tint: "" },
  { id: "vivid", ar: "حيوي", en: "Vivid", css: "saturate(1.38) contrast(1.08) brightness(1.03)", warm: 0.04, fade: 0, vig: 0, tint: "" },
  { id: "cinematic_teal", ar: "سينمائي", en: "Cinema", css: "contrast(1.16) saturate(0.95) brightness(0.96)", warm: -0.06, fade: 0.06, vig: 0.25, tint: "rgba(0, 128, 128, 0.14)" },
  { id: "noir_bw", ar: "نوار أسود", en: "Noir B&W", css: "grayscale(1) contrast(1.42) brightness(0.94)", warm: 0, fade: 0.04, vig: 0.35, tint: "" },
  { id: "silver", ar: "فضي كلاسيك", en: "Silver", css: "grayscale(1) contrast(1.12) brightness(1.06)", warm: 0, fade: 0.08, vig: 0.14, tint: "rgba(180, 195, 215, 0.09)" },
  { id: "sunset_gold", ar: "ذهبي دافئ", en: "Sunset", css: "saturate(1.22) contrast(1.05) brightness(1.04)", warm: 0.32, fade: 0.04, vig: 0.16, tint: "rgba(255, 140, 40, 0.13)" },
  { id: "nordic_cool", ar: "بارد نقي", en: "Nordic", css: "saturate(0.88) contrast(1.06) brightness(1.03)", warm: -0.28, fade: 0.06, vig: 0.1, tint: "rgba(120, 180, 255, 0.1)" },
  { id: "vintage_kodak", ar: "كوداك قديم", en: "Vintage", css: "sepia(0.32) contrast(1.1) saturate(1.12)", warm: 0.18, fade: 0.14, vig: 0.24, tint: "rgba(215, 165, 95, 0.1)" },
  { id: "cyberpunk_neon", ar: "نيون", en: "Cyberpunk", css: "saturate(1.6) contrast(1.22) hue-rotate(-14deg)", warm: 0, fade: 0, vig: 0.26, tint: "rgba(230, 0, 255, 0.11)" },
  { id: "hdr_crisp", ar: "HDR فائق", en: "HDR Crisp", css: "contrast(1.32) saturate(1.24) brightness(1.02)", warm: 0.03, fade: 0, vig: 0.12, tint: "" },
  { id: "soft_portrait", ar: "بورتريه ناعم", en: "Portrait", css: "brightness(1.07) contrast(0.93) saturate(1.06)", warm: 0.1, fade: 0.1, vig: 0.14, tint: "rgba(255, 215, 200, 0.08)" },
  { id: "matte_film", ar: "فيلم مطفي", en: "Matte Film", css: "contrast(0.9) saturate(0.86) brightness(1.04)", warm: 0.05, fade: 0.24, vig: 0.18, tint: "rgba(95, 90, 82, 0.08)" }
];

const ASPECT_PRESETS = [
  { id: "FREE", ar: "حر", en: "Free", ratio: null },
  { id: "1:1", ar: "1:1", en: "1:1", ratio: 1 },
  { id: "4:5", ar: "4:5", en: "4:5", ratio: 4 / 5 },
  { id: "4:3", ar: "4:3", en: "4:3", ratio: 4 / 3 },
  { id: "3:4", ar: "3:4", en: "3:4", ratio: 3 / 4 },
  { id: "16:9", ar: "16:9", en: "16:9", ratio: 16 / 9 },
  { id: "9:16", ar: "9:16", en: "9:16", ratio: 9 / 16 }
];

const BRUSH_MODES = [
  { id: "PEN", ar: "قلم", en: "Pen" },
  { id: "HIGHLIGHTER", ar: "تمييز", en: "Highlight" },
  { id: "NEON", ar: "نيون", en: "Neon" },
  { id: "MOSAIC_BLUR", ar: "طمس", en: "Mosaic" },
  { id: "ERASER", ar: "ممحاة", en: "Eraser" }
];

const TEXT_STYLES = [
  { id: "PILL", ar: "بارز", en: "Pill" },
  { id: "CLEAN", ar: "عادي", en: "Clean" },
  { id: "OUTLINE", ar: "إطار", en: "Outline" },
  { id: "NEON", ar: "نيون", en: "Neon" },
  { id: "SERIF", ar: "كلاسيكي", en: "Serif" }
];

const BLUR_MODES = [
  { id: "NONE", ar: "بدون", en: "Off" },
  { id: "RADIAL_BOKEH", ar: "بوكيه دائري", en: "Radial Bokeh" },
  { id: "COLOR_POP_BW", ar: "عزل لوني", en: "Color Pop" }
];

const FRAME_STYLES = [
  { id: "NONE", ar: "بدون", en: "None" },
  { id: "POLAROID_WHITE", ar: "بولارويد", en: "Polaroid" },
  { id: "CINEMA_DARK", ar: "سينما", en: "Cinema" },
  { id: "NEON_BORDER", ar: "نيون", en: "Neon Edge" },
  { id: "GOLD_CLASSIC", ar: "ذهبي", en: "Gold" }
];

const SWATCHES = ["#00e676", "#ffffff", "#000000", "#ff5252", "#ffd740", "#40c4ff", "#e040fb", "#ff9100"];

function createDefaultState() {
  return {
    tab: "FILTERS",
    filterId: "original",
    adj: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      fade: 0,
      vignette: 0,
      grain: 0
    },
    rotationTurns: 0,
    straightenDeg: 0,
    flipH: false,
    flipV: false,
    aspectId: "FREE",
    brushMode: "PEN",
    brushColor: "#00e676",
    brushWidth: 0.016,
    strokes: [],
    textLayers: [],
    textStyle: "PILL",
    textColor: "#ffffff",
    textBg: "#00a884",
    blurMode: "NONE",
    blurIntensity: 0.55,
    frame: "NONE"
  };
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("IMAGE_LOAD_FAILED"));
    };
    img.src = url;
  });
}

function buildCssFilter(st, preset) {
  const parts = [];
  if (preset.css) parts.push(preset.css);
  if (Math.abs(st.adj.brightness) > 0.005) {
    parts.push(`brightness(${(1 + st.adj.brightness * 0.55).toFixed(3)})`);
  }
  if (Math.abs(st.adj.contrast) > 0.005) {
    parts.push(`contrast(${(1 + st.adj.contrast * 0.65).toFixed(3)})`);
  }
  if (Math.abs(st.adj.saturation) > 0.005) {
    parts.push(`saturate(${Math.max(0, 1 + st.adj.saturation).toFixed(3)})`);
  }
  return parts.length ? parts.join(" ") : "none";
}

function renderComposition(img, st, targetCanvas, maxDim = 1100) {
  if (!img || !targetCanvas) return;
  const preset = FILTER_PRESETS.find((p) => p.id === st.filterId) || FILTER_PRESETS[0];
  const aspectObj = ASPECT_PRESETS.find((a) => a.id === st.aspectId) || ASPECT_PRESETS[0];

  const quarter = ((st.rotationTurns % 4) + 4) % 4;
  const rotW = quarter % 2 === 1 ? img.naturalHeight : img.naturalWidth;
  const rotH = quarter % 2 === 1 ? img.naturalWidth : img.naturalHeight;

  // Compute source crop region in rotated image coordinates for chosen aspect ratio
  let cropW = rotW;
  let cropH = rotH;
  if (aspectObj.ratio) {
    const srcRatio = rotW / rotH;
    if (srcRatio > aspectObj.ratio) {
      cropW = rotH * aspectObj.ratio;
    } else {
      cropH = rotW / aspectObj.ratio;
    }
  }

  const framePad = st.frame === "NONE" ? 0 : Math.round(Math.min(cropW, cropH) * 0.045);
  const bottomExtra = st.frame === "POLAROID_WHITE" ? Math.round(framePad * 2.4) : framePad;
  const totalW = cropW + framePad * 2;
  const totalH = cropH + framePad + bottomExtra;
  const scale = Math.min(1, maxDim / Math.max(totalW, totalH));

  const outW = Math.max(64, Math.round(totalW * scale));
  const outH = Math.max(64, Math.round(totalH * scale));
  const pad = Math.round(framePad * scale);
  const innerW = Math.max(32, outW - pad * 2);
  const innerH = Math.max(32, outH - pad - Math.round(bottomExtra * scale));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext("2d");
  ctx.clearRect(0, 0, outW, outH);

  // Frame background
  if (st.frame === "POLAROID_WHITE") {
    ctx.fillStyle = "#f8f9fa";
    ctx.fillRect(0, 0, outW, outH);
  } else if (st.frame === "CINEMA_DARK") {
    ctx.fillStyle = "#080b0e";
    ctx.fillRect(0, 0, outW, outH);
  } else if (st.frame === "NEON_BORDER") {
    const g = ctx.createLinearGradient(0, 0, outW, outH);
    g.addColorStop(0, "#00e676");
    g.addColorStop(0.5, "#00b0ff");
    g.addColorStop(1, "#e040fb");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, outW, outH);
  } else if (st.frame === "GOLD_CLASSIC") {
    const g = ctx.createLinearGradient(0, 0, outW, outH);
    g.addColorStop(0, "#d4af37");
    g.addColorStop(0.5, "#f8e27a");
    g.addColorStop(1, "#9b7a1f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, outW, outH);
  }

  // Draw base image into an offscreen buffer for blur/mosaic compositing
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = innerW;
  baseCanvas.height = innerH;
  const bCtx = baseCanvas.getContext("2d");

  const drawTransformedPhoto = (targetCtx, filterStr) => {
    targetCtx.save();
    targetCtx.filter = filterStr;
    targetCtx.translate(innerW / 2, innerH / 2);
    const sx = st.flipH ? -1 : 1;
    const sy = st.flipV ? -1 : 1;
    targetCtx.scale(sx, sy);
    const totalRad = ((quarter * 90) + st.straightenDeg) * (Math.PI / 180);
    targetCtx.rotate(totalRad);
    // Cover innerW x innerH nicely (scale up slightly when straightened to avoid corner gaps)
    const straightBoost = Math.abs(st.straightenDeg) > 0.1
      ? 1 + Math.sin(Math.abs(st.straightenDeg) * Math.PI / 180) * 1.4
      : 1;
    const drawScale = (Math.max(innerW / cropW, innerH / cropH)) * straightBoost;
    targetCtx.drawImage(
      img,
      (-img.naturalWidth * drawScale) / 2,
      (-img.naturalHeight * drawScale) / 2,
      img.naturalWidth * drawScale,
      img.naturalHeight * drawScale
    );
    targetCtx.restore();
  };

  const cssFilter = buildCssFilter(st, preset);
  drawTransformedPhoto(bCtx, cssFilter);

  // FX modes: Radial Bokeh or Color Pop B&W
  if (st.blurMode === "RADIAL_BOKEH" || st.blurMode === "COLOR_POP_BW") {
    const bgCanvas = document.createElement("canvas");
    bgCanvas.width = innerW;
    bgCanvas.height = innerH;
    const bgCtx = bgCanvas.getContext("2d");
    const fxFilter = st.blurMode === "COLOR_POP_BW"
      ? `${cssFilter === "none" ? "" : cssFilter + " "}grayscale(1) contrast(1.08)`.trim()
      : `${cssFilter === "none" ? "" : cssFilter + " "}blur(${Math.max(2, st.blurIntensity * 12).toFixed(1)}px)`.trim();
    drawTransformedPhoto(bgCtx, fxFilter);

    // Cut circular focus window in bg layer to reveal crisp center
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = innerW;
    maskCanvas.height = innerH;
    const mCtx = maskCanvas.getContext("2d");
    mCtx.drawImage(baseCanvas, 0, 0);
    mCtx.globalCompositeOperation = "destination-in";
    const r = Math.min(innerW, innerH) * 0.42;
    const rad = mCtx.createRadialGradient(innerW / 2, innerH / 2, r * 0.45, innerW / 2, innerH / 2, r * 1.2);
    rad.addColorStop(0, "rgba(0,0,0,1)");
    rad.addColorStop(1, "rgba(0,0,0,0)");
    mCtx.fillStyle = rad;
    mCtx.fillRect(0, 0, innerW, innerH);

    bCtx.drawImage(bgCanvas, 0, 0);
    bCtx.drawImage(maskCanvas, 0, 0);
  }

  // Filter tint + Warmth overlay
  const combinedWarm = Math.max(-1, Math.min(1, preset.warm + st.adj.warmth));
  if (Math.abs(combinedWarm) > 0.02) {
    bCtx.fillStyle = combinedWarm > 0
      ? `rgba(255, 150, 45, ${(combinedWarm * 0.24).toFixed(3)})`
      : `rgba(60, 145, 255, ${(Math.abs(combinedWarm) * 0.24).toFixed(3)})`;
    bCtx.fillRect(0, 0, innerW, innerH);
  }
  if (preset.tint) {
    bCtx.fillStyle = preset.tint;
    bCtx.fillRect(0, 0, innerW, innerH);
  }

  // Cinematic Fade
  const combinedFade = Math.max(0, Math.min(1, preset.fade + st.adj.fade));
  if (combinedFade > 0.01) {
    bCtx.fillStyle = `rgba(225, 222, 215, ${(combinedFade * 0.32).toFixed(3)})`;
    bCtx.fillRect(0, 0, innerW, innerH);
  }

  // Vignette
  const combinedVig = Math.max(0, Math.min(1, preset.vig + st.adj.vignette));
  if (combinedVig > 0.01) {
    const outerR = Math.hypot(innerW, innerH) * 0.56;
    const vGrad = bCtx.createRadialGradient(innerW / 2, innerH / 2, outerR * 0.38, innerW / 2, innerH / 2, outerR);
    vGrad.addColorStop(0, "rgba(0,0,0,0)");
    vGrad.addColorStop(1, `rgba(0,0,0,${(combinedVig * 0.72).toFixed(3)})`);
    bCtx.fillStyle = vGrad;
    bCtx.fillRect(0, 0, innerW, innerH);
  }

  // Film Grain
  if (st.adj.grain > 0.02) {
    const count = Math.round(innerW * innerH * 0.018 * st.adj.grain);
    const maxDots = Math.min(count, 16000);
    for (let i = 0; i < maxDots; i++) {
      const gx = Math.random() * innerW;
      const gy = Math.random() * innerH;
      const bright = Math.random() > 0.5;
      bCtx.fillStyle = bright ? `rgba(255,255,255,${(st.adj.grain * 0.14).toFixed(2)})` : `rgba(0,0,0,${(st.adj.grain * 0.14).toFixed(2)})`;
      bCtx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Create pixelated copy only if any mosaic stroke exists
  let mosaicCanvas = null;
  if (st.strokes.some((s) => s.mode === "MOSAIC_BLUR")) {
    const block = Math.max(10, Math.round(Math.min(innerW, innerH) / 28));
    const small = document.createElement("canvas");
    small.width = Math.max(4, Math.round(innerW / block));
    small.height = Math.max(4, Math.round(innerH / block));
    small.getContext("2d").drawImage(baseCanvas, 0, 0, small.width, small.height);
    mosaicCanvas = document.createElement("canvas");
    mosaicCanvas.width = innerW;
    mosaicCanvas.height = innerH;
    const mcCtx = mosaicCanvas.getContext("2d");
    mcCtx.imageSmoothingEnabled = false;
    mcCtx.drawImage(small, 0, 0, innerW, innerH);
  }

  // Draw strokes on a separate transparent layer so ERASER removes ink without punching through photo
  const drawLayer = document.createElement("canvas");
  drawLayer.width = innerW;
  drawLayer.height = innerH;
  const dCtx = drawLayer.getContext("2d");
  dCtx.lineCap = "round";
  dCtx.lineJoin = "round";

  for (const stroke of st.strokes) {
    if (!stroke.points || stroke.points.length < 1) continue;
    const lw = Math.max(2, stroke.width * Math.min(innerW, innerH));
    if (stroke.mode === "MOSAIC_BLUR" && mosaicCanvas) {
      dCtx.save();
      dCtx.globalCompositeOperation = "source-over";
      const pattern = dCtx.createPattern(mosaicCanvas, "no-repeat");
      dCtx.strokeStyle = pattern || "#888";
      dCtx.lineWidth = lw * 1.9;
      dCtx.beginPath();
      stroke.points.forEach((pt, idx) => {
        const x = pt.x * innerW;
        const y = pt.y * innerH;
        if (idx === 0) dCtx.moveTo(x, y);
        else dCtx.lineTo(x, y);
      });
      if (stroke.points.length === 1) {
        dCtx.lineTo(stroke.points[0].x * innerW + 0.1, stroke.points[0].y * innerH);
      }
      dCtx.stroke();
      dCtx.restore();
      continue;
    }

    dCtx.save();
    if (stroke.mode === "ERASER") {
      dCtx.globalCompositeOperation = "destination-out";
      dCtx.strokeStyle = "rgba(0,0,0,1)";
      dCtx.lineWidth = lw * 2;
    } else if (stroke.mode === "HIGHLIGHTER") {
      dCtx.globalCompositeOperation = "source-over";
      dCtx.globalAlpha = 0.42;
      dCtx.strokeStyle = stroke.color;
      dCtx.lineWidth = lw * 2.1;
    } else if (stroke.mode === "NEON") {
      dCtx.globalCompositeOperation = "source-over";
      dCtx.shadowColor = stroke.color;
      dCtx.shadowBlur = lw * 1.8;
      dCtx.strokeStyle = stroke.color;
      dCtx.lineWidth = lw;
    } else {
      dCtx.globalCompositeOperation = "source-over";
      dCtx.strokeStyle = stroke.color;
      dCtx.lineWidth = lw;
    }

    dCtx.beginPath();
    stroke.points.forEach((pt, idx) => {
      const x = pt.x * innerW;
      const y = pt.y * innerH;
      if (idx === 0) dCtx.moveTo(x, y);
      else dCtx.lineTo(x, y);
    });
    if (stroke.points.length === 1) {
      dCtx.lineTo(stroke.points[0].x * innerW + 0.1, stroke.points[0].y * innerH);
    }
    dCtx.stroke();
    dCtx.restore();
  }

  ctx.drawImage(baseCanvas, pad, pad);
  ctx.drawImage(drawLayer, pad, pad);

  // Text Layers
  for (const layer of st.textLayers) {
    ctx.save();
    const tx = pad + layer.x * innerW;
    const ty = pad + layer.y * innerH;
    const fontSize = Math.max(16, Math.round(Math.min(innerW, innerH) * 0.068 * (layer.scale || 1)));
    const family = layer.style === "SERIF" ? "Georgia, serif" : "'Cairo', 'Inter', sans-serif";
    ctx.font = `700 ${fontSize}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (layer.style === "PILL") {
      const metrics = ctx.measureText(layer.text);
      const tw = metrics.width + fontSize * 0.85;
      const th = fontSize * 1.55;
      const r = th * 0.35;
      ctx.fillStyle = layer.bg || "#00a884";
      ctx.beginPath();
      ctx.roundRect(tx - tw / 2, ty - th / 2, tw, th, r);
      ctx.fill();
      ctx.fillStyle = layer.color || "#ffffff";
      ctx.fillText(layer.text, tx, ty + 1);
    } else if (layer.style === "OUTLINE") {
      ctx.lineWidth = Math.max(3, fontSize * 0.14);
      ctx.strokeStyle = "#000000";
      ctx.strokeText(layer.text, tx, ty);
      ctx.fillStyle = layer.color || "#ffffff";
      ctx.fillText(layer.text, tx, ty);
    } else if (layer.style === "NEON") {
      ctx.shadowColor = layer.color || "#00e676";
      ctx.shadowBlur = fontSize * 0.45;
      ctx.fillStyle = layer.color || "#00e676";
      ctx.fillText(layer.text, tx, ty);
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 8;
      ctx.fillStyle = layer.color || "#ffffff";
      ctx.fillText(layer.text, tx, ty);
    }
    ctx.restore();
  }
}

export function openPhotoStudioModal({ isEn = false, initialFile = null, onSendFile }) {
  let img = null;
  let st = createDefaultState();
  let activeStroke = null;
  let draggingTextIdx = -1;
  let renderQueued = false;

  const canvas = el("canvas", { class: "studio-canvas" });
  const fileInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  const emptyPrompt = el("div", { class: "studio-empty" },
    svgIcon("image", { size: 36 }),
    el("div", {
      style: { fontWeight: "700", fontSize: "14px" },
      text: isEn ? "Pick a photo to edit in Photo Studio" : "اختر صورة للتعديل في استوديو الصور"
    }),
    el("button", {
      type: "button",
      class: "btn btn-primary btn-xs",
      text: isEn ? "Choose Photo" : "اختيار صورة",
      onclick: () => fileInput.click()
    })
  );

  const canvasWrap = el("div", { class: "studio-canvas-wrap" }, emptyPrompt, canvas);
  const tabsRow = el("div", { class: "studio-tabs" });
  const panel = el("div", { class: "studio-panel" });

  const scheduleRender = () => {
    if (!img || renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderComposition(img, st, canvas, 900);
    });
  };

  const applyFile = async (file) => {
    if (!file) return;
    try {
      img = await loadImageFromFile(file);
      st = createDefaultState();
      emptyPrompt.classList.add("hidden");
      canvas.classList.remove("hidden");
      scheduleRender();
      renderPanel();
      sendBtn.disabled = false;
      downloadBtn.disabled = false;
      resetBtn.disabled = false;
    } catch {
      showToast(isEn ? "Could not load image." : "تعذر تحميل الصورة.");
    }
  };

  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    fileInput.value = "";
    if (f) applyFile(f);
  });

  // Pointer drawing / text dragging on canvas
  const getNormPt = (e) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!img) return;
    const pt = getNormPt(e);
    if (st.tab === "DRAW") {
      canvas.setPointerCapture(e.pointerId);
      activeStroke = {
        mode: st.brushMode,
        color: st.brushColor,
        width: st.brushWidth,
        points: [pt]
      };
      st.strokes.push(activeStroke);
      scheduleRender();
    } else if (st.tab === "TEXT" && st.textLayers.length > 0) {
      let closest = -1;
      let bestDist = 0.16;
      st.textLayers.forEach((l, i) => {
        const d = Math.hypot(l.x - pt.x, l.y - pt.y);
        if (d < bestDist) {
          bestDist = d;
          closest = i;
        }
      });
      if (closest >= 0) {
        draggingTextIdx = closest;
        canvas.setPointerCapture(e.pointerId);
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!img) return;
    if (activeStroke) {
      activeStroke.points.push(getNormPt(e));
      scheduleRender();
    } else if (draggingTextIdx >= 0) {
      const pt = getNormPt(e);
      st.textLayers[draggingTextIdx].x = pt.x;
      st.textLayers[draggingTextIdx].y = pt.y;
      scheduleRender();
    }
  });

  const endPointer = () => {
    activeStroke = null;
    draggingTextIdx = -1;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  const makeSlider = (label, value, min, max, step, onInput, formatVal) => {
    const valSpan = el("span", { class: "studio-slider-val", text: formatVal ? formatVal(value) : String(Math.round(value * 100)) });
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
      valSpan.textContent = formatVal ? formatVal(v) : String(Math.round(v * 100));
      onInput(v);
      scheduleRender();
    });
    return el("div", { class: "studio-slider-row" },
      el("span", { class: "studio-slider-label", text: label }),
      input,
      valSpan
    );
  };

  const renderPanel = () => {
    clear(panel);
    const tabs = [
      { id: "FILTERS", ar: "فلاتر", en: "Filters" },
      { id: "ADJUST", ar: "تعديلات", en: "Adjust" },
      { id: "CROP", ar: "قص وتدوير", en: "Crop" },
      { id: "DRAW", ar: "رسم وطمس", en: "Draw" },
      { id: "TEXT", ar: "نصوص", en: "Text" },
      { id: "FX", ar: "تركيز وإطار", en: "FX & Frame" }
    ];
    clear(tabsRow);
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

    canvas.style.cursor = st.tab === "DRAW" ? "crosshair" : st.tab === "TEXT" ? "move" : "default";

    if (st.tab === "FILTERS") {
      const grid = el("div", { class: "studio-preset-grid" });
      for (const preset of FILTER_PRESETS) {
        grid.appendChild(el("button", {
          type: "button",
          class: `chip${st.filterId === preset.id ? " active" : ""}`,
          text: isEn ? preset.en : preset.ar,
          onclick: () => {
            st.filterId = preset.id;
            scheduleRender();
            renderPanel();
          }
        }));
      }
      panel.appendChild(grid);
      return;
    }

    if (st.tab === "ADJUST") {
      const defs = [
        ["brightness", isEn ? "Brightness" : "السطوع", -1, 1],
        ["contrast", isEn ? "Contrast" : "التباين", -1, 1],
        ["saturation", isEn ? "Saturation" : "التشبع", -1, 1],
        ["warmth", isEn ? "Warmth" : "الدفء", -1, 1],
        ["fade", isEn ? "Fade" : "البهتان", 0, 1],
        ["vignette", isEn ? "Vignette" : "تعتيم الحواف", 0, 1],
        ["grain", isEn ? "Film Grain" : "تحبيب الفيلم", 0, 1]
      ];
      for (const [key, label, min, max] of defs) {
        panel.appendChild(makeSlider(label, st.adj[key], min, max, 0.02, (v) => {
          st.adj[key] = v;
        }));
      }
      return;
    }

    if (st.tab === "CROP") {
      const ratios = el("div", { class: "studio-chip-row" });
      for (const a of ASPECT_PRESETS) {
        ratios.appendChild(el("button", {
          type: "button",
          class: `chip${st.aspectId === a.id ? " active" : ""}`,
          text: isEn ? a.en : a.ar,
          onclick: () => {
            st.aspectId = a.id;
            scheduleRender();
            renderPanel();
          }
        }));
      }
      const actions = el("div", { class: "studio-chip-row" },
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-xs",
          onclick: () => {
            st.rotationTurns = (st.rotationTurns + 1) % 4;
            scheduleRender();
          }
        }, svgIcon("rotateCw", { size: 15 }), el("span", { text: isEn ? "Rotate 90°" : "تدوير 90°" })),
        el("button", {
          type: "button",
          class: `btn ${st.flipH ? "btn-primary" : "btn-secondary"} btn-xs`,
          text: isEn ? "Flip H" : "قلب أفقي",
          onclick: () => {
            st.flipH = !st.flipH;
            scheduleRender();
            renderPanel();
          }
        }),
        el("button", {
          type: "button",
          class: `btn ${st.flipV ? "btn-primary" : "btn-secondary"} btn-xs`,
          text: isEn ? "Flip V" : "قلب رأسي",
          onclick: () => {
            st.flipV = !st.flipV;
            scheduleRender();
            renderPanel();
          }
        })
      );
      panel.appendChild(ratios);
      panel.appendChild(actions);
      panel.appendChild(makeSlider(
        isEn ? "Straighten" : "استقامة",
        st.straightenDeg, -25, 25, 0.5,
        (v) => { st.straightenDeg = v; },
        (v) => `${v.toFixed(1)}°`
      ));
      return;
    }

    if (st.tab === "DRAW") {
      const modes = el("div", { class: "studio-chip-row" });
      for (const m of BRUSH_MODES) {
        modes.appendChild(el("button", {
          type: "button",
          class: `chip${st.brushMode === m.id ? " active" : ""}`,
          text: isEn ? m.en : m.ar,
          onclick: () => {
            st.brushMode = m.id;
            renderPanel();
          }
        }));
      }
      const swatches = el("div", { class: "studio-swatch-row" });
      for (const hex of SWATCHES) {
        swatches.appendChild(el("button", {
          type: "button",
          class: `studio-swatch${st.brushColor === hex ? " active" : ""}`,
          style: { background: hex },
          "aria-label": hex,
          onclick: () => {
            st.brushColor = hex;
            renderPanel();
          }
        }));
      }
      const undoRow = el("div", { class: "studio-chip-row" },
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-xs",
          disabled: st.strokes.length === 0,
          onclick: () => {
            st.strokes.pop();
            scheduleRender();
            renderPanel();
          }
        }, svgIcon("undo", { size: 15 }), el("span", { text: isEn ? "Undo" : "تراجع" })),
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-xs",
          disabled: st.strokes.length === 0,
          onclick: () => {
            st.strokes = [];
            scheduleRender();
            renderPanel();
          }
        }, el("span", { text: isEn ? "Clear Strokes" : "مسح الرسم" }))
      );
      panel.appendChild(modes);
      if (st.brushMode !== "MOSAIC_BLUR" && st.brushMode !== "ERASER") {
        panel.appendChild(swatches);
      }
      panel.appendChild(makeSlider(
        isEn ? "Brush Size" : "حجم الفرشاة",
        st.brushWidth, 0.006, 0.05, 0.002,
        (v) => { st.brushWidth = v; },
        (v) => `${Math.round(v * 1000)}`
      ));
      panel.appendChild(undoRow);
      return;
    }

    if (st.tab === "TEXT") {
      const txtInput = el("input", {
        type: "text",
        class: "input",
        placeholder: isEn ? "Type text to place on image..." : "اكتب نصاً لإضافته على الصورة..."
      });
      const styleRow = el("div", { class: "studio-chip-row" });
      for (const ts of TEXT_STYLES) {
        styleRow.appendChild(el("button", {
          type: "button",
          class: `chip${st.textStyle === ts.id ? " active" : ""}`,
          text: isEn ? ts.en : ts.ar,
          onclick: () => {
            st.textStyle = ts.id;
            renderPanel();
          }
        }));
      }
      const swatches = el("div", { class: "studio-swatch-row" });
      for (const hex of SWATCHES) {
        swatches.appendChild(el("button", {
          type: "button",
          class: `studio-swatch${st.textColor === hex ? " active" : ""}`,
          style: { background: hex },
          "aria-label": hex,
          onclick: () => {
            st.textColor = hex;
            renderPanel();
          }
        }));
      }
      const addRow = el("div", { class: "studio-chip-row" },
        el("button", {
          type: "button",
          class: "btn btn-primary btn-xs",
          text: isEn ? "Add Text" : "إضافة نص",
          onclick: () => {
            const val = txtInput.value.trim();
            if (!val) return;
            st.textLayers.push({
              text: val,
              x: 0.5,
              y: Math.max(0.2, Math.min(0.8, 0.5 + (st.textLayers.length % 3) * 0.1 - 0.1)),
              scale: 1,
              color: st.textColor,
              bg: "#00a884",
              style: st.textStyle
            });
            txtInput.value = "";
            scheduleRender();
            renderPanel();
          }
        }),
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-xs",
          disabled: st.textLayers.length === 0,
          text: isEn ? "Remove Last" : "حذف الأخير",
          onclick: () => {
            st.textLayers.pop();
            scheduleRender();
            renderPanel();
          }
        })
      );
      panel.appendChild(txtInput);
      panel.appendChild(styleRow);
      panel.appendChild(swatches);
      panel.appendChild(addRow);
      panel.appendChild(el("div", {
        class: "prod-card-meta",
        text: isEn ? "Tip: drag any text directly on the photo to reposition it." : "تلميح: اسحب أي نص مباشرة فوق الصورة لتغيير مكانه."
      }));
      return;
    }

    if (st.tab === "FX") {
      const blurRow = el("div", { class: "studio-chip-row" });
      for (const bm of BLUR_MODES) {
        blurRow.appendChild(el("button", {
          type: "button",
          class: `chip${st.blurMode === bm.id ? " active" : ""}`,
          text: isEn ? bm.en : bm.ar,
          onclick: () => {
            st.blurMode = bm.id;
            scheduleRender();
            renderPanel();
          }
        }));
      }
      panel.appendChild(el("div", { class: "section-label", text: isEn ? "Focus / Blur Mode" : "وضع التركيز والعزل" }));
      panel.appendChild(blurRow);
      if (st.blurMode === "RADIAL_BOKEH") {
        panel.appendChild(makeSlider(
          isEn ? "Blur Strength" : "شدة العزل",
          st.blurIntensity, 0.1, 1, 0.05,
          (v) => { st.blurIntensity = v; }
        ));
      }
      panel.appendChild(el("div", { class: "section-label", text: isEn ? "Frame Style" : "الإطار" }));
      const frameRow = el("div", { class: "studio-chip-row" });
      for (const fr of FRAME_STYLES) {
        frameRow.appendChild(el("button", {
          type: "button",
          class: `chip${st.frame === fr.id ? " active" : ""}`,
          text: isEn ? fr.en : fr.ar,
          onclick: () => {
            st.frame = fr.id;
            scheduleRender();
            renderPanel();
          }
        }));
      }
      panel.appendChild(frameRow);
    }
  };

  const exportJpegBlob = () => new Promise((resolve) => {
    const out = document.createElement("canvas");
    renderComposition(img, st, out, 1440);
    out.toBlob((blob) => resolve(blob), "image/jpeg", 0.88);
  });

  const pickOtherBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: () => fileInput.click()
  }, svgIcon("upload", { size: 15 }), el("span", { text: isEn ? "Change" : "تغيير" }));

  const resetBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    disabled: true,
    text: isEn ? "Reset" : "إعادة ضبط",
    onclick: () => {
      st = createDefaultState();
      scheduleRender();
      renderPanel();
    }
  });

  const downloadBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    disabled: true,
    onclick: async () => {
      if (!img) return;
      const blob = await exportJpegBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `novachat-studio-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(isEn ? "Edited photo saved." : "تم حفظ الصورة المعدّلة.");
    }
  }, svgIcon("download", { size: 15 }), el("span", { text: isEn ? "Save" : "حفظ" }));

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    disabled: true,
    onclick: async () => {
      if (!img) return;
      sendBtn.disabled = true;
      try {
        const blob = await exportJpegBlob();
        if (!blob) throw new Error("EXPORT_FAILED");
        const file = new File([blob], `studio-${Date.now()}.jpg`, { type: "image/jpeg" });
        closeModal();
        await onSendFile?.(file);
      } catch {
        showToast(isEn ? "Failed to export photo." : "فشل تصدير الصورة.");
        sendBtn.disabled = false;
      }
    }
  }, svgIcon("send", { size: 15 }), el("span", { text: isEn ? "Send to Chat" : "إرسال للدردشة" }));

  canvas.classList.add("hidden");
  renderPanel();

  openModal({
    title: isEn ? "Photo Studio" : "استوديو الصور",
    wide: true,
    bodyNodes: [fileInput, canvasWrap, tabsRow, panel],
    footerNodes: [pickOtherBtn, resetBtn, downloadBtn, sendBtn]
  });

  if (initialFile) applyFile(initialFile);
}
