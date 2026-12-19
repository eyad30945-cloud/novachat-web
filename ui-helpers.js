/**
 * NovaChat Web — Safe DOM helpers, strict URL validators, and formatting utilities.
 * Prevents XSS by building user-facing DOM exclusively via textContent/attributes.
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = String(v);
    else if (k === "text") node.textContent = String(v);
    else if (k === "dataset" && typeof v === "object") {
      for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = String(dv);
    } else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "style" && typeof v === "object") {
      Object.assign(node.style, v);
    } else if (k === "checked" || k === "disabled" || k === "selected" || k === "required") {
      node[k] = Boolean(v);
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/**
 * Allows only safe image src values (data:image/*, https://, blob:).
 */
export function safeImageSrc(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("data:image/png;base64,") ||
    trimmed.startsWith("data:image/jpeg;base64,") ||
    trimmed.startsWith("data:image/webp;base64,") ||
    trimmed.startsWith("data:image/gif;base64,") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Raw Base64 image from Android (no data URI prefix)
  if (/^[A-Za-z0-9+/=]{80,}$/.test(trimmed.slice(0, 200))) {
    return `data:image/jpeg;base64,${trimmed}`;
  }
  return "";
}

export function safeAudioSrc(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("data:audio/") || trimmed.startsWith("blob:")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[A-Za-z0-9+/=]{80,}$/.test(trimmed.slice(0, 200))) {
    return `data:audio/mp4;base64,${trimmed}`;
  }
  return "";
}

export function safeExternalUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {
    // invalid URL
  }
  return "";
}

export function safeFileDataUrl(raw, fileName = "") {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("blob:")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("data:") && !trimmed.toLowerCase().startsWith("data:text/html")) {
    return trimmed;
  }
  const lower = String(fileName || "").toLowerCase();
  const mime = lower.endsWith(".pdf")
    ? "application/pdf"
    : lower.endsWith(".txt")
    ? "text/plain"
    : lower.endsWith(".zip")
    ? "application/zip"
    : "application/octet-stream";
  if (/^[A-Za-z0-9+/=]{40,}$/.test(trimmed.slice(0, 120))) {
    return `data:${mime};base64,${trimmed}`;
  }
  return "";
}

export function parseStoragePointer(plainText) {
  if (typeof plainText !== "string" || !plainText.startsWith("STORAGE:")) return null;
  const body = plainText.slice("STORAGE:".length);
  const sepIdx = body.indexOf("|IV:");
  if (sepIdx >= 0) {
    return { path: body.slice(0, sepIdx), iv: body.slice(sepIdx + 4) };
  }
  return { path: body, iv: "" };
}

export function renderAvatar(targetEl, { name = "?", color = "#00a884", photoBase64 = "", sizeClass = "sm" } = {}) {
  clear(targetEl);
  targetEl.className = `avatar ${sizeClass}`;
  targetEl.style.background = color || "#00a884";
  const imgSrc = safeImageSrc(photoBase64);
  if (imgSrc) {
    targetEl.appendChild(el("img", { src: imgSrc, alt: name }));
  } else {
    const initial = String(name || "?").trim().charAt(0).toUpperCase() || "?";
    targetEl.textContent = initial;
  }
}

export function makeAvatarEl(opts) {
  const span = document.createElement("span");
  renderAvatar(span, opts);
  return span;
}

export function formatTime(millis, lang = "ar") {
  if (!millis) return "";
  const d = new Date(millis);
  return d.toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function formatDateDivider(millis, t, lang = "ar") {
  if (!millis) return "";
  const d = new Date(millis);
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return t("today");
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return t("yesterday");
  return d.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined
  });
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export const MOMENT_GRADIENTS = [
  "linear-gradient(135deg, #00a884, #027eb5)",
  "linear-gradient(135deg, #6b4eff, #c2185b)",
  "linear-gradient(135deg, #e37400, #d93025)",
  "linear-gradient(135deg, #0f766e, #1e3a8a)",
  "linear-gradient(135deg, #111827, #374151)"
];

let toastTimer = null;
export function showToast(message, durationMs = 3000) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = String(message || "");
  node.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.add("hidden"), durationMs);
}

export function openModal({ title, bodyNodes = [], footerNodes = [] }) {
  const overlay = document.getElementById("modal-overlay");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");
  titleEl.textContent = title || "";
  clear(bodyEl);
  bodyNodes.forEach((n) => n && bodyEl.appendChild(n));
  clear(footerEl);
  if (footerNodes.length > 0) {
    footerNodes.forEach((n) => n && footerEl.appendChild(n));
    footerEl.classList.remove("hidden");
  } else {
    footerEl.classList.add("hidden");
  }
  overlay.classList.remove("hidden");
}

export function closeModal() {
  document.getElementById("modal-overlay")?.classList.add("hidden");
}
