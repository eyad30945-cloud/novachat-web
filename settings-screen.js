/**
 * NovaChat Web — Full Android-Parity Settings Screen & Channel Poll Modal (v17)
 * Zero innerHTML/XSS. Mirrors Android SettingsScreen.kt exact row order & sub-pages:
 *  1. Edit Profile
 *  2. App Language & Appearance (AR/EN, Dark/Light, Font Size)
 *  3. Translation Language (22 languages matching AppPreferences.WORLD_LANGUAGES)
 *  4. Nova AI
 *  5. Security & Privacy (synced Firestore toggles + Vault auto-lock + PIN + Linked Devices)
 *  6. AI Suggestions & Writing Assistant card (3 persistent toggles)
 *  7. Smart Away Auto-Reply (toggle, default message, keyword rules)
 *  8. Notifications (browser alerts, sound toggle, real volume slider 0–100%, test chime, scheduled auto-send)
 *  9. Invite Friends (real QR canvas via qr.js, copy code/link, native Web Share)
 * 10. Linked Devices
 * 11. Storage Manager (real StorageManager.estimate + Cache API + localStorage scan)
 * 12. About (version info, PWA install, Privacy Policy)
 * 13. Sign Out (confirmation step)
 */
import { el, clear, svgIcon, makeAvatarEl, openModal, closeModal, showToast, formatBytes } from "./ui-helpers.js";
import { renderQrCanvas } from "./qr.js";
import {
  APP_CONFIG,
  saveUserProfileUpdates,
  savePrivacySettings,
  compressImageToBase64,
  logoutUser,
  publishChannelPoll
} from "./firebase-service.js";

const FONT_SIZE_KEY = "novachat_font_scale";
const MUTED_MOMENTS_KEY = "novachat_muted_moments";
const COMFORT_PREFS_KEY = "novachat_comfort_prefs";
const TRANSLATION_LANG_KEY = "novachat_translation_lang";
const AI_CONTROLS_KEY = "novachat_ai_controls";
const AUTO_REPLY_KEY = "novachat_auto_reply";
const NOTIF_VOLUME_KEY = "novachat_notif_volume";

export const TRANSLATION_LANGUAGES = [
  "العربية",
  "English",
  "Français",
  "Español",
  "Deutsch",
  "Türkçe",
  "Italiano",
  "Português",
  "Русский",
  "اردو",
  "فارسی",
  "हिन्दी",
  "বাংলা",
  "Bahasa Indonesia",
  "Bahasa Melayu",
  "中文 (简体)",
  "日本語",
  "한국어",
  "Nederlands",
  "Polski",
  "Українська",
  "Svenska"
];

const DEFAULT_COMFORT_PREFS = {
  browserNotifications: true,
  messageSound: true,
  autoLockVault: true,
  autoSendScheduled: true
};

export function loadComfortPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(COMFORT_PREFS_KEY) || "{}");
    return {
      browserNotifications: raw.browserNotifications !== false,
      messageSound: raw.messageSound !== false,
      autoLockVault: raw.autoLockVault !== false,
      autoSendScheduled: raw.autoSendScheduled !== false
    };
  } catch {
    return { ...DEFAULT_COMFORT_PREFS };
  }
}

