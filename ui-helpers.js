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

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  search: [["circle", { cx: 11, cy: 11, r: 7 }], ["path", { d: "M20 20l-3.5-3.5" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  bell: [["path", { d: "M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" }], ["path", { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" }]],
  sparkles: [["path", { d: "M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z" }], ["path", { d: "M19 3v3M20.5 4.5h-3M5 17v3M6.5 18.5h-3" }]],
  lock: [["rect", { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ["path", { d: "M8 11V7a4 4 0 0 1 8 0v4" }]],
  pin: [["path", { d: "M12 17v5" }], ["path", { d: "M9 3h6l1 6 3 3v2H5v-2l3-3 1-6z" }]],
  archive: [["rect", { x: 3, y: 4, width: 18, height: 4, rx: 1 }], ["path", { d: "M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" }], ["path", { d: "M10 12h4" }]],
  back: [["path", { d: "M15 18l-6-6 6-6" }]],
  close: [["path", { d: "M18 6L6 18M6 6l12 12" }]],
  paperclip: [["path", { d: "M21.44 11.05l-8.49 8.49a5.5 5.5 0 0 1-7.78-7.78l8.49-8.49a3.5 3.5 0 0 1 4.95 4.95l-8.49 8.49a1.5 1.5 0 0 1-2.12-2.12l7.78-7.78" }]],
  mic: [["rect", { x: 9, y: 2, width: 6, height: 12, rx: 3 }], ["path", { d: "M5 10a7 7 0 0 0 14 0" }], ["path", { d: "M12 17v5M8 22h8" }]],
  stop: [["rect", { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: "currentColor", stroke: "none" }]],
  send: [["path", { d: "M22 2L11 13" }], ["path", { d: "M22 2l-7 20-4-9-9-4 20-7z" }]],
  reply: [["path", { d: "M9 17l-5-5 5-5" }], ["path", { d: "M20 18v-2a4 4 0 0 0-4-4H4" }]],
  edit: [["path", { d: "M12 20h9" }], ["path", { d: "M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" }]],
  star: [["path", { d: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z" }]],
  trash: [["path", { d: "M3 6h18" }], ["path", { d: "M8 6V4h8v2" }], ["path", { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }], ["path", { d: "M10 11v6M14 11v6" }]],
  users: [["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }], ["circle", { cx: 9, cy: 7, r: 4 }], ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }], ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }]],
  megaphone: [["path", { d: "M3 11l14-5v12L3 13v-2z" }], ["path", { d: "M11.6 16.8a3 3 0 1 1-5.8-1.6" }], ["path", { d: "M17 8c1.7.9 2.5 2.4 2.5 4s-.8 3.1-2.5 4" }]],
  globe: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M3.6 9h16.8M3.6 15h16.8" }], ["path", { d: "M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" }]],
  sun: [["circle", { cx: 12, cy: 12, r: 4 }], ["path", { d: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" }]],
  moon: [["path", { d: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" }]],
  check: [["path", { d: "M20 6L9 17l-5-5" }]],
  checks: [["path", { d: "M2 12l5 5L18 6" }], ["path", { d: "M7 12l5 5L23 6" }]],
  ban: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M5.7 5.7l12.6 12.6" }]],
  eye: [["path", { d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" }], ["circle", { cx: 12, cy: 12, r: 3 }]],
  file: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["path", { d: "M14 2v6h6" }]],
  image: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 3 }], ["circle", { cx: 9, cy: 9, r: 1.5 }], ["path", { d: "M21 15l-5-5L5 21" }]],
  video: [["rect", { x: 2, y: 6, width: 14, height: 12, rx: 2 }], ["path", { d: "M22 8l-6 4 6 4V8z" }]],
  phone: [["path", { d: "M22 16.92v3a2 2 0 0 1-2.18 2A19.8 19.8 0 0 1 11.19 19a19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" }]],
  download: [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["path", { d: "M7 10l5 5 5-5" }], ["path", { d: "M12 15V3" }]],
  verified: [["circle", { cx: 12, cy: 12, r: 9, fill: "currentColor", stroke: "none" }], ["path", { d: "M8.5 12.2l2.3 2.3 4.7-5", stroke: "#ffffff", "stroke-width": 2.2 }]],
  bookmark: [["path", { d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" }]],
  more: [["circle", { cx: 12, cy: 5, r: 1.5, fill: "currentColor", stroke: "none" }], ["circle", { cx: 12, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }], ["circle", { cx: 12, cy: 19, r: 1.5, fill: "currentColor", stroke: "none" }]],
  palette: [["circle", { cx: 13.5, cy: 6.5, r: 1 }], ["circle", { cx: 17.5, cy: 10.5, r: 1 }], ["circle", { cx: 8.5, cy: 7.5, r: 1 }], ["circle", { cx: 6.5, cy: 12.5, r: 1 }], ["path", { d: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.12-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z" }]],
  settings: [["circle", { cx: 12, cy: 12, r: 3 }], ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]],
  qr: [["rect", { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ["rect", { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ["rect", { x: 3, y: 14, width: 7, height: 7, rx: 1 }], ["path", { d: "M14 14h3v3h-3zM20 14h1v1h-1zM14 20h1v1h-1zM18 18h3v3h-3z" }]],
  hub: [["circle", { cx: 12, cy: 12, r: 3 }], ["circle", { cx: 5, cy: 6, r: 2 }], ["circle", { cx: 19, cy: 6, r: 2 }], ["circle", { cx: 5, cy: 18, r: 2 }], ["circle", { cx: 19, cy: 18, r: 2 }], ["path", { d: "M6.5 7.5L10 10M17.5 7.5L14 10M6.5 16.5L10 14M17.5 16.5L14 14" }]],
  user: [["path", { d: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" }], ["circle", { cx: 12, cy: 7, r: 4 }]],
  chevronDown: [["path", { d: "M6 9l6 6 6-6" }]],
  chevronUp: [["path", { d: "M18 15l-6-6-6 6" }]],
  link: [["path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }], ["path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" }]],
  shield: [["path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }], ["path", { d: "M9 12l2 2 4-4" }]],
  unlock: [["rect", { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ["path", { d: "M8 11V7a4 4 0 0 1 7.75-1.3" }]],
  copy: [["rect", { x: 9, y: 9, width: 13, height: 13, rx: 2 }], ["path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }]],
  info: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 16v-4M12 8h.01" }]],
  folder: [["path", { d: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" }]],
  camera: [["path", { d: "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" }], ["circle", { cx: 12, cy: 13, r: 4 }]],
  chat: [["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }]],
  note: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["path", { d: "M14 2v6h6" }], ["path", { d: "M8 13h8M8 17h5" }]],
  smile: [["circle", { cx: 12, cy: 12, r: 10 }], ["path", { d: "M8 14s1.5 2 4 2 4-2 4-2" }], ["line", { x1: 9, y1: 9, x2: 9.01, y2: 9 }], ["line", { x1: 15, y1: 9, x2: 15.01, y2: 9 }]],
  mapPin: [["path", { d: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" }], ["circle", { cx: 12, cy: 10, r: 3 }]],
  timer: [["circle", { cx: 12, cy: 13, r: 8 }], ["path", { d: "M12 9v4l2.5 1.5" }], ["path", { d: "M9 2h6" }]],
  headphones: [["path", { d: "M3 18v-6a9 9 0 0 1 18 0v6" }], ["path", { d: "M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" }]],
  flag: [["path", { d: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" }], ["line", { x1: 4, y1: 22, x2: 4, y2: 15 }]],
  calendar: [["rect", { x: 3, y: 4, width: 18, height: 18, rx: 2 }], ["line", { x1: 16, y1: 2, x2: 16, y2: 6 }], ["line", { x1: 8, y1: 2, x2: 8, y2: 6 }], ["line", { x1: 3, y1: 10, x2: 21, y2: 10 }]],
  clock: [["circle", { cx: 12, cy: 12, r: 9 }], ["polyline", { points: "12 7 12 12 15 15" }]],
  barChart: [["line", { x1: 18, y1: 20, x2: 18, y2: 10 }], ["line", { x1: 12, y1: 20, x2: 12, y2: 4 }], ["line", { x1: 6, y1: 20, x2: 6, y2: 14 }]],
  hash: [["line", { x1: 4, y1: 9, x2: 20, y2: 9 }], ["line", { x1: 4, y1: 15, x2: 20, y2: 15 }], ["line", { x1: 10, y1: 3, x2: 8, y2: 21 }], ["line", { x1: 16, y1: 3, x2: 14, y2: 21 }]],
  forward: [["polyline", { points: "15 17 20 12 15 7" }], ["path", { d: "M4 18v-2a4 4 0 0 1 4-4h12" }]],
  sliders: [["line", { x1: 4, y1: 21, x2: 4, y2: 14 }], ["line", { x1: 4, y1: 10, x2: 4, y2: 3 }], ["line", { x1: 12, y1: 21, x2: 12, y2: 12 }], ["line", { x1: 12, y1: 8, x2: 12, y2: 3 }], ["line", { x1: 20, y1: 21, x2: 20, y2: 16 }], ["line", { x1: 20, y1: 12, x2: 20, y2: 3 }], ["line", { x1: 1, y1: 14, x2: 7, y2: 14 }], ["line", { x1: 9, y1: 8, x2: 15, y2: 8 }], ["line", { x1: 17, y1: 16, x2: 23, y2: 16 }]],
  rotateCw: [["polyline", { points: "23 4 23 10 17 10" }], ["path", { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" }]],
  undo: [["polyline", { points: "9 14 4 9 9 4" }], ["path", { d: "M20 20v-7a4 4 0 0 0-4-4H4" }]],
  play: [["polygon", { points: "6 3 20 12 6 21 6 3" }]],
  upload: [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["polyline", { points: "17 8 12 3 7 8" }], ["line", { x1: 12, y1: 3, x2: 12, y2: 15 }]]
};

export function svgIcon(name, { size = 20, className = "", strokeWidth = 1.85, filled = false } = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", filled ? "currentColor" : "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  const shapes = ICON_PATHS[name] || [];
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
}

export function openImageLightbox(src, caption = "") {
  const safe = safeImageSrc(src);
  if (!safe) return;
  const existing = document.getElementById("novachat-lightbox");
  if (existing) existing.remove();
  const overlay = el("div", {
    id: "novachat-lightbox",
    class: "lightbox-overlay",
    role: "dialog",
    "aria-modal": "true",
    onclick: (e) => {
      if (e.target === overlay) overlay.remove();
    }
  });
  const closeBtn = el("button", {
    class: "lightbox-btn",
    type: "button",
    "aria-label": "Close",
    onclick: () => overlay.remove()
  }, svgIcon("close", { size: 22 }));
  const dlBtn = el("a", {
    class: "lightbox-btn",
    href: safe,
    download: caption || "novachat-photo.jpg",
    "aria-label": "Download"
  }, svgIcon("download", { size: 20 }));
  const bar = el("div", { class: "lightbox-bar" },
    el("span", { class: "lightbox-caption", text: caption || "NovaChat" }),
    el("div", { style: { display: "flex", gap: "8px" } }, dlBtn, closeBtn)
  );
  const img = el("img", { class: "lightbox-img", src: safe, alt: caption || "Photo" });
  overlay.appendChild(bar);
  overlay.appendChild(img);
  document.body.appendChild(overlay);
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

export function safeVideoSrc(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("data:video/") || trimmed.startsWith("blob:")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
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

export function openModal({ title, bodyNodes = [], footerNodes = [], wide = false }) {
  const overlay = document.getElementById("modal-overlay");
  const modalEl = overlay?.querySelector(".modal");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const footerEl = document.getElementById("modal-footer");
  if (modalEl) modalEl.classList.toggle("modal-wide", Boolean(wide));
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
  const overlay = document.getElementById("modal-overlay");
  overlay?.classList.add("hidden");
  overlay?.querySelector(".modal")?.classList.remove("modal-wide");
}
