/**
 * NovaChat Web — Batch 1 Android Parity Modules
 * Zero innerHTML/XSS. Mirrors:
 *  - LiveAiBalanceBar.kt
 *  - ChatInputBar.kt (Emoji Picker, AttachmentBottomSheet, Camera Capture)
 *  - ChatDetailScreen.kt (Disappearing Timer, Starred/Important, In-Chat Search, Message Info, TXT Export)
 */
import { el, svgIcon, openModal, closeModal, formatTime, showToast } from "./ui-helpers.js";

const EMOJI_CATEGORIES = [
  {
    id: "faces",
    icon: "😀",
    ar: "الوجوه",
    en: "Faces",
    items: ["😀", "😃", "😄", "😁", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤩", "🥳", "🤔", "🤗", "😴", "😭", "😢", "😡", "🤯", "🥺", "🙏", "🤝", "👏", "🙌", "💪"]
  },
  {
    id: "hearts",
    icon: "❤️",
    ar: "القلوب",
    en: "Hearts",
    items: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🤍", "🖤", "💖", "💗", "💓", "💞", "🔥", "✨", "🌟", "⭐", "🎉", "🎊", "💯", "✅", "👍", "👎", "👌", "✌️", "🤙", "👀", "💎", "🚀", "⚡", "🎯"]
  },
  {
    id: "daily",
    icon: "☕",
    ar: "يومي",
    en: "Daily",
    items: ["☀️", "🌙", "🌸", "🌹", "🌿", "🍀", "☕", "🍵", "🍕", "🍔", "🍰", "🍎", "🏆", "📚", "💻", "📱", "🎧", "🎵", "📸", "🎬", "📌", "🗓️", "⏰", "💡", "🔒", "🛡️", "🌍", "✈️", "🕌", "🤲"]
  }
];

export function buildLiveAiBalanceBarEl({ quota, expanded, compact = false, isEn = false, onToggle }) {
  if (!quota) return el("div", { class: "hidden" });
  const ratio = quota.combinedLimit > 0 ? Math.max(0, Math.min(1, quota.combinedRemaining / quota.combinedLimit)) : 1;
  const pct = Math.round(ratio * 100);
  const low = ratio <= 0.2;
  const mid = ratio > 0.2 && ratio <= 0.5;
  const barTone = low ? "danger" : mid ? "warning" : "ok";
  const photoDepleted = quota.remainingMedia <= 0;

  const root = el("div", { class: `live-ai-bar${compact ? " compact" : ""}` });
  const header = el("button", {
    type: "button",
    class: "live-ai-bar-header",
    onclick: onToggle
  },
  el("span", { class: "live-ai-left" },
    svgIcon("sparkles", { size: compact ? 13 : 15 }),
    el("span", {
      class: "live-ai-title",
      text: isEn
        ? `Today's AI Balance: ${quota.combinedRemaining}/${quota.combinedLimit}`
        : `رصيدك اليوم: ${quota.combinedRemaining}/${quota.combinedLimit}`
    }),
    quota.isPremium ? el("span", { class: "live-ai-pro", text: "PRO" }) : null
  ),
  el("span", { class: "live-ai-right" },
    el("span", {
      class: `live-ai-photo-pill${photoDepleted ? " depleted" : ""}`,
      title: isEn ? "Separate daily photo analysis quota" : "رصيد تحليل الصور منفصل عن الشريط الموحّد",
      text: `📷 ${quota.remainingMedia}/${quota.dailyMediaLimit}`
    }),
    svgIcon(expanded ? "chevronUp" : "chevronDown", { size: 15 })
  ));

  const track = el("div", { class: "live-ai-track" },
    el("div", { class: `live-ai-fill ${barTone}`, style: { width: `${pct}%` } })
  );

  root.appendChild(header);
  root.appendChild(track);

  if (expanded) {
    const chips = [
      [isEn ? `💬 Chat ${quota.remainingRequests}/${quota.dailyRequestLimit}` : `💬 الدردشة ${quota.remainingRequests}/${quota.dailyRequestLimit}`, quota.remainingRequests <= 0, false],
      [isEn ? `🔊 Voice ${quota.remainingVoiceExtract}/${quota.dailyVoiceExtractLimit}` : `🔊 استخراج الصوت ${quota.remainingVoiceExtract}/${quota.dailyVoiceExtractLimit}`, quota.remainingVoiceExtract <= 0, false],
      [isEn ? `📌 Summary ${quota.remainingSummaries}/${quota.dailySummaryLimit}` : `📌 التلخيص ${quota.remainingSummaries}/${quota.dailySummaryLimit}`, quota.remainingSummaries <= 0, false],
      [isEn ? `🌐 Translate ${quota.remainingTranslations}/${quota.dailyTranslationLimit}` : `🌐 الترجمة ${quota.remainingTranslations}/${quota.dailyTranslationLimit}`, quota.remainingTranslations <= 0, false],
      [isEn ? `📷 Photos (Separate) ${quota.remainingMedia}/${quota.dailyMediaLimit}` : `📷 تحليل الصور (منفصل) ${quota.remainingMedia}/${quota.dailyMediaLimit}`, photoDepleted, true]
    ];
    const grid = el("div", { class: "live-ai-breakdown" });
    for (const [label, depleted, separate] of chips) {
      grid.appendChild(el("span", {
        class: `live-ai-chip${depleted ? " depleted" : ""}${separate ? " separate" : ""}`,
        text: label
      }));
    }
    root.appendChild(grid);
    root.appendChild(el("div", {
      class: "live-ai-note",
      text: isEn
        ? `Photo analysis (${quota.dailyMediaLimit}/day) is tracked separately from the ${quota.combinedLimit}-point bar.`
        : `تحليل الصور (${quota.dailyMediaLimit}/يوم) منفصل تماماً ولا يؤثر على شريط الرصيد الموحّد (${quota.combinedLimit} نقطة).`
    }));
  }

  return root;
}

export function buildEmojiPickerPopover({ isEn = false, onSelect, onClose }) {
  let activeCat = EMOJI_CATEGORIES[0].id;
  const wrap = el("div", { class: "emoji-popover", onclick: (e) => e.stopPropagation() });
  const tabsRow = el("div", { class: "emoji-tabs" });
  const grid = el("div", { class: "emoji-grid" });

  const renderGrid = () => {
    while (grid.firstChild) grid.removeChild(grid.firstChild);
    const cat = EMOJI_CATEGORIES.find((c) => c.id === activeCat) || EMOJI_CATEGORIES[0];
    for (const emoji of cat.items) {
      grid.appendChild(el("button", {
        type: "button",
        class: "emoji-cell",
        text: emoji,
        onclick: () => onSelect(emoji)
      }));
    }
  };

  const renderTabs = () => {
    while (tabsRow.firstChild) tabsRow.removeChild(tabsRow.firstChild);
    for (const cat of EMOJI_CATEGORIES) {
      tabsRow.appendChild(el("button", {
        type: "button",
        class: `emoji-tab${activeCat === cat.id ? " active" : ""}`,
        title: isEn ? cat.en : cat.ar,
        text: `${cat.icon} ${isEn ? cat.en : cat.ar}`,
        onclick: () => {
          activeCat = cat.id;
          renderTabs();
          renderGrid();
        }
      }));
    }
    tabsRow.appendChild(el("button", {
      type: "button",
      class: "icon-btn",
      style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", marginInlineStart: "auto" },
      "aria-label": isEn ? "Close" : "إغلاق",
      onclick: onClose
    }, svgIcon("close", { size: 16 })));
  };

  renderTabs();
  renderGrid();
  wrap.appendChild(tabsRow);
  wrap.appendChild(grid);
  return wrap;
}

export function buildAttachmentSheet({
  isEn = false,
  isGroup = false,
  onPickDocument,
  onOpenCamera,
  onPickGallery,
  onPickVideo,
  onPickAudio,
  onSendLocation,
  onOpenSchedule,
  onOpenPoll,
  onOpenEvent,
  onOpenPhotoStudio,
  onOpenAudioStudio,
  onOpenStickerMaker,
  onOpenAnnotator,
  onOpenVideoNote,
  onClose
}) {
  const options = [
    { icon: "file", label: isEn ? "Document" : "مستند", color: "#5f66cd", action: onPickDocument },
    { icon: "camera", label: isEn ? "Camera" : "كاميرا", color: "#e91e63", action: onOpenCamera },
    { icon: "image", label: isEn ? "Gallery" : "المعرض", color: "#9c27b0", action: onPickGallery },
    { icon: "video", label: isEn ? "Video Note" : "فيديو دائري", color: "#e53935", action: onOpenVideoNote || onPickVideo },
    { icon: "headphones", label: isEn ? "Audio" : "ملف صوتي", color: "#f57c00", action: onPickAudio },
    { icon: "mapPin", label: isEn ? "Location" : "الموقع", color: "#00a884", action: onSendLocation },
    { icon: "palette", label: isEn ? "Photo Studio" : "استوديو الصور", color: "#8e24aa", action: onOpenPhotoStudio },
    { icon: "sliders", label: isEn ? "Audio Studio" : "استوديو الصوت", color: "#00897b", action: onOpenAudioStudio },
    { icon: "sparkles", label: isEn ? "Stickers" : "الملصقات", color: "#f9a825", action: onOpenStickerMaker },
    { icon: "edit", label: isEn ? "Annotate" : "توقيع وتعليق", color: "#1d4ed8", action: onOpenAnnotator },
    { icon: "clock", label: isEn ? "Schedule" : "جدولة", color: "#0284c7", action: onOpenSchedule }
  ];
  if (isGroup) {
    options.push(
      { icon: "barChart", label: isEn ? "Poll / Quiz" : "استطلاع", color: "#009688", action: onOpenPoll },
      { icon: "calendar", label: isEn ? "Event" : "فعالية", color: "#d97706", action: onOpenEvent }
    );
  }

  const grid = el("div", { class: "attach-sheet-grid" });
  for (const opt of options) {
    grid.appendChild(el("button", {
      type: "button",
      class: "attach-option",
      onclick: () => {
        onClose?.();
        opt.action?.();
      }
    },
    el("span", { class: "attach-option-circle", style: { background: opt.color } }, svgIcon(opt.icon, { size: 22 })),
    el("span", { class: "attach-option-label", text: opt.label })));
  }

  return el("div", { class: "attach-sheet-popover", onclick: (e) => e.stopPropagation() },
    el("div", { class: "attach-sheet-head" },
      el("span", { text: isEn ? "Share content" : "مشاركة محتوى" }),
      el("button", {
        type: "button",
        class: "icon-btn",
        style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px" },
        "aria-label": isEn ? "Close" : "إغلاق",
        onclick: onClose
      }, svgIcon("close", { size: 16 }))
    ),
    grid
  );
}

export function openRealCameraModal({ isEn = false, onCaptureBlob }) {
  let stream = null;
  let facingMode = "environment";
  let capturedBlob = null;

  const stopStream = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  const video = el("video", { class: "camera-preview-video", autoplay: true, playsinline: true, muted: true });
  const previewImg = el("img", { class: "camera-preview-video hidden", alt: "Captured" });
  const statusBox = el("div", { class: "info-box hidden" });

  const startCamera = async () => {
    stopStream();
    statusBox.classList.add("hidden");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("UNSUPPORTED");
      }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode }, audio: false });
      video.srcObject = stream;
      video.classList.remove("hidden");
      previewImg.classList.add("hidden");
    } catch {
      statusBox.textContent = isEn
        ? "Could not access the camera. Allow camera permission in browser settings or use Gallery."
        : "تعذر فتح الكاميرا. اسمح بإذن الكاميرا من إعدادات المتصفح أو اختر صورة من المعرض.";
      statusBox.classList.remove("hidden");
    }
  };

  const snapBtn = el("button", {
    type: "button",
    class: "btn btn-primary",
    text: isEn ? "Capture" : "التقاط صورة",
    onclick: () => {
      if (!video.videoWidth || !video.videoHeight) return;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) return;
        capturedBlob = blob;
        const url = URL.createObjectURL(blob);
        previewImg.src = url;
        previewImg.classList.remove("hidden");
        video.classList.add("hidden");
        sendBtn.classList.remove("hidden");
        retakeBtn.classList.remove("hidden");
        snapBtn.classList.add("hidden");
      }, "image/jpeg", 0.85);
    }
  });

  const retakeBtn = el("button", {
    type: "button",
    class: "btn btn-secondary hidden",
    text: isEn ? "Retake" : "إعادة",
    onclick: () => {
      capturedBlob = null;
      previewImg.classList.add("hidden");
      video.classList.remove("hidden");
      sendBtn.classList.add("hidden");
      retakeBtn.classList.add("hidden");
      snapBtn.classList.remove("hidden");
    }
  });

  const flipBtn = el("button", {
    type: "button",
    class: "btn btn-secondary",
    text: isEn ? "Flip" : "تبديل الكاميرا",
    onclick: () => {
      facingMode = facingMode === "environment" ? "user" : "environment";
      startCamera();
    }
  });

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary hidden",
    text: isEn ? "Send Photo" : "إرسال الصورة",
    onclick: async () => {
      if (!capturedBlob) return;
      stopStream();
      closeModal();
      await onCaptureBlob(capturedBlob);
    }
  });

  const closeBtn = el("button", {
    type: "button",
    class: "btn btn-secondary",
    text: isEn ? "Close" : "إغلاق",
    onclick: () => {
      stopStream();
      closeModal();
    }
  });

  openModal({
    title: isEn ? "Camera" : "الكاميرا",
    bodyNodes: [statusBox, video, previewImg],
    footerNodes: [closeBtn, flipBtn, retakeBtn, snapBtn, sendBtn]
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

export function openDisappearingTimerModal({ isEn = false, currentHours = 0, onSave }) {
  const options = [
    { hours: 0, label: isEn ? "Off" : "إيقاف" },
    { hours: 24, label: isEn ? "24 Hours" : "24 ساعة" },
    { hours: 168, label: isEn ? "7 Days" : "7 أيام" },
    { hours: 2160, label: isEn ? "90 Days" : "90 يوماً" }
  ];
  const list = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } });
  for (const opt of options) {
    const active = Number(currentHours || 0) === opt.hours;
    list.appendChild(el("button", {
      type: "button",
      class: `btn ${active ? "btn-primary" : "btn-secondary"} btn-full`,
      style: { justifyContent: "space-between" },
      onclick: async () => {
        await onSave(opt.hours);
        closeModal();
      }
    },
    el("span", { text: opt.label }),
    active ? svgIcon("check", { size: 18 }) : el("span", { text: "" })));
  }

  openModal({
    title: isEn ? "Disappearing Messages" : "الرسائل ذاتية الاختفاء",
    bodyNodes: [
      el("div", {
        class: "info-box",
        text: isEn
          ? "New messages sent in this chat will automatically expire after the selected duration. Recipients can still save or screenshot messages before expiry."
          : "ستختفي الرسائل الجديدة تلقائياً بعد المدة المحددة. تنبيه أمني: يمكن للمشاركين حفظ الرسائل أو أخذ لقطة شاشة قبل انتهاء صلاحيتها."
      }),
      list
    ]
  });
}

