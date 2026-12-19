/**
 * NovaChat Web — Exact Chat Theme Catalog matching ExtendedModels.kt (ChatThemeCatalog).
 */

export const CHAT_THEME_PRESETS = [
  {
    id: "default",
    nameAr: "كلاسيك Nova",
    nameEn: "Nova Classic",
    bgTop: "#0b141a",
    bgBottom: "#0b141a",
    bgTopLight: "#efeae2",
    bgBottomLight: "#e6dfd5",
    outgoing: "#005c4b",
    outgoingLight: "#d9fdd3",
    incoming: "#202c33",
    incomingLight: "#ffffff",
    isDark: null,
    patternAlpha: 0.06
  },
  {
    id: "emerald_oasis",
    nameAr: "واحة الزمرد",
    nameEn: "Emerald Oasis",
    bgTop: "#e2f5ee",
    bgBottom: "#cbece0",
    outgoing: "#bcebd8",
    incoming: "#ffffff",
    textColor: "#111b21",
    isDark: false,
    patternAlpha: 0.08
  },
  {
    id: "ocean_breeze",
    nameAr: "نسيم المحيط",
    nameEn: "Ocean Breeze",
    bgTop: "#e0f2fe",
    bgBottom: "#c7e4fa",
    outgoing: "#b8e2ff",
    incoming: "#ffffff",
    textColor: "#111b21",
    isDark: false,
    patternAlpha: 0.08
  },
  {
    id: "sunset_amber",
    nameAr: "غروب العنبر",
    nameEn: "Sunset Amber",
    bgTop: "#fff1e6",
    bgBottom: "#ffdfc7",
    outgoing: "#ffddbf",
    incoming: "#ffffff",
    textColor: "#111b21",
    isDark: false,
    patternAlpha: 0.07
  },
  {
    id: "royal_lavender",
    nameAr: "لافندر ملكي",
    nameEn: "Royal Lavender",
    bgTop: "#f3e8ff",
    bgBottom: "#e2d4fc",
    outgoing: "#e2ccff",
    incoming: "#ffffff",
    textColor: "#111b21",
    isDark: false,
    patternAlpha: 0.07
  },
  {
    id: "rose_silk",
    nameAr: "حرير وردي",
    nameEn: "Rose Silk",
    bgTop: "#ffe4ec",
    bgBottom: "#fbd0de",
    outgoing: "#ffc9da",
    incoming: "#ffffff",
    textColor: "#111b21",
    isDark: false,
    patternAlpha: 0.07
  },
  {
    id: "midnight_slate",
    nameAr: "ليل فحمي",
    nameEn: "Midnight Slate",
    bgTop: "#0f172a",
    bgBottom: "#1e293b",
    outgoing: "#065f46",
    incoming: "#1e293b",
    textColor: "#e9edef",
    isDark: true,
    patternAlpha: 0.09
  }
];

export const BUBBLE_SWATCHES = [
  "#d9fdd3",
  "#bcebd8",
  "#b8e2ff",
  "#e2ccff",
  "#ffddbf",
  "#ffc9da",
  "#065f46",
  "#1d4ed8"
];

export function isDarkHex(hex = "") {
  const clean = String(hex).replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}

export function loadChatTheme(convId) {
  try {
    const raw = localStorage.getItem(`novachat_theme_${convId}`) || localStorage.getItem("novachat_theme_default_chat");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return { presetId: "default", showDoodlePattern: true, customOutgoingHex: null };
}

export function saveChatTheme(convId, config, asGlobal = false) {
  try {
    const json = JSON.stringify(config);
    if (convId) localStorage.setItem(`novachat_theme_${convId}`, json);
    if (asGlobal) localStorage.setItem("novachat_theme_default_chat", json);
  } catch {
    // ignore storage errors
  }
}

export function resolveChatThemePreset(presetId) {
  return CHAT_THEME_PRESETS.find((p) => p.id === presetId) || CHAT_THEME_PRESETS[0];
}

export function classifySavedWorkspace(msg) {
  const text = String(msg?.plainText || "");
  const caption = String(msg?.caption || "");
  const type = String(msg?.messageType || "text").toLowerCase();
  const hasUrl = /(https?:\/\/|www\.)\S+/i.test(text) || /(https?:\/\/|www\.)\S+/i.test(caption);
  const isTask =
    msg?.isStarred ||
    msg?.isImportant ||
    /^\s*([-*•]\s*\[[ xX]?]|\[[ xX]?]|☑|☐|✅|✔️|⬜|\d+[.)]\s+|(todo|task|مهمة|تذكير|يجب)\b)/i.test(text) ||
    /\b(todo|remind|reminder|deadline|buy|call|send|meeting|مهمة|مهام|تذكير|موعد|اجتماع|شراء|لا تنس|مطلوب)\b/i.test(text);
  const isMedia = ["image", "video", "audio", "voice", "video_note", "sticker"].includes(type);
  const isFile = type === "file" || type === "document" || Boolean(msg?.fileName && type !== "image");
  return { isMedia, isFile, hasUrl, isTask };
}
