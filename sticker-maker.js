/**
 * NovaChat Web — Custom Sticker Studio (Batch 4, v12)
 * Zero innerHTML/XSS. Mirrors Android StickerMakerSheet.kt + StickerStorage.kt:
 *  - 512x512 die-cut PNG/WebP canvas renderer with checkerboard transparency stage
 *  - Photo mode OR Emoji Card mode (plus exact 6 Android starter presets)
 *  - All 5 die-cut shapes: ROUNDED, CIRCLE, HEART, STAR, BADGE
 *  - Custom border width/color, background tint, outlined caption
 *  - Real-time Cloud Stickers sync with Firestore users/{uid}/stickers/
 */
import { el, clear, svgIcon, openModal, closeModal, safeImageSrc, showToast } from "./ui-helpers.js";
import { subscribeCloudStickers, uploadCloudSticker, deleteCloudSticker } from "./firebase-service.js";

const STICKER_SIZE = 512;

const SHAPES = [
  { id: "ROUNDED", ar: "دائري ناعم", en: "Rounded" },
  { id: "CIRCLE", ar: "دائرة", en: "Circle" },
  { id: "HEART", ar: "قلب", en: "Heart" },
  { id: "STAR", ar: "نجمة", en: "Star" },
  { id: "BADGE", ar: "شارة", en: "Badge" }
];

const STARTER_PRESETS = [
  { id: "starter_hi", emoji: "👋", ar: "أهلاً!", en: "Hi!", bg: "#00a884" },
  { id: "starter_fire", emoji: "🔥", ar: "رهيب!", en: "Fire!", bg: "#e65100" },
  { id: "starter_love", emoji: "❤️", ar: "شكراً", en: "Thanks", bg: "#e91e63" },
  { id: "starter_laugh", emoji: "😂", ar: "هههه", en: "Haha", bg: "#f9a825" },
  { id: "starter_ok", emoji: "✅", ar: "تم!", en: "Done!", bg: "#2e7d32" },
  { id: "starter_star", emoji: "🌟", ar: "مبدع", en: "Star!", bg: "#5e35b1" }
];

const QUICK_EMOJIS = ["😎", "🔥", "❤️", "😂", "🤩", "👏", "🙌", "💪", "✨", "🎉", "🙏", "👌"];
const BORDER_COLORS = ["#ffffff", "#111b21", "#00a884", "#ffd740", "#ff5252", "#40c4ff"];
const BG_TINTS = ["#00a884", "#128c7e", "#e65100", "#e91e63", "#5e35b1", "#1d4ed8", "#111b21"];