function msgTimeMs(msg) {
  if (!msg) return 0;
  if (typeof msg.createdAtMillis === "number") return msg.createdAtMillis;
  if (typeof msg.createdAt?.toMillis === "function") return msg.createdAt.toMillis();
  if (typeof msg.createdAt?.seconds === "number") return msg.createdAt.seconds * 1000;
  return 0;
}

export function openStarredMessagesModal({ isEn = false, messages = [], lang = "ar", onJump }) {
  const flagged = messages.filter((m) => !m.isDeletedForEveryone && m.messageType !== "deleted" && (m.isStarred || m.isImportant));
  const body = [];
  if (!flagged.length) {
    body.push(el("div", {
      class: "info-box",
      text: isEn ? "No starred or important messages in this chat yet." : "لا توجد رسائل مميزة بنجمة أو هامة في هذه المحادثة بعد."
    }));
  } else {
    const list = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } });
    for (const msg of flagged) {
      const preview = (msg.plainText && !msg.plainText.startsWith("data:") && !msg.plainText.startsWith("STORAGE:"))
        ? msg.plainText
        : (msg.caption || msg.fileName || msg.messageType || "");
      list.appendChild(el("button", {
        type: "button",
        class: "list-item",
        style: { borderRadius: "12px", background: "var(--bg-panel)", width: "100%" },
        onclick: () => {
          closeModal();
          onJump?.(msg.id);
        }
      },
      el("div", { class: "list-item-body", style: { borderBottom: "none", paddingBottom: 0, marginBottom: 0 } },
        el("div", { class: "list-item-top" },
          el("span", { class: "list-item-title", text: `${msg.isStarred ? "⭐ " : ""}${msg.isImportant ? "🚩 " : ""}${msg.senderName || "Member"}` }),
          el("span", { class: "list-item-time", text: formatTime(msgTimeMs(msg), lang) })
        ),
        el("div", { class: "list-item-preview", text: preview.slice(0, 120) })
      )));
    }
    body.push(list);
  }
  openModal({
    title: isEn ? "Starred & Important" : "الرسائل الهامة والمميزة",
    bodyNodes: body
  });
}

