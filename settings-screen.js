/**
 * NovaChat Web — Full Settings Screen & Channel Poll Modal (Batch 5, v13)
 * Zero innerHTML/XSS. Mirrors Android SettingsScreen.kt & ChannelScreen.kt:
 *  - Tabbed Settings: Account, Appearance (Theme/Lang/Font Size), Privacy (synced to Firestore), Storage & Cache
 *  - Profile photo upload directly from browser
 *  - Vault PIN & Linked Devices shortcuts
 *  - Clear browser cache / PWA install / Privacy Policy / Logout
 *  - Channel Poll Composer & Muted Moments manager
 */
import { el, clear, svgIcon, makeAvatarEl, openModal, closeModal, showToast } from "./ui-helpers.js";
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
    onOpenLinkedDevices,
    onOpenVaultPin,
    onLockVaultNow,
    onPlayTestSound,
    vaultUnlocked,
    onClearMemoryCache,
    onMomentsChanged,
    deferredInstallPrompt
  } = ctx;
  const isEn = lang === "en";
  let activeTab = "ACCOUNT";
  let pendingPhotoBase64 = undefined;

  const tabsRow = el("div", { class: "studio-tabs" });
  const contentSlot = el("div", { class: "studio-panel" });

  // Account fields
  const nameInput = el("input", { class: "input", type: "text", value: myProfile.displayName || "" });
  const bioInput = el("input", { class: "input", type: "text", value: myProfile.status || "" });
  const phoneInput = el("input", { class: "input", type: "tel", dir: "ltr", value: myProfile.phoneNumber || "" });
  const avatarHolder = makeAvatarEl({
    name: myProfile.displayName,
    color: myProfile.avatarColor,
    photoBase64: myProfile.profilePhotoBase64,
    sizeClass: "lg"
  });
  const photoInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  photoInput.addEventListener("change", async () => {
    const f = photoInput.files?.[0];
    photoInput.value = "";
    if (!f) return;
    try {
      const b64 = await compressImageToBase64(f, 384, 0.8);
      pendingPhotoBase64 = `data:image/jpeg;base64,${b64}`;
      clear(avatarHolder);
      avatarHolder.appendChild(el("img", { src: pendingPhotoBase64, alt: myProfile.displayName || "Avatar" }));
      showToast(isEn ? "Photo ready — tap Save to apply." : "الصورة جاهزة — اضغط حفظ للتطبيق.");
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  // Privacy state
  const priv = {
    readReceipts: myProfile.privacySettings?.readReceipts !== false,
    showOnlineStatus: myProfile.privacySettings?.showOnlineStatus !== false,
    showLastSeen: myProfile.privacySettings?.showLastSeen !== false,
    allowEmailPhoneDiscovery: myProfile.privacySettings?.allowEmailPhoneDiscovery !== false
  };

  const makeToggle = (label, checked, onChange) => {
    const chk = el("input", { type: "checkbox", checked });
    chk.addEventListener("change", () => onChange(chk.checked));
    return el("label", { class: "toggle-row", style: { marginTop: "0" } },
      el("span", { text: label }),
      chk
    );
  };

  const renderTab = () => {
    clear(tabsRow);
    const tabs = [
      { id: "ACCOUNT", ar: "الحساب", en: "Account" },
      { id: "APPEARANCE", ar: "المظهر", en: "Appearance" },
      { id: "PRIVACY", ar: "الخصوصية", en: "Privacy" },
      { id: "DATA", ar: "التخزين", en: "Storage" }
    ];
    for (const tb of tabs) {
      tabsRow.appendChild(el("button", {
        type: "button",
        class: `chip${activeTab === tb.id ? " active" : ""}`,
        text: isEn ? tb.en : tb.ar,
        onclick: () => {
          activeTab = tb.id;
          renderTab();
        }
      }));
    }

    clear(contentSlot);
    saveBtn.classList.toggle("hidden", activeTab !== "ACCOUNT" && activeTab !== "PRIVACY");

    if (activeTab === "ACCOUNT") {
      contentSlot.appendChild(
        el("div", { style: { display: "flex", alignItems: "center", gap: "12px", marginBottom: "8px" } },
          avatarHolder,
          el("div", { style: { flex: "1", minWidth: "0" } },
            el("div", { style: { fontWeight: "700", fontSize: "16px" }, text: myProfile.displayName }),
            el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, dir: "ltr", text: myProfile.email || "" }),
            el("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" } },
              el("span", { style: { fontSize: "12px", color: "var(--accent)", fontWeight: "700" }, dir: "ltr", text: myInviteCode }),
              el("button", {
                type: "button",
                class: "btn btn-secondary btn-xs",
                style: { minHeight: "26px", padding: "0 8px", fontSize: "11px" },
                text: isEn ? "Copy" : "نسخ",
                onclick: async () => {
                  await navigator.clipboard?.writeText(myInviteCode).catch(() => {});
                  showToast(t("copied"));
                }
              })
            )
          ),
          el("button", {
            type: "button",
            class: "btn btn-secondary btn-xs",
            text: isEn ? "Photo" : "صورة",
            onclick: () => photoInput.click()
          })
        )
      );
      contentSlot.appendChild(el("div", { class: "field" }, el("label", { text: t("displayName") }), nameInput));
      contentSlot.appendChild(el("div", { class: "field" }, el("label", { text: t("bioLabel") }), bioInput));
      contentSlot.appendChild(el("div", { class: "field" }, el("label", { text: t("phoneLabel") }), phoneInput));
      return;
    }

    if (activeTab === "APPEARANCE") {
      const currentScale = loadFontScale();
      contentSlot.appendChild(el("div", { class: "section-label", text: isEn ? "Theme & Language" : "الثيم واللغة" }));
      contentSlot.appendChild(el("div", { style: { display: "flex", gap: "8px" } },
        el("button", {
          type: "button",
          class: `btn ${theme === "dark" ? "btn-primary" : "btn-secondary"}`,
          style: { flex: "1" },
          text: isEn ? "Dark" : "داكن",
          onclick: () => {
            onSetTheme("dark");
            closeModal();
          }
        }),
        el("button", {
          type: "button",
          class: `btn ${theme === "light" ? "btn-primary" : "btn-secondary"}`,
          style: { flex: "1" },
          text: isEn ? "Light" : "فاتح",
          onclick: () => {
            onSetTheme("light");
            closeModal();
          }
        })
      ));
      contentSlot.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        text: `🌐 ${lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}`,
        onclick: () => {
          onSetLang(lang === "ar" ? "en" : "ar");
          closeModal();
        }
      }));
      contentSlot.appendChild(el("div", { class: "section-label", text: isEn ? "Message Font Size" : "حجم خط الرسائل" }));
      const fontRow = el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" } });
      for (const [id, ar, en] of [["sm", "صغير", "Small"], ["md", "متوسط", "Medium"], ["lg", "كبير", "Large"]]) {
        fontRow.appendChild(el("button", {
          type: "button",
          class: `chip${currentScale === id ? " active" : ""}`,
          style: { justifyContent: "center", minHeight: "40px" },
          text: isEn ? en : ar,
          onclick: () => {
            applyFontScale(id);
            renderTab();
            showToast(isEn ? "Font size updated." : "تم تحديث حجم الخط.");
          }
        }));
      }
      contentSlot.appendChild(fontRow);
      return;
    }

    if (activeTab === "PRIVACY") {
      const comfort = loadComfortPrefs();
      contentSlot.appendChild(el("div", { class: "section-label", text: isEn ? "Synced Privacy Preferences" : "إعدادات الخصوصية (متزامنة مع أندرويد)" }));
      contentSlot.appendChild(makeToggle(isEn ? "Read Receipts (Blue ticks)" : "مؤشرات القراءة (الصحّين الزرقاء)", priv.readReceipts, (v) => { priv.readReceipts = v; }));
      contentSlot.appendChild(makeToggle(isEn ? "Show Online Status" : "إظهار حالة الاتصال الآن", priv.showOnlineStatus, (v) => { priv.showOnlineStatus = v; }));
      contentSlot.appendChild(makeToggle(isEn ? "Show Last Seen" : "إظهار آخر ظهور", priv.showLastSeen, (v) => { priv.showLastSeen = v; }));
      contentSlot.appendChild(makeToggle(isEn ? "Allow Email/Phone Discovery" : "السماح بالعثور عليّ بالبريد/الهاتف", priv.allowEmailPhoneDiscovery, (v) => { priv.allowEmailPhoneDiscovery = v; }));

      contentSlot.appendChild(el("div", { class: "section-label", text: isEn ? "Web Comfort & Safety" : "الراحة والأمان على الويب" }));
      if ("Notification" in window) {
        const perm = Notification.permission;
        const permLabel = perm === "granted"
          ? (isEn ? "Browser Alerts (Allowed)" : "إشعارات المتصفح (مفعّلة)")
          : perm === "denied"
            ? (isEn ? "Browser Alerts (Blocked in browser)" : "إشعارات المتصفح (محظورة من إعدادات المتصفح)")
            : (isEn ? "Browser Alerts (While tab is open)" : "إشعارات المتصفح (أثناء فتح التبويب)");
        contentSlot.appendChild(makeToggle(permLabel, comfort.browserNotifications && perm === "granted", async (v) => {
          if (v && Notification.permission === "default") {
            const res = await Notification.requestPermission().catch(() => "default");
            saveComfortPrefs({ ...comfort, browserNotifications: res === "granted" });
            showToast(res === "granted"
              ? (isEn ? "Browser alerts enabled!" : "تم تفعيل إشعارات المتصفح!")
              : (isEn ? "Permission not granted." : "لم يتم منح إذن الإشعارات."));
            renderTab();
            return;
          }
          if (v && Notification.permission === "denied") {
            showToast(isEn ? "Allow notifications from browser site settings." : "يرجى السماح بالإشعارات من إعدادات الموقع في المتصفح.");
            renderTab();
            return;
          }
          saveComfortPrefs({ ...comfort, browserNotifications: v });
          showToast(v ? (isEn ? "Browser alerts on." : "تم تشغيل إشعارات المتصفح.") : (isEn ? "Browser alerts off." : "تم إيقاف إشعارات المتصفح."));
        }));
      }
      contentSlot.appendChild(
        el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
          el("div", { style: { flex: "1", minWidth: "0" } },
            makeToggle(isEn ? "Message Chime Sound" : "نغمة لطيفة للرسائل الجديدة", comfort.messageSound, (v) => {
              saveComfortPrefs({ ...loadComfortPrefs(), messageSound: v });
              if (v) onPlayTestSound?.();
            })
          ),
          el("button", {
            type: "button",
            class: "btn btn-secondary btn-xs",
            style: { minHeight: "36px", padding: "0 10px", fontSize: "12px" },
            text: isEn ? "Test" : "تجربة",
            onclick: () => onPlayTestSound?.()
          })
        )
      );
      contentSlot.appendChild(makeToggle(isEn ? "Auto-lock vault when leaving tab" : "قفل الخزنة تلقائياً عند مغادرة التبويب", comfort.autoLockVault, (v) => {
        saveComfortPrefs({ ...loadComfortPrefs(), autoLockVault: v });
      }));
      contentSlot.appendChild(makeToggle(isEn ? "Auto-send due scheduled messages" : "إرسال الرسائل المجدولة تلقائياً عند فتح الموقع", comfort.autoSendScheduled, (v) => {
        saveComfortPrefs({ ...loadComfortPrefs(), autoSendScheduled: v });
      }));
      contentSlot.appendChild(el("div", {
        class: "info-box",
        text: isEn
          ? "Note: Browser alerts and scheduled auto-send work while NovaChat Web is open in your browser. Locked chat content is always hidden in notifications."
          : "ملاحظة: إشعارات المتصفح والإرسال التلقائي للمجدول يعملان أثناء بقاء تبويب الموقع مفتوحاً. محتوى المحادثات المقفلة يُخفى دائماً داخل الإشعارات."
      }));

      contentSlot.appendChild(el("div", { class: "section-label", text: isEn ? "Security Tools" : "أدوات الأمان" }));
      if (vaultUnlocked) {
        contentSlot.appendChild(el("button", {
          type: "button",
          class: "btn btn-danger btn-full",
          onclick: () => {
            onLockVaultNow?.();
            closeModal();
          }
        }, svgIcon("lock", { size: 16 }), el("span", { text: isEn ? "Lock Vault Now" : "قفل الخزنة الآن" })));
      }
      contentSlot.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        onclick: () => {
          closeModal();
          onOpenVaultPin?.();
        }
      }, svgIcon("lock", { size: 16 }), el("span", { text: isEn ? "Locked Vault PIN" : "رمز قفل الخزنة (PIN)" })));
      contentSlot.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        onclick: () => {
          closeModal();
          onOpenLinkedDevices?.();
        }
      }, svgIcon("qr", { size: 16 }), el("span", { text: isEn ? "Linked Devices" : "الأجهزة المرتبطة" })));
      return;
    }

    // DATA / STORAGE
    const mutedCount = loadMutedMomentAuthors().length;
    contentSlot.appendChild(el("div", {
      class: "info-box",
      text: isEn
        ? "Clear cached app files and temporary media blobs without deleting any cloud messages."
        : "يمكنك مسح الكاش المؤقت للوسائط والملفات دون حذف أي رسالة من السحابة."
    }));
    contentSlot.appendChild(el("button", {
      type: "button",
      class: "btn btn-secondary btn-full",
      onclick: async () => {
        onClearMemoryCache?.();
        if (window.caches?.keys) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        showToast(isEn ? "Cache cleared!" : "تم مسح الكاش بنجاح!");
      }
    }, svgIcon("trash", { size: 16 }), el("span", { text: isEn ? "Clear App & Media Cache" : "مسح كاش التطبيق والوسائط" })));

    if (mutedCount > 0) {
      contentSlot.appendChild(el("button", {
        type: "button",
        class: "btn btn-secondary btn-full",
        text: isEn ? `Unmute All Moments (${mutedCount})` : `إلغاء كتم جميع اللحظات (${mutedCount})`,
        onclick: () => {
          clearAllMutedMoments();
          onMomentsChanged?.();
          renderTab();
          showToast(isEn ? "All moments unmuted." : "تم إلغاء كتم جميع اللحظات.");
        }
      }));
    }

    if (deferredInstallPrompt) {
      contentSlot.appendChild(el("button", {
        type: "button",
        class: "btn btn-primary btn-full",
        text: `📲 ${t("installPwa")}`,
        onclick: async () => {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice.catch(() => {});
          closeModal();
        }
      }));
    }

    contentSlot.appendChild(el("a", {
      href: APP_CONFIG.privacyPolicyUrl,
      target: "_blank",
      rel: "noopener noreferrer",
      class: "btn btn-ghost btn-full",
      text: t("privacyPolicy")
    }));
  };

  const saveBtn = el("button", {
    class: "btn btn-primary",
    type: "button",
    text: t("save"),
    onclick: async () => {
      saveBtn.disabled = true;
      try {
        let fresh = null;
        if (activeTab === "PRIVACY") {
          fresh = await savePrivacySettings(myProfile.userId, priv);
        } else {
          const upd = {
            displayName: nameInput.value,
            status: bioInput.value,
            phoneNumber: phoneInput.value
          };
          if (pendingPhotoBase64 !== undefined) upd.profilePhotoBase64 = pendingPhotoBase64;
          fresh = await saveUserProfileUpdates(myProfile.userId, upd);
        }
        if (fresh) onProfileUpdated(fresh);
        showToast(t("profileSaved"));
        closeModal();
      } catch {
        showToast(t("errorGeneric"));
      } finally {
        saveBtn.disabled = false;
      }
    }
  });

  renderTab();
  openModal({
    title: t("settingsTitle"),
    bodyNodes: [photoInput, tabsRow, contentSlot],
    footerNodes: [
      el("button", {
        class: "btn btn-danger",
        type: "button",
        text: t("logout"),
        onclick: async () => {
          closeModal();
          await logoutUser();
        }
      }),
      saveBtn
    ]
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