export function saveComfortPrefs(next) {
  const merged = {
    browserNotifications: next.browserNotifications !== false,
    messageSound: next.messageSound !== false,
    autoLockVault: next.autoLockVault !== false,
    autoSendScheduled: next.autoSendScheduled !== false
  };
  try {
    localStorage.setItem(COMFORT_PREFS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function loadNotificationVolume() {
  const n = Number(localStorage.getItem(NOTIF_VOLUME_KEY));
  if (!Number.isFinite(n) || n < 0 || n > 100) return 80;
  return Math.round(n);
}

export function saveNotificationVolume(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  try {
    localStorage.setItem(NOTIF_VOLUME_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export function loadTranslationLanguage() {
  const v = localStorage.getItem(TRANSLATION_LANG_KEY) || "العربية";
  return TRANSLATION_LANGUAGES.includes(v) ? v : "العربية";
}

function saveTranslationLanguage(langName) {
  try {
    localStorage.setItem(TRANSLATION_LANG_KEY, String(langName));
  } catch {
    // ignore storage errors
  }
}

export function loadAiControlPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(AI_CONTROLS_KEY) || "{}");
    return {
      composerRewrite: raw.composerRewrite !== false,
      smartSuggestions: raw.smartSuggestions !== false,
      autoScheduleReminders: raw.autoScheduleReminders !== false
    };
  } catch {
    return { composerRewrite: true, smartSuggestions: true, autoScheduleReminders: true };
  }
}

function saveAiControlPrefs(next) {
  try {
    localStorage.setItem(AI_CONTROLS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadAutoReplyPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(AUTO_REPLY_KEY) || "{}");
    return {
      enabled: Boolean(raw.enabled),
      defaultMessage: typeof raw.defaultMessage === "string" && raw.defaultMessage.trim()
        ? raw.defaultMessage
        : "أنا غير متاح حالياً، سأرد عليك فور عودتي.",
      rules: Array.isArray(raw.rules)
        ? raw.rules.filter((r) => r && typeof r.keyword === "string" && typeof r.reply === "string")
        : []
    };
  } catch {
    return {
      enabled: false,
      defaultMessage: "أنا غير متاح حالياً، سأرد عليك فور عودتي.",
      rules: []
    };
  }
}

function saveAutoReplyPrefs(next) {
  try {
    localStorage.setItem(AUTO_REPLY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadFontScale() {
  const v = localStorage.getItem(FONT_SIZE_KEY) || "md";
  return v === "sm" || v === "lg" ? v : "md";
}

export function applyFontScale(scale = "md") {
  const px = scale === "sm" ? "13px" : scale === "lg" ? "16.5px" : "14.5px";
  document.documentElement.style.setProperty("--msg-font-size", px);
  localStorage.setItem(FONT_SIZE_KEY, scale);
}

export function loadMutedMomentAuthors() {
  try {
    const arr = JSON.parse(localStorage.getItem(MUTED_MOMENTS_KEY) || "[]");
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

export function setMomentAuthorMuted(authorId, mute) {
  const current = new Set(loadMutedMomentAuthors());
  if (mute) current.add(String(authorId));
  else current.delete(String(authorId));
  localStorage.setItem(MUTED_MOMENTS_KEY, JSON.stringify(Array.from(current)));
  return Array.from(current);
}

export function clearAllMutedMoments() {
  localStorage.removeItem(MUTED_MOMENTS_KEY);
}

function estimateLocalStorageBytes() {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i) || "";
      const v = localStorage.getItem(k) || "";
      bytes += (k.length + v.length) * 2;
    }
  } catch {
    // ignore
  }
  return bytes;
}

export function openFullSettingsModal(ctx) {
  const {
    t,
    myProfile,
    myInviteCode,
    lang,
    theme,
    onSetLang,
    onSetTheme,
    onProfileUpdated,
    onOpenNovaAi,
    onOpenLinkedDevices,
    onOpenVaultPin,
    onLockVaultNow,
    onPlayTestSound,
    vaultUnlocked,
    onClearMemoryCache,
    onMomentsChanged,
    deferredInstallPrompt
  } = ctx;

  if (!myProfile) {
    showToast(lang === "en" ? "Profile is still loading..." : "جاري تحميل بيانات الحساب...");
    return;
  }

  const isEn = lang === "en";
  let currentPage = "MAIN";
  let pendingPhotoBase64 = undefined;

  const container = el("div", { class: "settings-screen-root" });
  const navBar = el("div", { class: "settings-sub-header hidden" });
  const pageBody = el("div", { class: "settings-screen-body" });
  const footerWrap = el("div", { class: "settings-screen-footer" });

  // Persistent form refs for Edit Profile
  const nameInput = el("input", { class: "input", type: "text", value: myProfile.displayName || "" });
  const bioInput = el("input", { class: "input", type: "text", value: myProfile.status || "" });
  const phoneInput = el("input", { class: "input", type: "tel", dir: "ltr", value: myProfile.phoneNumber || "" });
  const photoInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  const avatarHolder = makeAvatarEl({
    name: myProfile.displayName,
    color: myProfile.avatarColor,
    photoBase64: myProfile.profilePhotoBase64,
    sizeClass: "lg"
  });
  photoInput.addEventListener("change", async () => {
    const f = photoInput.files?.[0];
    photoInput.value = "";
    if (!f) return;
    try {
      const b64 = await compressImageToBase64(f, 384, 0.8);
      pendingPhotoBase64 = `data:image/jpeg;base64,${b64}`;
      clear(avatarHolder);
      avatarHolder.appendChild(el("img", { src: pendingPhotoBase64, alt: myProfile.displayName || "Avatar" }));
      showToast(isEn ? "Photo ready — tap Save." : "الصورة جاهزة — اضغط حفظ.");
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  // Synced privacy state
  const priv = {
    readReceipts: myProfile.privacySettings?.readReceipts !== false,
    showOnlineStatus: myProfile.privacySettings?.showOnlineStatus !== false,
    showLastSeen: myProfile.privacySettings?.showLastSeen !== false,
    allowEmailPhoneDiscovery: myProfile.privacySettings?.allowEmailPhoneDiscovery !== false
  };

  const makeToggleRow = (title, subtitle, checked, onChange) => {
    const chk = el("input", { type: "checkbox", checked });
    chk.addEventListener("change", () => onChange(chk.checked));
    return el("label", { class: "settings-switch-row" },
      el("div", { class: "settings-switch-text" },
        el("div", { class: "settings-switch-title", text: title }),
        subtitle ? el("div", { class: "settings-switch-sub", text: subtitle }) : null
      ),
      chk
    );
  };

  const makeSettingsItem = ({ icon, title, subtitle, tint = "", danger = false, onClick, badge = "" }) => {
    return el("button", {
      type: "button",
      class: `settings-list-item${danger ? " danger" : ""}`,
      onclick: onClick
    },
      el("span", {
        class: `settings-item-icon${tint ? " accent" : ""}${danger ? " danger" : ""}`
      }, svgIcon(icon, { size: 20 })),
      el("div", { class: "settings-item-copy" },
        el("div", { class: "settings-item-title-row" },
          el("span", { class: "settings-item-title", text: title }),
          badge ? el("span", { class: "settings-item-badge", text: badge }) : null
        ),
        subtitle ? el("div", { class: "settings-item-sub", text: subtitle }) : null
      ),
      el("span", { class: "settings-item-arrow", "aria-hidden": "true" },
        svgIcon("chevronDown", { size: 16 })
      )
    );
  };

  const go = (page) => {
    currentPage = page;
    renderPage();
  };

  const renderSubHeader = (title) => {
    clear(navBar);
    navBar.classList.remove("hidden");
    navBar.appendChild(el("button", {
      type: "button",
      class: "icon-btn",
      "aria-label": isEn ? "Back" : "رجوع",
      onclick: () => go("MAIN")
    }, svgIcon("back", { size: 20 })));
    navBar.appendChild(el("span", { class: "settings-sub-title", text: title }));
  };

  const renderMain = () => {
    navBar.classList.add("hidden");
    clear(pageBody);
    clear(footerWrap);

    const activeName = myProfile.displayName || "";
    const activeEmail = myProfile.email || "";
    const profileSub = activeEmail
      ? (activeName ? `${activeName} • ${activeEmail}` : activeEmail)
      : (isEn ? "Name, bio, phone & avatar" : "الاسم، النبذة، الهاتف والصورة");

    const comfort = loadComfortPrefs();
    const volumePct = loadNotificationVolume();
    const notifSub = !comfort.browserNotifications && !comfort.messageSound
      ? (isEn ? "Alerts & chime off" : "الإشعارات والصوت متوقفة")
      : !comfort.messageSound || volumePct === 0
        ? (isEn ? "Silent • Browser alerts only" : "صامت • إشعارات بصرية فقط")
        : (isEn ? `Enabled • Volume ${volumePct}%` : `مفعلة • مستوى الصوت ${volumePct}%`);

    const aiCtrls = loadAiControlPrefs();
    const autoReply = loadAutoReplyPrefs();
    const transLang = loadTranslationLanguage();
    const fontScale = loadFontScale();
    const fontLabel = fontScale === "sm"
      ? (isEn ? "Small" : "صغير")
      : fontScale === "lg"
        ? (isEn ? "Large" : "كبير")
        : (isEn ? "Medium" : "متوسط");

    // 1. Edit Profile
    pageBody.appendChild(makeSettingsItem({
      icon: "user",
      title: isEn ? "Edit Profile" : "تعديل الملف الشخصي",
      subtitle: profileSub,
      onClick: () => go("PROFILE")
    }));

    // 2. App Language & Appearance
    pageBody.appendChild(makeSettingsItem({
      icon: "globe",
      title: isEn ? "App Language & Appearance" : "لغة التطبيق والمظهر",
      subtitle: `${isEn ? "English" : "العربية"} • ${theme === "dark" ? (isEn ? "Dark" : "داكن") : (isEn ? "Light" : "فاتح")} • ${fontLabel}`,
      tint: "accent",
      onClick: () => go("APPEARANCE")
    }));

    // 3. Translation Language
    pageBody.appendChild(makeSettingsItem({
      icon: "chat",
      title: isEn ? "Translation Language" : "لغة الترجمة الافتراضية",
      subtitle: isEn ? `Current: ${transLang}` : `اللغة الحالية: ${transLang}`,
      tint: "accent",
      onClick: () => go("TRANSLATION")
    }));

    // 4. Nova AI
    pageBody.appendChild(makeSettingsItem({
      icon: "sparkles",
      title: isEn ? "Nova AI Assistant" : "مساعد Nova AI",
      subtitle: APP_CONFIG.aiProxyBaseUrl?.trim()
        ? (isEn ? "Connected via cloud proxy" : "متصل عبر الخادم السحابي")
        : (isEn ? "Requires cloud-ai-proxy on web" : "يتطلب ربط cloud-ai-proxy على الويب"),
      tint: "accent",
      onClick: () => {
        closeModal();
        onOpenNovaAi?.();
      }
    }));

    // 5. Security & Privacy
    pageBody.appendChild(makeSettingsItem({
      icon: "shield",
      title: isEn ? "Security & Privacy" : "الخصوصية والأمان",
      subtitle: isEn ? "Read receipts, online status, Vault PIN & auto-lock" : "مؤشرات القراءة، الظهور، رمز الخزنة والقفل التلقائي",
      onClick: () => go("PRIVACY")
    }));

    // 6. AI Suggestions & Writing Assistant Card (exact match to Android SettingsScreen.kt)
    const aiCard = el("div", { class: "settings-ai-card" },
      el("div", {
        class: "settings-ai-card-title",
        text: isEn ? "AI Suggestions & Writing Assistant" : "الذكاء الاصطناعي وتخصيص الاقتراحات"
      }),
      makeToggleRow(
        isEn ? "AI Writing & Proofread tools" : "تعديل الكتابة والتصحيح الإملائي في الدردشة",
        isEn ? "Show or hide rewrite chips & AI compose icon" : "إظهار أو إخفاء شريط إعادة الصياغة وأيقونة AI في حقل الكتابة",
        aiCtrls.composerRewrite,
        (v) => saveAiControlPrefs({ ...loadAiControlPrefs(), composerRewrite: v })
      ),
      el("div", { class: "settings-card-divider" }),
      makeToggleRow(
        isEn ? "Smart reply suggestions" : "اقتراحات الردود الذكية",
        isEn ? "Show quick reply suggestions on messages" : "إظهار أو إخفاء اقتراحات الرد على الرسائل",
        aiCtrls.smartSuggestions,
        (v) => saveAiControlPrefs({ ...loadAiControlPrefs(), smartSuggestions: v })
      ),
      el("div", { class: "settings-card-divider" }),
      makeToggleRow(
        isEn ? "Auto date & task reminders" : "التقاط المواعيد والمهام تلقائياً",
        isEn ? "Suggest saving dates/tasks as reminders" : "اقتراح تحويل المواعيد والمهام إلى تذكيرات بنقرة واحدة",
        aiCtrls.autoScheduleReminders,
        (v) => saveAiControlPrefs({ ...loadAiControlPrefs(), autoScheduleReminders: v })
      )
    );
    pageBody.appendChild(aiCard);

    // 7. Smart Away Auto-Reply
    pageBody.appendChild(makeSettingsItem({
      icon: "reply",
      title: isEn ? "Smart Away Auto-Reply" : "الرد التلقائي الذكي (وضع الغياب)",
      subtitle: autoReply.enabled
        ? (isEn ? `Active • ${autoReply.rules.length} keyword rules` : `مفعل • ${autoReply.rules.length} قواعد بالكلمات المفتاحية`)
        : (isEn ? "Off • Auto-reply when away or busy" : "متوقف • إرسال رد تلقائي ذكي عند انشغالك"),
      tint: "accent",
      onClick: () => go("AUTO_REPLY")
    }));

    // 8. Notifications
    pageBody.appendChild(makeSettingsItem({
      icon: "bell",
      title: isEn ? "Notifications" : "الإشعارات والأصوات",
      subtitle: notifSub,
      onClick: () => go("NOTIFICATIONS")
    }));

    // 9. Invite Friends (QR & Link)
    pageBody.appendChild(makeSettingsItem({
      icon: "qr",
      title: isEn ? "Invite Friends (QR & Link)" : "دعوة الأصدقاء (QR ورابط مباشر)",
      subtitle: myInviteCode
        ? (isEn ? `Code: ${myInviteCode} • Share QR or link` : `كودك: ${myInviteCode} • شارك البطاقة أو الرابط`)
        : (isEn ? "Share your QR card or invite link with friends" : "شارك بطاقة دعوتك أو رابطك الشخصي بسهولة"),
      tint: "accent",
      onClick: () => go("INVITE_QR")
    }));

    // 10. Linked Devices
    pageBody.appendChild(makeSettingsItem({
      icon: "hub",
      title: isEn ? "Linked Devices" : "الحسابات والأجهزة المرتبطة",
      subtitle: isEn ? "View & manage companion devices" : "إدارة الأجهزة المرتبطة بحسابك",
      tint: "accent",
      onClick: () => {
        closeModal();
        onOpenLinkedDevices?.();
      }
    }));

    // 11. Storage Manager
    pageBody.appendChild(makeSettingsItem({
      icon: "folder",
      title: isEn ? "Storage Manager" : "إدارة المساحة والتخزين",
      subtitle: isEn ? "Scan browser storage & safely clear cache" : "فحص مساحة المتصفح وتنظيف الملفات المؤقتة بأمان",
      tint: "accent",
      onClick: () => go("STORAGE")
    }));

    // 12. About
    pageBody.appendChild(makeSettingsItem({
      icon: "info",
      title: isEn ? "About NovaChat" : "عن NovaChat",
      subtitle: isEn ? "Web v1.7 • Android v1.5.0 (22) • Privacy Policy" : "ويب v1.7 • أندرويد v1.5.0 (22) • سياسة الخصوصية",
      onClick: () => go("ABOUT")
    }));

    pageBody.appendChild(el("div", { class: "settings-list-divider" }));

    // 13. Sign Out
    pageBody.appendChild(makeSettingsItem({
      icon: "close",
      title: t("logout"),
      subtitle: isEn ? "Sign out to switch accounts on this device" : "الخروج للدخول بحساب مختلف على هذا الجهاز",
      danger: true,
      onClick: () => go("SIGN_OUT_CONFIRM")
    }));

    pageBody.appendChild(el("div", {
      class: "settings-version-foot",
      dir: "ltr",
      text: "NovaChat Web v1.7 • Android v1.5.0 (22)"
    }));
  };

  const renderProfile = () => {
    renderSubHeader(isEn ? "Edit Profile" : "تعديل الملف الشخصي");
    clear(pageBody);
    clear(footerWrap);

    pageBody.appendChild(
      el("div", { style: { display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" } },
        avatarHolder,
        el("div", { style: { flex: "1", minWidth: "0" } },
          el("div", { style: { fontWeight: "700", fontSize: "16px" }, text: myProfile.displayName }),
          el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, dir: "ltr", text: myProfile.email || "" }),
          myInviteCode
            ? el("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" } },
                el("span", { style: { fontSize: "12px", color: "var(--accent)", fontWeight: "700" }, dir: "ltr", text: myInviteCode }),
                el("button", {
                  type: "button",
                  class: "btn btn-secondary btn-xs",
                  style: { minHeight: "28px", padding: "0 8px", fontSize: "11px" },
                  text: isEn ? "Copy" : "نسخ",
                  onclick: async () => {
                    await navigator.clipboard?.writeText(myInviteCode).catch(() => {});
                    showToast(t("copied"));
                  }
                })
              )
            : null
        ),
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-xs",
          text: isEn ? "Photo" : "صورة",
          onclick: () => photoInput.click()
        })
      )
    );
    pageBody.appendChild(el("div", { class: "field" }, el("label", { text: t("displayName") }), nameInput));
    pageBody.appendChild(el("div", { class: "field" }, el("label", { text: t("bioLabel") }), bioInput));
    pageBody.appendChild(el("div", { class: "field" }, el("label", { text: t("phoneLabel") }), phoneInput));

    const saveBtn = el("button", {
      class: "btn btn-primary btn-full",
      type: "button",
      text: t("save"),
      onclick: async () => {
        saveBtn.disabled = true;
        try {
          const upd = {
            displayName: nameInput.value,
            status: bioInput.value,
            phoneNumber: phoneInput.value
          };
          if (pendingPhotoBase64 !== undefined) upd.profilePhotoBase64 = pendingPhotoBase64;
          const fresh = await saveUserProfileUpdates(myProfile.userId, upd);
          if (fresh) onProfileUpdated(fresh);
          showToast(t("profileSaved"));
          go("MAIN");
        } catch {
          showToast(t("errorGeneric"));
        } finally {
          saveBtn.disabled = false;
        }
      }
    });
    footerWrap.appendChild(saveBtn);
  };

  const renderAppearance = () => {
    renderSubHeader(isEn ? "App Language & Appearance" : "لغة التطبيق والمظهر");
    clear(pageBody);
    clear(footerWrap);

    const currentScale = loadFontScale();
    pageBody.appendChild(el("div", { class: "section-label", text: isEn ? "Interface Language" : "لغة الواجهة" }));
    pageBody.appendChild(el("div", { style: { display: "flex", gap: "8px", marginBottom: "14px" } },
      el("button", {
        type: "button",
        class: `btn ${lang === "ar" ? "btn-primary" : "btn-secondary"}`,
        style: { flex: "1" },
        text: "العربية",
        onclick: () => { onSetLang("ar"); closeModal(); }
      }),
      el("button", {
        type: "button",
        class: `btn ${lang === "en" ? "btn-primary" : "btn-secondary"}`,
        style: { flex: "1" },
        text: "English",
        onclick: () => { onSetLang("en"); closeModal(); }
      })
    ));

    pageBody.appendChild(el("div", { class: "section-label", text: isEn ? "Theme" : "المظهر" }));
    pageBody.appendChild(el("div", { style: { display: "flex", gap: "8px", marginBottom: "14px" } },
      el("button", {
        type: "button",
        class: `btn ${theme === "dark" ? "btn-primary" : "btn-secondary"}`,
        style: { flex: "1" },
        text: isEn ? "Dark" : "داكن",
        onclick: () => { onSetTheme("dark"); closeModal(); }
      }),
      el("button", {
        type: "button",
        class: `btn ${theme === "light" ? "btn-primary" : "btn-secondary"}`,
        style: { flex: "1" },
        text: isEn ? "Light" : "فاتح",
        onclick: () => { onSetTheme("light"); closeModal(); }
      })
    ));

    pageBody.appendChild(el("div", { class: "section-label", text: isEn ? "Message Font Size" : "حجم خط الرسائل" }));
    const fontRow = el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" } });
    for (const [id, ar, en] of [["sm", "صغير", "Small"], ["md", "متوسط", "Medium"], ["lg", "كبير", "Large"]]) {
      fontRow.appendChild(el("button", {
        type: "button",
        class: `chip${currentScale === id ? " active" : ""}`,
        style: { justifyContent: "center", minHeight: "42px" },
        text: isEn ? en : ar,
        onclick: () => {
          applyFontScale(id);
          renderAppearance();
          showToast(isEn ? "Font size updated." : "تم تحديث حجم الخط.");
        }
      }));
    }
    pageBody.appendChild(fontRow);
  };

  const renderTranslation = () => {
    renderSubHeader(isEn ? "Translation Language" : "لغة الترجمة الافتراضية");
    clear(pageBody);
    clear(footerWrap);

    const selected = loadTranslationLanguage();
    const list = el("div", { class: "settings-radio-list" });
    for (const langName of TRANSLATION_LANGUAGES) {
      const active = langName === selected;
      list.appendChild(el("button", {
        type: "button",
        class: `settings-radio-item${active ? " active" : ""}`,
        onclick: () => {
          saveTranslationLanguage(langName);
          showToast(isEn ? `Translation language set: ${langName}` : `تم تعيين لغة الترجمة: ${langName}`);
          go("MAIN");
        }
      },
        el("span", { class: `settings-radio-dot${active ? " active" : ""}` }),
        el("span", { text: langName })
      ));
    }
    pageBody.appendChild(list);
  };

  const renderPrivacy = () => {
    renderSubHeader(isEn ? "Security & Privacy" : "الخصوصية والأمان");
    clear(pageBody);
    clear(footerWrap);

    const comfort = loadComfortPrefs();
    pageBody.appendChild(el("div", { class: "section-label", text: isEn ? "Synced Privacy Preferences" : "إعدادات الخصوصية (متزامنة مع أندرويد)" }));
    pageBody.appendChild(makeToggleRow(
      isEn ? "Read Receipts (Blue ticks)" : "مؤشرات القراءة (الصحّين الزرقاء)",
      isEn ? "Let others know when you read their messages" : "إعلام الآخرين عند قراءتك لرسائلهم",
      priv.readReceipts,
      (v) => { priv.readReceipts = v; }
    ));
    pageBody.appendChild(makeToggleRow(
      isEn ? "Show Online Status" : "إظهار حالة الاتصال الآن",
      "",
      priv.showOnlineStatus,
      (v) => { priv.showOnlineStatus = v; }
    ));
    pageBody.appendChild(makeToggleRow(
      isEn ? "Show Last Seen" : "إظهار آخر ظهور",
      "",
      priv.showLastSeen,
      (v) => { priv.showLastSeen = v; }
    ));
    pageBody.appendChild(makeToggleRow(
      isEn ? "Allow Email/Phone Discovery" : "السماح بالعثور عليّ بالبريد/الهاتف",
      "",
      priv.allowEmailPhoneDiscovery,
      (v) => { priv.allowEmailPhoneDiscovery = v; }
    ));

    pageBody.appendChild(el("div", { class: "section-label", style: { marginTop: "12px" }, text: isEn ? "Vault & Comfort" : "الخزنة والأمان على الويب" }));
    pageBody.appendChild(makeToggleRow(
      isEn ? "Auto-lock vault when leaving tab" : "قفل الخزنة تلقائياً عند مغادرة التبويب",
      isEn ? "Hides locked chats immediately when you switch tabs" : "يخفي المحادثات المقفلة فور انتقالك لتبويب آخر",
      comfort.autoLockVault,
      (v) => saveComfortPrefs({ ...loadComfortPrefs(), autoLockVault: v })
    ));

    const tools = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" } });
    if (vaultUnlocked) {
      tools.appendChild(el("button", {
        type: "button",
        class: "btn btn-danger btn-full",
        onclick: () => {
          onLockVaultNow?.();
          closeModal();
        }
      }, svgIcon("lock", { size: 16 }), el("span", { text: isEn ? "Lock Vault Now" : "قفل الخزنة الآن" })));
    }
    tools.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-full",
      onclick: () => {
        closeModal();
        onOpenVaultPin?.();
      }
    }, svgIcon("lock", { size: 16 }), el("span", { text: isEn ? "Locked Vault PIN" : "رمز قفل الخزنة (PIN)" })));
    tools.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-full",
      onclick: () => {
        closeModal();
        onOpenLinkedDevices?.();
      }
    }, svgIcon("qr", { size: 16 }), el("span", { text: isEn ? "Linked Devices" : "الأجهزة المرتبطة" })));
    pageBody.appendChild(tools);

    const saveBtn = el("button", {
      type: "button",
      class: "btn btn-primary btn-full",
      text: isEn ? "Save Privacy Settings" : "حفظ إعدادات الخصوصية",
      onclick: async () => {
        saveBtn.disabled = true;
        try {
          const fresh = await savePrivacySettings(myProfile.userId, priv);
          if (fresh) onProfileUpdated(fresh);
          showToast(t("profileSaved"));
          go("MAIN");
        } catch {
          showToast(t("errorGeneric"));
        } finally {
          saveBtn.disabled = false;
        }
      }
    });
    footerWrap.appendChild(saveBtn);
  };

  const renderAutoReply = () => {
    renderSubHeader(isEn ? "Smart Away Auto-Reply" : "الرد التلقائي الذكي (وضع الغياب)");
    clear(pageBody);
    clear(footerWrap);

    let draft = loadAutoReplyPrefs();
    const defaultMsgInput = el("textarea", {
      class: "input",
      rows: "3",
      placeholder: isEn ? "Default away reply..." : "الرسالة الافتراضية..."
    });
    defaultMsgInput.value = draft.defaultMessage;

    const kwInput = el("input", {
      class: "input",
      type: "text",
      placeholder: isEn ? "If message contains..." : "إذا احتوت الرسالة على..."
    });
    const repInput = el("input", {
      class: "input",
      type: "text",
      placeholder: isEn ? "Reply with..." : "أرسل الرد..."
    });

    const rulesBox = el("div", { class: "settings-rules-list" });
    const renderRules = () => {
      clear(rulesBox);
      if (!draft.rules.length) {
        rulesBox.appendChild(el("div", {
          style: { fontSize: "12px", color: "var(--text-secondary)", padding: "8px 0" },
          text: isEn ? "No keyword rules added yet." : "لا توجد قواعد بالكلمات المفتاحية بعد."
        }));
        return;
      }
      draft.rules.forEach((rule, idx) => {
        rulesBox.appendChild(el("div", { class: "settings-rule-card" },
          el("div", { style: { flex: "1", minWidth: "0" } },
            el("div", { style: { fontWeight: "700", fontSize: "12.5px" }, text: `🔑 ${rule.keyword}` }),
            el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, text: `↪ ${rule.reply}` })
          ),
          el("button", {
            type: "button",
            class: "icon-btn",
            "aria-label": isEn ? "Delete rule" : "حذف القاعدة",
            onclick: () => {
              draft.rules = draft.rules.filter((_, i) => i !== idx);
              renderRules();
            }
          }, svgIcon("trash", { size: 16 }))
        ));
      });
    };

    pageBody.appendChild(makeToggleRow(
      isEn ? "Enable Smart Away Auto-Reply" : "تفعيل الرد التلقائي عند الغياب",
      isEn ? "Saved locally in this browser" : "يُحفظ محلياً في هذا المتصفح",
      draft.enabled,
      (v) => { draft.enabled = v; }
    ));

    pageBody.appendChild(el("div", { class: "field", style: { marginTop: "10px" } },
      el("label", { text: isEn ? "Default away reply" : "الرسالة الافتراضية" }),
      defaultMsgInput
    ));

    pageBody.appendChild(el("div", { class: "section-label", text: isEn ? "Keyword Rules" : "قواعد الكلمات المفتاحية" }));
    pageBody.appendChild(rulesBox);
    renderRules();

    pageBody.appendChild(el("div", { class: "settings-rule-add" },
      kwInput,
      repInput,
      el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        text: isEn ? "+ Add Rule" : "+ إضافة قاعدة",
        onclick: () => {
          const kw = kwInput.value.trim();
          const rep = repInput.value.trim();
          if (!kw || !rep) {
            showToast(isEn ? "Enter both keyword and reply." : "أدخل الكلمة المفتاحية ونص الرد.");
            return;
          }
          draft.rules = [...draft.rules, { keyword: kw, reply: rep }];
          kwInput.value = "";
          repInput.value = "";
          renderRules();
        }
      })
    ));

    pageBody.appendChild(el("div", {
      class: "info-box",
      style: { marginTop: "10px" },
      text: isEn
        ? "Note: On the web version, away auto-reply settings are stored in this browser. Full background auto-reply runs inside the Android app."
        : "ملاحظة: في نسخة الويب تُحفظ قواعد الرد التلقائي داخل هذا المتصفح. التشغيل في الخلفية الكاملة متاح داخل تطبيق أندرويد."
    }));

    footerWrap.appendChild(el("button", {
      type: "button",
      class: "btn btn-primary btn-full",
      text: t("save"),
      onclick: () => {
        draft.defaultMessage = defaultMsgInput.value.trim() || "أنا غير متاح حالياً، سأرد عليك فور عودتي.";
        saveAutoReplyPrefs(draft);
        showToast(isEn ? "Auto-reply settings saved." : "تم حفظ إعدادات الرد التلقائي.");
        go("MAIN");
      }
    }));
  };

  const renderNotifications = () => {
    renderSubHeader(isEn ? "Notifications" : "الإشعارات والأصوات");
    clear(pageBody);
    clear(footerWrap);

    const comfort = loadComfortPrefs();
    let volumePct = loadNotificationVolume();

    if ("Notification" in window) {
      const perm = Notification.permission;
      const permLabel = perm === "granted"
        ? (isEn ? "Browser Alerts (Allowed)" : "إشعارات المتصفح (مفعّلة)")
        : perm === "denied"
          ? (isEn ? "Browser Alerts (Blocked)" : "إشعارات المتصفح (محظورة من المتصفح)")
          : (isEn ? "Browser Alerts" : "إشعارات المتصفح");
      pageBody.appendChild(makeToggleRow(
        permLabel,
        isEn ? "While NovaChat Web tab is open" : "أثناء بقاء تبويب الموقع مفتوحاً",
        comfort.browserNotifications && perm === "granted",
        async (v) => {
          if (v && Notification.permission === "default") {
            const res = await Notification.requestPermission().catch(() => "default");
            saveComfortPrefs({ ...loadComfortPrefs(), browserNotifications: res === "granted" });
            showToast(res === "granted"
              ? (isEn ? "Browser alerts enabled!" : "تم تفعيل إشعارات المتصفح!")
              : (isEn ? "Permission not granted." : "لم يتم منح إذن الإشعارات."));
            renderNotifications();
            return;
          }
          if (v && Notification.permission === "denied") {
            showToast(isEn ? "Allow notifications from browser site settings." : "يرجى السماح بالإشعارات من إعدادات الموقع في المتصفح.");
            renderNotifications();
            return;
          }
          saveComfortPrefs({ ...loadComfortPrefs(), browserNotifications: v });
        }
      ));
    }

    pageBody.appendChild(makeToggleRow(
      isEn ? "Message Chime Sound" : "نغمة لطيفة للرسائل الجديدة",
      isEn ? "Plays a subtle chime when a message arrives" : "تشغيل نغمة هادئة عند وصول رسالة جديدة",
      comfort.messageSound,
      (v) => {
        saveComfortPrefs({ ...loadComfortPrefs(), messageSound: v });
        if (v) onPlayTestSound?.();
      }
    ));

    // Real Volume slider matching Android SettingsScreen.kt (0-100%)
    const volValueEl = el("span", { style: { fontWeight: "700", color: "var(--accent)", fontSize: "14px" }, text: `${volumePct}%` });
    const volSlider = el("input", {
      type: "range",
      min: "0",
      max: "100",
      value: String(volumePct),
      class: "settings-range"
    });
    volSlider.addEventListener("input", () => {
      volumePct = saveNotificationVolume(volSlider.value);
      volValueEl.textContent = `${volumePct}%`;
    });

    pageBody.appendChild(el("div", { class: "settings-volume-card" },
      el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } },
        el("span", { style: { fontWeight: "600", fontSize: "13.5px" }, text: isEn ? "Notification Volume" : "مستوى صوت الإشعارات" }),
        volValueEl
      ),
      volSlider,
      el("button", {
        type: "button",
        class: "btn btn-secondary btn-xs",
        style: { marginTop: "8px" },
        text: isEn ? "Test Chime" : "تجربة النغمة",
        onclick: () => onPlayTestSound?.()
      })
    ));

    pageBody.appendChild(makeToggleRow(
      isEn ? "Auto-send due scheduled messages" : "إرسال الرسائل المجدولة تلقائياً عند فتح الموقع",
      isEn ? "Sends pending messages when the scheduled time arrives" : "يرسل الرسائل المجدولة تلقائياً عند حلول وقتها",
      comfort.autoSendScheduled,
      (v) => saveComfortPrefs({ ...loadComfortPrefs(), autoSendScheduled: v })
    ));

    pageBody.appendChild(el("div", {
      class: "info-box",
      style: { marginTop: "10px" },
      text: isEn
        ? "Locked chat content is always hidden in browser notifications."
        : "محتوى المحادثات المقفلة يُخفى دائماً داخل إشعارات المتصفح."
    }));
  };

  const renderInviteQr = () => {
    renderSubHeader(isEn ? "Invite Friends (QR & Link)" : "دعوة الأصدقاء (QR ورابط مباشر)");
    clear(pageBody);
    clear(footerWrap);

    const inviteUrl = `${window.location.origin}${window.location.pathname}?invite=${encodeURIComponent(myInviteCode || "")}`;
    const canvas = el("canvas", { class: "settings-qr-canvas", width: "210", height: "210" });
    try {
      renderQrCanvas(myInviteCode || inviteUrl, canvas, 210);
    } catch {
      // fallback silently if QR fails
    }

    pageBody.appendChild(el("div", { class: "settings-qr-card" },
      canvas,
      el("div", { style: { fontWeight: "700", fontSize: "15px", marginTop: "10px" }, text: myProfile.displayName || "NovaChat" }),
      el("div", { style: { fontSize: "16px", fontWeight: "800", color: "var(--accent)", letterSpacing: "1px", marginTop: "4px" }, dir: "ltr", text: myInviteCode || "—" }),
      el("div", { style: { fontSize: "12px", color: "var(--text-secondary)", marginTop: "6px", textAlign: "center" }, text: isEn ? "Share your code or link so friends can message you directly." : "شارك كود الدعوة أو الرابط مع أصدقائك ليتواصلوا معك مباشرةً." })
    ));

    const actions = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" } });
    actions.appendChild(el("button", {
      type: "button",
      class: "btn btn-primary btn-full",
      onclick: async () => {
        await navigator.clipboard?.writeText(myInviteCode || inviteUrl).catch(() => {});
        showToast(t("copied"));
      }
    }, svgIcon("copy", { size: 16 }), el("span", { text: isEn ? "Copy Invite Code" : "نسخ كود الدعوة" })));

    actions.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-full",
      onclick: async () => {
        await navigator.clipboard?.writeText(inviteUrl).catch(() => {});
        showToast(isEn ? "Invite link copied!" : "تم نسخ رابط الدعوة!");
      }
    }, svgIcon("link", { size: 16 }), el("span", { text: isEn ? "Copy Direct Link" : "نسخ الرابط المباشر" })));

    if (navigator.share) {
      actions.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        text: isEn ? "Share Invite" : "مشاركة الدعوة",
        onclick: () => navigator.share({
          title: "NovaChat",
          text: isEn ? `Chat with me on NovaChat! Code: ${myInviteCode}` : `تواصل معي على NovaChat! كود الدعوة: ${myInviteCode}`,
          url: inviteUrl
        }).catch(() => {})
      }));
    }
    pageBody.appendChild(actions);
  };

  const renderStorage = () => {
    renderSubHeader(isEn ? "Storage Manager" : "إدارة المساحة والتخزين");
    clear(pageBody);
    clear(footerWrap);

    const statsBox = el("div", { class: "settings-storage-card" },
      el("div", { style: { fontSize: "13px", color: "var(--text-secondary)" }, text: isEn ? "Scanning browser storage..." : "جاري فحص مساحة المتصفح..." })
    );
    pageBody.appendChild(statsBox);

    const scanStorage = async () => {
      let usageText = "—";
      let quotaText = "—";
      let cacheEntries = 0;
      let cacheCount = 0;
      const localBytes = estimateLocalStorageBytes();

      try {
        if (navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          usageText = formatBytes(est.usage || 0);
          quotaText = formatBytes(est.quota || 0);
        }
      } catch {
        // ignore
      }
      try {
        if (window.caches?.keys) {
          const keys = await caches.keys();
          cacheCount = keys.length;
          for (const k of keys) {
            const c = await caches.open(k);
            const items = await c.keys();
            cacheEntries += items.length;
          }
        }
      } catch {
        // ignore
      }

      clear(statsBox);
      const makeStatRow = (label, value) => el("div", { class: "settings-stat-row" },
        el("span", { style: { color: "var(--text-secondary)", fontSize: "13px" }, text: label }),
        el("span", { style: { fontWeight: "700", fontSize: "13px" }, dir: "ltr", text: value })
      );
      statsBox.appendChild(makeStatRow(isEn ? "Browser Storage Used" : "المساحة المستخدمة في المتصفح", usageText));
      statsBox.appendChild(makeStatRow(isEn ? "Available Quota" : "السعة المتاحة", quotaText));
      statsBox.appendChild(makeStatRow(isEn ? "Cached App Files" : "ملفات الكاش المؤقتة", `${cacheEntries} (${cacheCount})`));
      statsBox.appendChild(makeStatRow(isEn ? "Local Preferences" : "الإعدادات المحلية", formatBytes(localBytes)));
    };
    scanStorage();

    pageBody.appendChild(el("div", {
      class: "info-box",
      style: { marginTop: "10px" },
      text: isEn
        ? "Clearing cache removes only temporary browser files and never deletes any cloud messages."
        : "مسح الكاش يزيل الملفات المؤقتة من المتصفح فقط ولا يحذف أي رسالة من السحابة."
    }));

    pageBody.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-full",
      style: { marginTop: "10px" },
      onclick: async () => {
        onClearMemoryCache?.();
        if (window.caches?.keys) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        showToast(isEn ? "Cache cleared!" : "تم مسح الكاش بنجاح!");
        scanStorage();
      }
    }, svgIcon("trash", { size: 16 }), el("span", { text: isEn ? "Clear App & Media Cache" : "مسح كاش التطبيق والوسائط" })));

    const mutedCount = loadMutedMomentAuthors().length;
    if (mutedCount > 0) {
      pageBody.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        style: { marginTop: "8px" },
        text: isEn ? `Unmute All Moments (${mutedCount})` : `إلغاء كتم جميع اللحظات (${mutedCount})`,
        onclick: () => {
          clearAllMutedMoments();
          onMomentsChanged?.();
          renderStorage();
          showToast(isEn ? "All moments unmuted." : "تم إلغاء كتم جميع اللحظات.");
        }
      }));
    }
  };

  const renderAbout = () => {
    renderSubHeader(isEn ? "About NovaChat" : "عن NovaChat");
    clear(pageBody);
    clear(footerWrap);

    pageBody.appendChild(el("div", { class: "settings-qr-card" },
      el("div", { style: { fontSize: "20px", fontWeight: "800", color: "var(--accent)" }, text: "NovaChat" }),
      el("div", { style: { fontSize: "13px", marginTop: "6px" }, dir: "ltr", text: "Web v1.7 • Android v1.5.0 (22)" }),
      el("div", {
        style: { fontSize: "12.5px", color: "var(--text-secondary)", marginTop: "8px", textAlign: "center" },
        text: isEn
          ? "Encrypted messaging synced in real time with your Android app via Firebase."
          : "مراسلة مشفّرة ومتزامنة لحظياً مع تطبيق أندرويد عبر Firebase."
      })
    ));

    if (deferredInstallPrompt) {
      pageBody.appendChild(el("button", {
        type: "button",
        class: "btn btn-primary btn-full",
        style: { marginTop: "10px" },
        text: `📲 ${t("installPwa")}`,
        onclick: async () => {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice.catch(() => {});
          closeModal();
        }
      }));
    }

    pageBody.appendChild(el("a", {
      href: APP_CONFIG.privacyPolicyUrl,
      target: "_blank",
      rel: "noopener noreferrer",
      class: "btn btn-secondary btn-full",
      style: { marginTop: "8px" },
      text: t("privacyPolicy")
    }));
  };

  const renderSignOutConfirm = () => {
    renderSubHeader(t("logout"));
    clear(pageBody);
    clear(footerWrap);

    pageBody.appendChild(el("div", {
      class: "info-box",
      text: isEn
        ? "Sign out of NovaChat Web on this browser? Your cloud messages remain completely safe."
        : "هل تريد تسجيل الخروج من الموقع على هذا المتصفح؟ جميع محادثاتك ورسائلك تبقى محفوظة في السحابة بأمان."
    }));
    footerWrap.appendChild(el("div", { style: { display: "flex", gap: "8px", width: "100%" } },
      el("button", {
        type: "button",
        class: "btn btn-secondary",
        style: { flex: "1" },
        text: isEn ? "Cancel" : "إلغاء",
        onclick: () => go("MAIN")
      }),
      el("button", {
        type: "button",
        class: "btn btn-danger",
        style: { flex: "1" },
        text: t("logout"),
        onclick: async () => {
          closeModal();
          await logoutUser();
        }
      })
    ));
  };

  const renderPage = () => {
    if (currentPage === "PROFILE") return renderProfile();
    if (currentPage === "APPEARANCE") return renderAppearance();
    if (currentPage === "TRANSLATION") return renderTranslation();
    if (currentPage === "PRIVACY") return renderPrivacy();
    if (currentPage === "AUTO_REPLY") return renderAutoReply();
    if (currentPage === "NOTIFICATIONS") return renderNotifications();
    if (currentPage === "INVITE_QR") return renderInviteQr();
    if (currentPage === "STORAGE") return renderStorage();
    if (currentPage === "ABOUT") return renderAbout();
    if (currentPage === "SIGN_OUT_CONFIRM") return renderSignOutConfirm();
    return renderMain();
  };

  container.appendChild(photoInput);
  container.appendChild(navBar);
  container.appendChild(pageBody);
  container.appendChild(footerWrap);

  renderPage();
  openModal({
    title: t("settingsTitle"),
    bodyNodes: [container],
    footerNodes: []
  });
}