export function openInChatSearchModal({ isEn = false, messages = [], lang = "ar", onJump }) {
  const input = el("input", {
    type: "search",
    class: "input",
    placeholder: isEn ? "Search inside this chat..." : "ابحث داخل هذه المحادثة..."
  });
  const results = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" } });
  const render = () => {
    while (results.firstChild) results.removeChild(results.firstChild);
    const q = input.value.trim().toLowerCase();
    const alive = messages.filter((m) => !m.isDeletedForEveryone && m.messageType !== "deleted");
    const matches = q
      ? alive.filter((m) => {
          const text = (m.plainText && !m.plainText.startsWith("data:") && !m.plainText.startsWith("STORAGE:")) ? m.plainText : "";
          return text.toLowerCase().includes(q) || String(m.caption || "").toLowerCase().includes(q) || String(m.fileName || "").toLowerCase().includes(q);
        })
      : alive.slice(-15).reverse();

    if (!matches.length) {
      results.appendChild(el("div", { class: "info-box", text: isEn ? "No matching messages." : "لا توجد رسائل مطابقة." }));
      return;
    }
    for (const msg of matches.slice(0, 40)) {
      const preview = (msg.plainText && !msg.plainText.startsWith("data:") && !msg.plainText.startsWith("STORAGE:"))
        ? msg.plainText
        : (msg.caption || msg.fileName || msg.messageType || "");
      results.appendChild(el("button", {
        type: "button",
        class: "list-item",
        style: { borderRadius: "12px", background: "var(--bg-panel)", width: "100%" },
        onclick: () => {
          closeModal();
          onJump?.(msg.id);
        }
      },
      el("div", { class: "list-item-body", style: { borderBottom: "none", paddingBottom: 0, marginBottom: 0 } },
        el("div", { class: "list-item-top" },
          el("span", { class: "list-item-title", text: msg.senderName || "Member" }),
          el("span", { class: "list-item-time", text: formatTime(msgTimeMs(msg), lang) })
        ),
        el("div", { class: "list-item-preview", text: preview.slice(0, 120) })
      )));
    }
  };
  input.addEventListener("input", render);
  render();
  openModal({
    title: isEn ? "Search in Chat" : "بحث في المحادثة",
    bodyNodes: [input, results]
  });
  setTimeout(() => input.focus(), 60);
}