function traceShapePath(ctx, shape, x, y, w, h) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) / 2;
  ctx.beginPath();
  if (shape === "CIRCLE") {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  } else if (shape === "HEART") {
    const topY = y + h * 0.28;
    ctx.moveTo(cx, y + h - h * 0.06);
    ctx.bezierCurveTo(x - w * 0.04, cy + h * 0.14, x + w * 0.02, y, cx - w * 0.24, y + h * 0.08);
    ctx.bezierCurveTo(cx - w * 0.1, y + h * 0.12, cx, topY, cx, topY);
    ctx.bezierCurveTo(cx, topY, cx + w * 0.1, y + h * 0.12, cx + w * 0.24, y + h * 0.08);
    ctx.bezierCurveTo(x + w - w * 0.02, y, x + w + w * 0.04, cy + h * 0.14, cx, y + h - h * 0.06);
  } else if (shape === "STAR") {
    const pts = 5;
    const outerR = r;
    const innerR = r * 0.48;
    for (let i = 0; i < pts * 2; i++) {
      const ang = ((i * 180) / pts - 90) * (Math.PI / 180);
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = cx + rad * Math.cos(ang);
      const py = cy + rad * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (shape === "BADGE") {
    const scallops = 12;
    const outerR = r;
    const innerR = r * 0.88;
    for (let i = 0; i < scallops * 2; i++) {
      const ang = ((i * 180) / scallops - 90) * (Math.PI / 180);
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = cx + rad * Math.cos(ang);
      const py = cy + rad * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    const cr = r * 0.28;
    ctx.roundRect(x, y, w, h, cr);
  }
  ctx.closePath();
}

function renderStickerToCanvas(canvas, st) {
  const size = STICKER_SIZE;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  const borderPx = Math.max(0, Math.min(32, st.borderWidth));
  const inset = borderPx + 14;
  const rw = size - inset * 2;
  const rh = size - inset * 2;

  // Die-cut shadow & outline
  if (borderPx > 0) {
    ctx.save();
    ctx.translate(0, 4);
    traceShapePath(ctx, st.shape, inset, inset, rw, rh);
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = borderPx * 2 + 4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();

    traceShapePath(ctx, st.shape, inset, inset, rw, rh);
    ctx.strokeStyle = st.borderColor;
    ctx.lineWidth = borderPx * 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.fillStyle = st.borderColor;
    ctx.fill();
  }

  // Clipped content
  ctx.save();
  traceShapePath(ctx, st.shape, inset, inset, rw, rh);
  ctx.clip();
  if (st.usePhoto && st.photoImg) {
    const img = st.photoImg;
    const scale = Math.max(rw / img.naturalWidth, rh / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, size / 2 - dw / 2, size / 2 - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = st.bgTint;
    ctx.fillRect(0, 0, size, size);
    const hasCap = Boolean(st.caption.trim());
    ctx.font = `${hasCap ? 185 : 225}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(st.emoji || "✨", size / 2, hasCap ? size * 0.43 : size * 0.52);
  }
  ctx.restore();

  // Outlined bold caption
  const cleanCap = st.caption.trim().slice(0, 28);
  if (cleanCap) {
    const fontSize = cleanCap.length <= 8 ? 58 : cleanCap.length <= 16 ? 44 : 36;
    const ty = inset + rh - 38;
    ctx.save();
    ctx.font = `800 ${fontSize}px 'Cairo', 'Inter', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 12;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(17,27,33,0.9)";
    ctx.strokeText(cleanCap, size / 2, ty);
    ctx.fillStyle = st.captionColor;
    ctx.fillText(cleanCap, size / 2, ty);
    ctx.restore();
  }
}

function exportStickerBase64(canvas) {
  for (const q of [0.88, 0.75, 0.62]) {
    const url = canvas.toDataURL("image/webp", q);
    if (url.startsWith("data:image/webp")) {
      const raw = url.slice(url.indexOf(",") + 1);
      if (raw.length <= 320000 || q === 0.62) return raw;
    }
  }
  const pngUrl = canvas.toDataURL("image/png");
  return pngUrl.slice(pngUrl.indexOf(",") + 1);
}

export function openStickerMakerModal({ isEn = false, myProfile, initialFile = null, onSendSticker }) {
  const uid = myProfile?.userId || "";
  let activeTab = "CREATE";
  let unsubStickers = null;
  let cloudStickers = [];

  const st = {
    usePhoto: false,
    photoImg: null,
    emoji: "😎",
    shape: "BADGE",
    borderWidth: 16,
    borderColor: "#ffffff",
    bgTint: "#00a884",
    caption: "",
    captionColor: "#ffffff"
  };

  const previewCanvas = el("canvas", { class: "sticker-preview-canvas" });
  const stage = el("div", { class: "sticker-checker-stage" }, previewCanvas);
  const fileInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  const tabsRow = el("div", { class: "studio-tabs" });
  const bodySlot = el("div", { class: "studio-panel" });

  const redraw = () => renderStickerToCanvas(previewCanvas, st);

  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    fileInput.value = "";
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      st.photoImg = img;
      st.usePhoto = true;
      redraw();
      renderView();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast(isEn ? "Could not load photo." : "تعذر تحميل الصورة.");
    };
    img.src = url;
  });

  const saveStickerToCloud = async (andSend = false) => {
    const b64 = exportStickerBase64(previewCanvas);
    if (!b64) return;
    const label = st.caption.trim() || (st.usePhoto ? (isEn ? "Photo Sticker" : "ملصق صورة") : st.emoji);
    const id = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    saveBtn.disabled = true;
    sendBtn.disabled = true;
    try {
      if (uid) {
        await uploadCloudSticker(uid, id, label, b64);
      }
      if (andSend) {
        cleanup();
        closeModal();
        await onSendSticker?.(b64, label);
      } else {
        showToast(isEn ? "Sticker saved to your cloud pack!" : "تم حفظ الملصق في مجموعتك السحابية!");
        activeTab = "PACK";
        renderView();
      }
    } catch {
      showToast(isEn ? "Could not save sticker." : "تعذر حفظ الملصق.");
    } finally {
      saveBtn.disabled = false;
      sendBtn.disabled = false;
    }
  };

  const renderView = () => {
    clear(tabsRow);
    const tabs = [
      { id: "CREATE", ar: "صنع ملصق", en: "Create" },
      { id: "PACK", ar: `ملصقاتي (${cloudStickers.length})`, en: `My Pack (${cloudStickers.length})` }
    ];
    for (const tb of tabs) {
      tabsRow.appendChild(el("button", {
        type: "button",
        class: `chip${activeTab === tb.id ? " active" : ""}`,
        text: isEn ? tb.en : tb.ar,
        onclick: () => {
          activeTab = tb.id;
          renderView();
        }
      }));
    }

    clear(bodySlot);
    stage.classList.toggle("hidden", activeTab !== "CREATE");
    saveBtn.classList.toggle("hidden", activeTab !== "CREATE");
    sendBtn.classList.toggle("hidden", activeTab !== "CREATE");
    dlBtn.classList.toggle("hidden", activeTab !== "CREATE");

    if (activeTab === "PACK") {
      if (!cloudStickers.length) {
        bodySlot.appendChild(el("div", {
          class: "info-box",
          text: isEn
            ? "No saved cloud stickers yet. Create one in the Create tab and it will sync with Android."
            : "لا توجد ملصقات محفوظة بعد. اصنع أول ملصق وسيُزامَن تلقائياً مع تطبيق أندرويد."
        }));
        return;
      }
      const grid = el("div", { class: "sticker-pack-grid" });
      for (const item of cloudStickers) {
        const src = safeImageSrc(item.imageBase64);
        if (!src) continue;
        const card = el("div", { class: "sticker-pack-card" },
          el("button", {
            type: "button",
            class: "sticker-send-tile",
            title: isEn ? "Send sticker" : "إرسال الملصق",
            onclick: async () => {
              cleanup();
              closeModal();
              await onSendSticker?.(item.imageBase64, item.label || "sticker");
            }
          }, el("img", { src, alt: item.label || "Sticker" })),
          el("div", { class: "sticker-pack-meta" },
            el("span", { text: String(item.label || "").slice(0, 14) }),
            el("button", {
              type: "button",
              class: "sticker-del-btn",
              "aria-label": isEn ? "Delete" : "حذف",
              onclick: async () => {
                try {
                  await deleteCloudSticker(uid, item.id);
                } catch {
                  showToast(isEn ? "Delete failed." : "فشل الحذف.");
                }
              }
            }, svgIcon("trash", { size: 14 }))
          )
        );
        grid.appendChild(card);
      }
      bodySlot.appendChild(grid);
      return;
    }

    // Source bar
    bodySlot.appendChild(el("div", { class: "studio-chip-row" },
      el("button", {
        type: "button",
        class: "btn btn-secondary btn-xs",
        onclick: () => fileInput.click()
      }, svgIcon("image", { size: 15 }), el("span", { text: st.photoImg ? (isEn ? "Change Photo" : "تغيير الصورة") : (isEn ? "Pick Photo" : "اختر صورة") })),
      el("button", {
        type: "button",
        class: `chip${!st.usePhoto ? " active" : ""}`,
        text: isEn ? "Emoji Card" : "ملصق إيموجي",
        onclick: () => {
          st.usePhoto = false;
          redraw();
          renderView();
        }
      })
    ));

    // Starter presets
    bodySlot.appendChild(el("div", { class: "section-label", text: isEn ? "Quick Presets" : "قوالب جاهزة" }));
    const presetRow = el("div", { class: "studio-chip-row" });
    for (const p of STARTER_PRESETS) {
      presetRow.appendChild(el("button", {
        type: "button",
        class: "chip",
        text: `${p.emoji} ${isEn ? p.en : p.ar}`,
        onclick: () => {
          st.usePhoto = false;
          st.emoji = p.emoji;
          st.caption = isEn ? p.en : p.ar;
          st.bgTint = p.bg;
          st.shape = "BADGE";
          capInput.value = st.caption;
          redraw();
          renderView();
        }
      }));
    }
    bodySlot.appendChild(presetRow);

    // Die-cut shape selector
    bodySlot.appendChild(el("div", { class: "section-label", text: isEn ? "Shape" : "شكل القص" }));
    const shapeRow = el("div", { class: "studio-chip-row" });
    for (const sh of SHAPES) {
      shapeRow.appendChild(el("button", {
        type: "button",
        class: `chip${st.shape === sh.id ? " active" : ""}`,
        text: isEn ? sh.en : sh.ar,
        onclick: () => {
          st.shape = sh.id;
          redraw();
          renderView();
        }
      }));
    }
    bodySlot.appendChild(shapeRow);

    if (!st.usePhoto) {
      const emRow = el("div", { class: "studio-chip-row" });
      for (const em of QUICK_EMOJIS) {
        emRow.appendChild(el("button", {
          type: "button",
          class: `emoji-cell${st.emoji === em ? " active-emoji" : ""}`,
          text: em,
          onclick: () => {
            st.emoji = em;
            redraw();
            renderView();
          }
        }));
      }
      bodySlot.appendChild(emRow);

      const bgRow = el("div", { class: "studio-swatch-row" });
      for (const hex of BG_TINTS) {
        bgRow.appendChild(el("button", {
          type: "button",
          class: `studio-swatch${st.bgTint === hex ? " active" : ""}`,
          style: { background: hex },
          "aria-label": hex,
          onclick: () => {
            st.bgTint = hex;
            redraw();
            renderView();
          }
        }));
      }
      bodySlot.appendChild(bgRow);
    }

    // Border width & color
    const borderVal = el("span", { class: "studio-slider-val", text: `${Math.round(st.borderWidth)}px` });
    const borderRange = el("input", { type: "range", min: "0", max: "30", step: "2", value: String(st.borderWidth), class: "studio-range" });
    borderRange.addEventListener("input", () => {
      st.borderWidth = Number(borderRange.value);
      borderVal.textContent = `${st.borderWidth}px`;
      redraw();
    });
    bodySlot.appendChild(el("div", { class: "studio-slider-row" },
      el("span", { class: "studio-slider-label", text: isEn ? "Outline Width" : "سمك الإطار" }),
      borderRange,
      borderVal
    ));

    const borderColors = el("div", { class: "studio-swatch-row" });
    for (const hex of BORDER_COLORS) {
      borderColors.appendChild(el("button", {
        type: "button",
        class: `studio-swatch${st.borderColor === hex ? " active" : ""}`,
        style: { background: hex },
        "aria-label": hex,
        onclick: () => {
          st.borderColor = hex;
          redraw();
          renderView();
        }
      }));
    }
    bodySlot.appendChild(borderColors);

    bodySlot.appendChild(capInput);
  };

  const capInput = el("input", {
    type: "text",
    class: "input",
    maxlength: "28",
    placeholder: isEn ? "Optional caption on sticker..." : "نص اختياري على الملصق..."
  });
  capInput.addEventListener("input", () => {
    st.caption = capInput.value;
    redraw();
  });

  const dlBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: () => {
      const url = previewCanvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `novachat-sticker-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(isEn ? "Sticker PNG saved." : "تم حفظ الملصق PNG.");
    }
  }, svgIcon("download", { size: 15 }), el("span", { text: "PNG" }));

  const saveBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    onclick: () => saveStickerToCloud(false)
  }, svgIcon("bookmark", { size: 15 }), el("span", { text: isEn ? "Save Pack" : "حفظ للمجموعة" }));

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-xs",
    onclick: () => saveStickerToCloud(true)
  }, svgIcon("send", { size: 15 }), el("span", { text: isEn ? "Save & Send" : "حفظ وإرسال" }));

  const cleanup = () => {
    unsubStickers?.();
    unsubStickers = null;
  };

  redraw();
  renderView();

  openModal({
    title: isEn ? "Sticker Studio" : "استوديو الملصقات",
    wide: true,
    bodyNodes: [fileInput, tabsRow, stage, bodySlot],
    footerNodes: [dlBtn, saveBtn, sendBtn]
  });

  if (initialFile) {
    const url = URL.createObjectURL(initialFile);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      st.photoImg = img;
      st.usePhoto = true;
      redraw();
      renderView();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }

  if (uid) {
    unsubStickers = subscribeCloudStickers(uid, (items) => {
      cloudStickers = items;
      renderView();
    });
  }

  const overlay = document.getElementById("modal-overlay");
  const closeBtn = document.getElementById("modal-close-btn");
  const onOutside = (e) => {
    if (e.target === overlay) {
      cleanup();
      overlay.removeEventListener("click", onOutside);
    }
  };
  overlay?.addEventListener("click", onOutside);
  closeBtn?.addEventListener("click", cleanup, { once: true });
}