export function openChannelPollModal({ isEn = false, channel, myProfile }) {
  const qInput = el("input", {
    type: "text",
    class: "input",
    maxlength: "240",
    placeholder: isEn ? "Poll question..." : "سؤال الاستطلاع..."
  });
  const optInputs = [0, 1, 2, 3].map((i) => el("input", {
    type: "text",
    class: "input",
    maxlength: "120",
    placeholder: isEn ? `Option ${i + 1}${i >= 2 ? " (optional)" : ""}` : `الخيار ${i + 1}${i >= 2 ? " (اختياري)" : ""}`
  }));
  const anonChk = el("input", { type: "checkbox", checked: true });

  openModal({
    title: isEn ? "New Channel Poll" : "استطلاع جديد في القناة",
    bodyNodes: [
      el("div", { class: "prod-form" },
        qInput,
        ...optInputs,
        el("label", { class: "toggle-row", style: { marginTop: "4px" } },
          el("span", { text: isEn ? "Anonymous voting" : "تصويت مجهول الهوية" }),
          anonChk
        )
      )
    ],
    footerNodes: [
      el("button", { type: "button", class: "btn btn-secondary", text: isEn ? "Cancel" : "إلغاء", onclick: closeModal }),
      el("button", {
        type: "button",
        class: "btn btn-primary",
        text: isEn ? "Publish Poll" : "نشر الاستطلاع",
        onclick: async () => {
          const question = qInput.value.trim();
          const options = optInputs.map((n) => n.value.trim()).filter(Boolean);
          if (!question || options.length < 2) {
            showToast(isEn ? "Enter a question and at least 2 options." : "أدخل سؤالاً وخيارين على الأقل.");
            return;
          }
          try {
            await publishChannelPoll(channel, myProfile, { question, options, isAnonymous: anonChk.checked });
            closeModal();
            showToast(isEn ? "Poll published!" : "تم نشر الاستطلاع!");
          } catch {
            showToast(isEn ? "Could not publish poll." : "تعذر نشر الاستطلاع.");
          }
        }
      })
    ]
  });
}