export function openMessageInfoModal({ isEn = false, msg, ms, lang = "ar" }) {
  const rows = [
    [isEn ? "Sender" : "المرسل", msg.senderName || "NovaChat"],
    [isEn ? "Type" : "النوع", msg.messageType || "text"],
    [isEn ? "Sent at" : "وقت الإرسال", ms ? new Date(ms).toLocaleString(lang === "ar" ? "ar-EG" : "en-US") : "—"],
    [isEn ? "Status" : "الحالة", msg.status === "read" ? (isEn ? "Read" : "مقروءة") : (isEn ? "Sent" : "تم الإرسال")],
    [isEn ? "Encryption" : "التشفير", "AES-256-GCM (E2EE)"],
    [isEn ? "Edited" : "معدّلة", msg.isEdited ? (isEn ? "Yes" : "نعم") : (isEn ? "No" : "لا")],
    [isEn ? "Pinned" : "مثبّتة", msg.isPinned ? (isEn ? "Yes" : "نعم") : (isEn ? "No" : "لا")],
    [isEn ? "Starred / Important" : "مميزة / هامة", `${msg.isStarred ? "⭐ " : ""}${msg.isImportant ? "🚩" : ""}`.trim() || "—"]
  ];
  const box = el("div", { class: "info-box", style: { display: "flex", flexDirection: "column", gap: "8px" } });
  for (const [k, v] of rows) {
    box.appendChild(el("div", { style: { display: "flex", justifyContent: "space-between", gap: "12px" } },
      el("span", { style: { color: "var(--text-secondary)", fontWeight: "600" }, text: k }),
      el("span", { style: { fontWeight: "700" }, text: String(v) })
    ));
  }
  openModal({
    title: isEn ? "Message Info" : "معلومات الرسالة",
    bodyNodes: [box]
  });
}

export function exportChatAsTxt(convTitle, messages, lang = "ar") {
  const isEn = lang === "en";
  const lines = [`=== NovaChat: ${convTitle} ===`, ""];
  for (const msg of messages) {
    if (msg.isDeletedForEveryone || msg.messageType === "deleted") continue;
    const ms = msg.createdAtMillis || (typeof msg.createdAt?.toMillis === "function" ? msg.createdAt.toMillis() : 0);
    const when = ms ? new Date(ms).toLocaleString(isEn ? "en-US" : "ar-EG") : "";
    const text = (msg.plainText && !msg.plainText.startsWith("data:") && !msg.plainText.startsWith("STORAGE:"))
      ? msg.plainText
      : `[${msg.messageType || "media"}${msg.fileName ? `: ${msg.fileName}` : ""}]${msg.caption ? ` ${msg.caption}` : ""}`;
    lines.push(`[${when}] ${msg.senderName || "Member"}: ${text}`);
  }
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeName = String(convTitle || "novachat").replace(/[^\w\u0600-\u06FF-]+/g, "_").slice(0, 40);
  a.href = url;
  a.download = `${safeName}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(isEn ? "Chat exported as TXT." : "تم تصدير المحادثة كملف نصي TXT.");
}

export function isReadablePlainText(raw) {
  const text = String(raw || "").trim();
  if (!text) return false;
  if (text.startsWith("STORAGE:") || text.startsWith("CHUNKED:") || text.startsWith("VIDEO_STREAM:") || text.startsWith("LARGE_VIDEO:") || text.startsWith("data:")) return false;
  if (text.length >= 120 && !/\s/.test(text) && /^[A-Za-z0-9+/=_-]+$/.test(text)) return false;
  return true;
}
