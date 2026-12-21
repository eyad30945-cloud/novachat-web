/**
 * NovaChat Web — Main standalone application controller (zero build step, ES modules).
 */
import { createTranslator } from "./i18n.js";
import {
  computeInviteCode,
  generatePairingToken,
  getOrCreateWebDeviceId,
  buildDeviceLinkQrPayload
} from "./crypto.js";
import { renderQrCanvas } from "./qr.js";
import {
  APP_CONFIG,
  subscribeAuth,
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  loginWithCustomToken,
  claimInstantPairingToken,
  checkGoogleRedirectResult,
  observePairingSession,
  consumePairingSession,
  requestPasswordReset,
  ensureUserProfile,
  pickAvatarColor,
  subscribeConversations,
  ensureSelfNotesConversation,
  toggleConversationFlag,
  markConversationRead,
  subscribeMessages,
  sendEncryptedMessage,
  editEncryptedMessage,
  toggleMessageReaction,
  toggleMessageStar,
  toggleMessagePin,
  toggleMessageImportant,
  setDisappearingDuration,
  subscribeAiUsage,
  subscribeGroupTopics,
  deleteMessageForMe,
  deleteMessageForEveryone,
  uploadEncryptedMediaBlob,
  resolveStorageMediaUrl,
  subscribeIncomingRequests,
  respondToContactRequest,
  subscribeMoments,
  subscribePublicChannels,
  subscribeMyChannels,
  toggleChannelSubscription,
  subscribeChannelPosts,
  publishChannelPost,
  publishChannelPoll,
  voteChannelPoll,
  toggleChannelMute,
  toggleChannelPinPost,
  reactToChannelPost,
  subscribeCallHistory,
  subscribePublicCommunities,
  subscribeMyCommunities,
  tsMillis,
  fileToBytes,
  blobToBase64NoPrefix,
  compressImageToBase64,
  fetchPendingScheduledMessages,
  markScheduledDelivered
} from "./firebase-service.js";
import {
  el,
  clear,
  svgIcon,
  openImageLightbox,
  renderAvatar,
  makeAvatarEl,
  safeImageSrc,
  safeAudioSrc,
  safeVideoSrc,
  safeFileDataUrl,
  parseStoragePointer,
  formatTime,
  formatDateDivider,
  formatDuration,
  formatBytes,
  showToast,
  openModal,
  closeModal
} from "./ui-helpers.js";
import {
  loadChatTheme,
  resolveChatThemePreset,
  isDarkHex,
  classifySavedWorkspace
} from "./chat-themes.js";
import {
  openNewChatModal,
  openRequestsModal,
  openNewGroupModal,
  openNewChannelModal,
  openCreateMomentModal,
  openMomentViewerModal,
  openSafetyNumberModal,
  openPostCommentsModal,
  openSettingsModal,
  openNovaAiModal
} from "./modals.js";
import {
  openChatThemeModal,
  openCommunitiesModal,
  openSmartSearchModal,
  openChatInfoAndGalleryModal,
  openProfileModal,
  openLinkedDevicesModal,
  openVaultPinModal,
  openAddFolderModal
} from "./parity-modals.js";
import {
  buildLiveAiBalanceBarEl,
  buildEmojiPickerPopover,
  buildAttachmentSheet,
  openRealCameraModal,
  openDisappearingTimerModal,
  openStarredMessagesModal,
  openInChatSearchModal,
  openMessageInfoModal,
  exportChatAsTxt,
  isReadablePlainText
} from "./composer-extras.js";
import {
  openScheduledMessagesModal,
  openSmartRemindersModal,
  openGroupPollsModal,
  openGroupEventsModal,
  openGroupTopicsModal,
  openForwardMessageModal
} from "./productivity-modals.js";
import { openPhotoStudioModal } from "./photo-studio.js";
import { openAudioStudioModal } from "./audio-studio.js";
import { openStickerMakerModal } from "./sticker-maker.js";
import { openImageAnnotatorModal, openVideoNoteRecorderModal } from "./media-extras.js";
import {
  openFullSettingsModal,
  openChannelPollModal,
  loadFontScale,
  applyFontScale,
  loadMutedMomentAuthors,
  setMomentAuthorMuted,
  loadComfortPrefs,
  loadNotificationVolume
} from "./settings-screen.js";

applyFontScale(loadFontScale());

const CUSTOM_FOLDERS_KEY = "novachat_custom_folders";

function loadCustomFolders() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_FOLDERS_KEY) || "[]");
    if (Array.isArray(parsed)) return parsed.map((s) => String(s || "").trim()).filter(Boolean);
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveCustomFolders(list) {
  try {
    localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

const state = {
  lang: localStorage.getItem("novachat_lang") || "ar",
  theme: localStorage.getItem("novachat_theme") || "dark",
  authMode: "login",
  user: null,
  myProfile: null,
  myInviteCode: "",
  activeTab: "chats",
  activeFolder: "all",
  customFolders: loadCustomFolders(),
  vaultUnlocked: false,
  savedFilter: "all",
  searchOpen: false,
  searchQuery: "",
  conversations: [],
  conversationsLoading: false,
  conversationsError: "",
  moments: [],
  requests: [],
  publicChannels: [],
  myChannels: [],
  myCommunities: [],
  publicCommunities: [],
  calls: [],
  activeConvId: null,
  activeChannelId: null,
  channelCategoryFilter: "all",
  messages: [],
  channelPosts: [],
  replyTo: null,
  editingMsg: null,
  deferredInstallPrompt: null,
  mediaRecorder: null,
  recordChunks: [],
  recordTimerId: null,
  recordSeconds: 0,
  recordCancelled: false,
  qrSessionToken: "",
  qrPairingCode: "",
  qrApproved: null,
  aiQuota: null,
  aiBalanceExpanded: false,
  chatAiBalanceExpanded: false,
  moreMenuOpen: false,
  emojiOpen: false,
  attachOpen: false,
  groupTopics: [],
  activeTopicId: "",
  selectedMsgIds: new Set()
};

let t = createTranslator(state.lang);
let unsubs = [];
let msgUnsub = null;
let topicsUnsub = null;
let channelPostsUnsub = null;
let qrUnsub = null;
let qrPollTimer = null;
let scheduledTimerId = null;
let scheduledInitTimerId = null;
let scheduledRunning = false;
const scheduledSentIds = new Set();
let convsInitialized = false;
const prevUnreadByConv = new Map();
let chimeAudioCtx = null;
const mediaBlobCache = new Map();

const $ = (id) => document.getElementById(id);

function getModalCtx() {
  return {
    t,
    lang: state.lang,
    isEn: state.lang === "en",
    theme: state.theme,
    myProfile: state.myProfile,
    myInviteCode: state.myInviteCode,
    conversations: state.conversations,
    requests: state.requests,
    myCommunities: state.myCommunities,
    publicCommunities: state.publicCommunities,
    customFolders: state.customFolders,
    activeMessages: state.messages.map((m) => ({
      ...m,
      createdAtMillis: m.createdAtMillis || tsMillis(m.createdAt) || 0
    })),
    deferredInstallPrompt: state.deferredInstallPrompt,
    getConversationDisplay,
    onSetLang: setLanguage,
    onSetTheme: setTheme,
    onProfileUpdated: (fresh) => {
      if (fresh) {
        state.myProfile = { ...(state.myProfile || {}), ...fresh };
        renderProfileHeader();
      }
    },
    onOpenConversation: (convOrId) => {
      const id = typeof convOrId === "string" ? convOrId : convOrId?.id;
      if (id) openConversation(id);
    },
    onOpenChannel: (ch) => {
      state.activeTab = "channels";
      renderTabsAndFolders();
      openChannel(ch.id);
    },
    onOpenSafety: (convId, title) => {
      openSafetyNumberModal(getModalCtx(), convId, title);
    },
    onOpenTheme: (convId) => {
      openChatThemeModal(getModalCtx(), convId);
    },
    onThemeChanged: () => {
      if (state.activeConvId) applyActiveChatTheme(state.activeConvId);
    },
    isMomentAuthorMuted: (authorId) => loadMutedMomentAuthors().includes(String(authorId)),
    onToggleMuteMoment: (authorId, mute) => {
      setMomentAuthorMuted(authorId, mute);
      renderMomentsStrip();
    },
    onMomentsChanged: () => renderMomentsStrip(),
    onOpenNovaAi: () => openNovaAiModal(getModalCtx()),
    onOpenLinkedDevices: () => openLinkedDevicesModal(getModalCtx()),
    onOpenVaultPin: () => openVaultPinModal(getModalCtx(), { mode: "setup", onSuccess: () => showToast(state.lang === "en" ? "Vault PIN updated." : "تم تحديث رمز قفل الخزنة.") }),
    vaultUnlocked: state.vaultUnlocked,
    onLockVaultNow: () => lockVaultAndHideActive(),
    onPlayTestSound: () => playIncomingMessageChime(true),
    onClearMemoryCache: () => {
      mediaBlobCache.forEach((url) => {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      });
      mediaBlobCache.clear();
    },
    onRefresh: () => {
      renderTabsAndFolders();
      renderLockedVaultBar();
      renderSidebarList();
    },
    onAddFolder: (name) => {
      const clean = String(name || "").trim();
      if (!clean || state.customFolders.includes(clean)) return;
      state.customFolders = [...state.customFolders, clean];
      saveCustomFolders(state.customFolders);
      renderTabsAndFolders();
      showToast(state.lang === "en" ? `Folder "${clean}" added` : `تم إنشاء مجلد "${clean}"`);
    },
    onLeftGroup: () => {
      closeActivePane();
    }
  };
}

function setLanguage(lang) {
  state.lang = lang === "en" ? "en" : "ar";
  localStorage.setItem("novachat_lang", state.lang);
  t = createTranslator(state.lang);
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === "ar" ? "rtl" : "ltr";
  applyTranslations();
  if (state.user) renderAll();
}

function setTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  localStorage.setItem("novachat_theme", state.theme);
  document.documentElement.setAttribute("data-theme", state.theme);
  const btn = $("auth-theme-btn");
  if (btn) {
    clear(btn);
    btn.appendChild(svgIcon(state.theme === "dark" ? "sun" : "moon", { size: 20 }));
  }
  if (state.activeConvId) applyActiveChatTheme(state.activeConvId);
}

function setText(id, val) {
  const node = $(id);
  if (node) node.textContent = val;
}

function setPlaceholder(id, val) {
  const node = $(id);
  if (node) node.placeholder = val;
}

function onEl(id, event, handler) {
  const node = $(id);
  if (node) node.addEventListener(event, handler);
}

function applyTranslations() {
  setText("auth-app-name", t("appName"));
  setText("auth-tagline", t("tagline"));
  setText("auth-subtitle", t("authSubtitle"));
  setText("auth-tab-login", t("signIn"));
  setText("auth-tab-register", t("createAccount"));
  setText("auth-tab-qr", t("authTabQr"));
  setText("qr-title", t("qrScanTitle"));
  setText("qr-hint", t("qrScanHint"));
  setText("qr-code-label", t("qrCodeLabel"));
  setText("qr-copy-btn", t("copy"));
  setText("qr-refresh-btn", t("qrRefresh"));
  setText("qr-finish-hint", t("qrFinishAuthHint"));
  setText("qr-continue-google-btn", t("googleSignIn"));
  setText("qr-security-note", t("qrSecurityNote"));
  if (!state.qrApproved) setText("qr-status", t("qrWaiting"));
  setText("lbl-auth-name", t("displayName"));
  setText("lbl-auth-email", t("email"));
  setText("lbl-auth-password", t("password"));
  setText("lbl-auth-phone", t("phoneOptional"));
  setText("auth-submit-btn", state.authMode === "login" ? t("signIn") : t("createAccount"));
  setText("auth-reset-btn", t("resetPassword"));
  setText("auth-or", t("orContinue"));
  setText("lbl-google-btn", t("googleSignIn"));
  setText("auth-encrypted-footer", t("encryptedFooter"));
  setText("auth-privacy-link", t("privacyPolicy"));
  const privacyLink = $("auth-privacy-link");
  if (privacyLink) privacyLink.href = APP_CONFIG.privacyPolicyUrl;

  const isEn = state.lang === "en";
  setPlaceholder("sidebar-search-input", t("searchPlaceholder"));
  setText("smart-search-banner-label", isEn ? "Try AI Semantic Smart Search" : "جرب البحث الذكي بالذكاء الاصطناعي (Smart Search)");
  setText("quick-ai-pill-label", isEn ? "Nova AI" : "الذكاء الاصطناعي");
  setText("quick-notes-pill-label", isEn ? "My Notes" : "دردشة مع نفسي");
  setText("tab-chats", t("tabChats"));
  setText("tab-groups", isEn ? "Groups" : "المجموعات");
  setText("tab-calls", t("tabCalls"));
  setText("tab-channels", t("tabChannels"));

  setText("empty-title", t("emptyStateTitle"));
  setText("empty-subtitle", t("emptyStateSubtitle"));
  setText("empty-new-chat-btn", isEn ? "New Chat" : "محادثة جديدة");
  setText("empty-communities-btn", isEn ? "Communities" : "المجتمعات");
  setText("empty-ai-btn", "Nova AI");
  setText("empty-e2ee", t("encryptedFooter"));
  setPlaceholder("message-input", t("typeMessage"));
  setPlaceholder("channel-post-input", t("channelPostPlaceholder"));
  setText("channel-post-send", t("publishPost"));
  setText("cancel-record-btn", t("cancel"));
  setText("offline-banner", t("offlineNotice"));

  const fab = $("sidebar-fab-btn");
  if (fab) {
    const label = state.activeTab === "groups"
      ? t("newGroup")
      : state.activeTab === "channels"
      ? t("newChannel")
      : (isEn ? "New Chat" : "محادثة جديدة");
    fab.title = label;
    fab.setAttribute("aria-label", label);
  }
}

function stopQrPairing() {
  qrUnsub?.();
  qrUnsub = null;
  if (qrPollTimer) {
    clearInterval(qrPollTimer);
    qrPollTimer = null;
  }
}

async function startQrPairing() {
  stopQrPairing();
  state.qrApproved = null;
  clearAuthErrors();
  $("qr-approved-box")?.classList.add("hidden");
  $("qr-status")?.classList.remove("hidden");
  setText("qr-status", t("qrWaiting"));

  const deviceId = getOrCreateWebDeviceId();
  const sessionToken = generatePairingToken();
  state.qrSessionToken = sessionToken;

  const payload = await buildDeviceLinkQrPayload(deviceId, sessionToken);
  state.qrPairingCode = payload.pairingCode;
  setText("qr-pairing-code", payload.pairingCode);
  renderQrCanvas(payload.qrUri, $("auth-qr-canvas"), 220);

  // Instant WhatsApp-style 1-step login when cloud-ai-proxy URL is configured
  const hasProxy = Boolean((APP_CONFIG.aiProxyBaseUrl || "").trim());
  if (hasProxy) {
    let claiming = false;
    qrPollTimer = setInterval(async () => {
      if (claiming || state.user || state.authMode !== "qr" || state.qrSessionToken !== sessionToken) return;
      claiming = true;
      try {
        const res = await claimInstantPairingToken(sessionToken);
        if (res?.status === "approved" && res?.customToken) {
          stopQrPairing();
          setText("qr-status", `${t("qrApprovedPrefix")} ${res.primaryDeviceName || "NovaChat"} — ${t("loading")}`);
          await loginWithCustomToken(res.customToken);
          consumePairingSession(sessionToken);
        }
      } catch (err) {
        showAuthError(mapAuthError(err));
      } finally {
        claiming = false;
      }
    }, 2000);
  }

  // Fallback Firestore listener (works without proxy; finishes via Google Sign-In)
  qrUnsub = observePairingSession(
    sessionToken,
    (approval) => {
      if (state.user) return;
      state.qrApproved = approval;
      $("qr-status")?.classList.add("hidden");
      setText(
        "qr-approved-text",
        `${t("qrApprovedPrefix")} ${approval.primaryDeviceName}${approval.ownerEmail ? ` (${approval.ownerEmail})` : ""}`
      );
      $("qr-approved-box")?.classList.remove("hidden");
      const emailInput = $("auth-email-input");
      if (emailInput && approval.ownerEmail) {
        emailInput.value = approval.ownerEmail;
      }
      showToast(`${t("qrApprovedPrefix")} ${approval.primaryDeviceName}`);
    },
    (errMsg) => {
      if (!state.qrApproved && !hasProxy) {
        setText("qr-status", errMsg || t("errorGeneric"));
      }
    }
  );
}

function setAuthMode(mode) {
  state.authMode = mode;
  $("auth-tab-login")?.classList.toggle("active", mode === "login");
  $("auth-tab-register")?.classList.toggle("active", mode === "register");
  $("auth-tab-qr")?.classList.toggle("active", mode === "qr");

  const isQr = mode === "qr";
  $("auth-form")?.classList.toggle("hidden", isQr);
  $("auth-reset-btn")?.classList.toggle("hidden", isQr);
  $("auth-qr-panel")?.classList.toggle("hidden", !isQr);
  $("auth-name-field")?.classList.toggle("hidden", mode !== "register");
  $("auth-phone-field")?.classList.toggle("hidden", mode !== "register");
  const nameInput = $("auth-name-input");
  if (nameInput) nameInput.required = mode === "register";
  if (!isQr) {
    stopQrPairing();
    setText("auth-submit-btn", mode === "login" ? t("signIn") : t("createAccount"));
  } else {
    startQrPairing();
  }
  $("auth-error")?.classList.add("hidden");
}

function showAuthError(msg) {
  const clean = String(msg || t("errorGeneric"));
  const box = $("auth-error");
  if (box) {
    box.textContent = clean;
    box.classList.remove("hidden");
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const qrErr = $("qr-inline-error");
  if (qrErr && state.authMode === "qr") {
    qrErr.textContent = clean;
    qrErr.classList.remove("hidden");
  }
  showToast(clean, 5500);
}

function clearAuthErrors() {
  $("auth-error")?.classList.add("hidden");
  $("qr-inline-error")?.classList.add("hidden");
}

function mapAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/unauthorized-domain") {
    return `${t("googleDomainHint")} (${location.hostname})`;
  }
  if (code === "auth/popup-closed-by-user") {
    return state.lang === "ar" ? "تم إغلاق نافذة تسجيل الدخول بـ Google." : "Google popup was closed.";
  }
  if (code === "auth/popup-blocked") {
    return state.lang === "ar" ? "المتصفح حجب النافذة المنبثقة — جارٍ التحويل..." : "Popup blocked by browser — redirecting...";
  }
  if (code === "auth/operation-not-allowed") {
    return state.lang === "ar"
      ? "تسجيل الدخول بالبريد وكلمة المرور غير مفعّل بعد. فعّله من Firebase Console ← Authentication ← Sign-in method ← Email/Password."
      : "Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password.";
  }
  if (code === "auth/invalid-email") {
    return state.lang === "ar" ? "صيغة البريد الإلكتروني غير صحيحة." : "Invalid email address format.";
  }
  if (code === "auth/user-disabled") {
    return state.lang === "ar" ? "تم تعطيل هذا الحساب." : "This account has been disabled.";
  }
  if (code === "auth/too-many-requests") {
    return state.lang === "ar" ? "محاولات كثيرة جداً، انتظر قليلاً ثم أعد المحاولة." : "Too many attempts. Please wait a moment and try again.";
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
    return state.lang === "ar" ? "البريد الإلكتروني أو كلمة المرور غير صحيحة." : "Invalid email or password.";
  }
  if (code === "auth/email-already-in-use") {
    return state.lang === "ar" ? "هذا البريد الإلكتروني مسجل بالفعل." : "This email is already registered.";
  }
  if (code === "auth/weak-password") {
    return state.lang === "ar" ? "كلمة المرور يجب أن تكون 6 أحرف على الأقل." : "Password must be at least 6 characters.";
  }
  return code ? `${code}: ${err?.message || t("errorGeneric")}` : (err?.message || t("errorGeneric"));
}

function clearSubscriptions() {
  unsubs.forEach((fn) => fn && fn());
  unsubs = [];
  msgUnsub?.();
  msgUnsub = null;
  topicsUnsub?.();
  topicsUnsub = null;
  channelPostsUnsub?.();
  channelPostsUnsub = null;
  if (scheduledTimerId) {
    clearInterval(scheduledTimerId);
    scheduledTimerId = null;
  }
  if (scheduledInitTimerId) {
    clearTimeout(scheduledInitTimerId);
    scheduledInitTimerId = null;
  }
  scheduledRunning = false;
  scheduledSentIds.clear();
  convsInitialized = false;
  prevUnreadByConv.clear();
  document.title = "NovaChat Web";
}

function playIncomingMessageChime(force = false) {
  if (!force && !loadComfortPrefs().messageSound) return;
  const volPct = loadNotificationVolume();
  if (!force && volPct <= 0) return;
  const peakGain = Math.max(0.0005, 0.12 * (Math.max(volPct, force ? 15 : 0) / 100));
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!chimeAudioCtx) chimeAudioCtx = new AudioCtx();
    if (chimeAudioCtx.state === "suspended") {
      chimeAudioCtx.resume().catch(() => {});
    }
    const now = chimeAudioCtx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = chimeAudioCtx.createOscillator();
      const gain = chimeAudioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.19);
      osc.connect(gain);
      gain.connect(chimeAudioCtx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.21);
    });
  } catch {
    // ignore autoplay / audio context restrictions
  }
}

function updateDocumentUnreadTitle(uid) {
  const unreadTotal = state.conversations.filter((c) => {
    const archived = (c.archivedByIds || []).includes(uid);
    const muted = (c.mutedByIds || []).includes(uid);
    return !archived && !muted && ((c.unreadCount || {})[uid] || 0) > 0;
  }).length;
  document.title = unreadTotal > 0 ? `(${unreadTotal}) NovaChat Web` : "NovaChat Web";
}

function handleIncomingConversationAlerts(list, uid) {
  const prefs = loadComfortPrefs();
  if (!convsInitialized) {
    prevUnreadByConv.clear();
    for (const c of list) {
      prevUnreadByConv.set(c.id, Number((c.unreadCount || {})[uid] || 0));
    }
    convsInitialized = true;
    updateDocumentUnreadTitle(uid);
    return;
  }

  let shouldChime = false;
  for (const conv of list) {
    const prevCount = prevUnreadByConv.get(conv.id) ?? 0;
    const nextCount = Number((conv.unreadCount || {})[uid] || 0);
    prevUnreadByConv.set(conv.id, nextCount);

    if (nextCount <= prevCount) continue;
    if (String(conv.lastMessageSenderId || "") === String(uid)) continue;
    if ((conv.mutedByIds || []).includes(uid)) continue;
    const needsAlert = document.hidden || conv.id !== state.activeConvId;
    if (!needsAlert) continue;

    shouldChime = true;
    if (prefs.browserNotifications && "Notification" in window && Notification.permission === "granted") {
      const isLocked = (conv.lockedByIds || []).includes(uid);
      const disp = getConversationDisplay(conv);
      const notifTitle = isLocked
        ? "NovaChat"
        : (disp.title || "NovaChat");
      const rawPreview = String(conv.lastMessageText || "").trim();
      const notifBody = isLocked
        ? (state.lang === "en" ? "Protected message" : "رسالة محمية")
        : (isReadablePlainText(rawPreview) ? rawPreview : (state.lang === "en" ? "New message" : "رسالة جديدة"));
      try {
        const n = new Notification(notifTitle, {
          body: notifBody,
          icon: "./icon-512.png",
          tag: conv.id,
          silent: true
        });
        n.onclick = () => {
          window.focus();
          if (!isLocked) openConversation(conv.id);
          n.close();
        };
      } catch {
        // ignore notification errors on restricted browsers
      }
    }
  }

  if (shouldChime) playIncomingMessageChime(false);
  updateDocumentUnreadTitle(uid);
}

function lockVaultAndHideActive() {
  if (!state.vaultUnlocked) return;
  state.vaultUnlocked = false;
  const uid = state.myProfile?.userId || "";
  if (state.activeConvId && uid) {
    const activeConv = state.conversations.find((c) => c.id === state.activeConvId);
    if (activeConv && (activeConv.lockedByIds || []).includes(uid)) {
      closeActivePane();
    }
  }
  renderLockedVaultBar();
  renderSidebarList();
}

async function runScheduledAutoSender() {
  if (scheduledRunning || !state.myProfile || !navigator.onLine) return;
  if (!loadComfortPrefs().autoSendScheduled) return;
  const uid = state.myProfile.userId;
  const convSnapshot = state.conversations.slice();
  if (!convSnapshot.length) return;
  scheduledRunning = true;
  let deliveredCount = 0;
  try {
    for (const conv of convSnapshot) {
      let due = [];
      try {
        due = await fetchPendingScheduledMessages(conv.id, uid);
      } catch {
        continue;
      }
      for (const item of due) {
        const key = `${conv.id}:${item.id}`;
        if (scheduledSentIds.has(key)) continue;
        scheduledSentIds.add(key);
        try {
          await sendEncryptedMessage({
            conversation: conv,
            myProfile: state.myProfile,
            plainContent: item.plainContent,
            messageType: "text"
          });
        } catch {
          scheduledSentIds.delete(key);
          continue;
        }
        try {
          await markScheduledDelivered(conv.id, item.id);
        } catch {
          // keep key in scheduledSentIds to avoid duplicate sending during this session
        }
        deliveredCount += 1;
      }
    }
    if (deliveredCount > 0) {
      showToast(
        state.lang === "en"
          ? `Sent ${deliveredCount} scheduled message(s).`
          : `تم إرسال ${deliveredCount} رسالة مجدولة تلقائياً.`
      );
    }
  } finally {
    scheduledRunning = false;
  }
}

function bindUserStreams(uid) {
  clearSubscriptions();
  state.conversationsLoading = true;
  state.conversationsError = "";
  renderSidebarList();

  scheduledInitTimerId = setTimeout(() => runScheduledAutoSender(), 4000);
  scheduledTimerId = setInterval(() => runScheduledAutoSender(), 30000);

  unsubs.push(
    subscribeConversations(
      uid,
      (list) => {
        state.conversationsLoading = false;
        state.conversationsError = "";
        state.conversations = list;
        handleIncomingConversationAlerts(list, uid);
        if (state.activeTab === "chats") renderTabsAndFolders();
        renderLockedVaultBar();
        if (state.activeTab === "chats" || state.activeTab === "groups") renderSidebarList();
        if (state.activeConvId) {
          updateChatHeader();
          const activeConv = state.conversations.find((c) => c.id === state.activeConvId);
          renderSavedWorkspaceBar(activeConv);
        }
      },
      (err) => {
        state.conversationsLoading = false;
        state.conversationsError = err?.code || err?.message || "sync_error";
        console.warn("NovaChat conversations sync error:", err);
        renderSidebarList();
        showToast(`${t("errorGeneric")} (${state.conversationsError})`, 4000);
      }
    )
  );

  unsubs.push(
    subscribeIncomingRequests(uid, (reqs) => {
      state.requests = reqs;
      const badge = $("requests-badge");
      if (badge) {
        if (reqs.length > 0) {
          badge.textContent = String(reqs.length);
          badge.classList.remove("hidden");
        } else {
          badge.classList.add("hidden");
        }
      }
      renderInlineRequestsCard();
    })
  );

  unsubs.push(
    subscribeMoments(uid, (list) => {
      state.moments = list;
      renderMomentsStrip();
    })
  );

  unsubs.push(
    subscribePublicChannels((list) => {
      state.publicChannels = list;
      if (state.activeTab === "channels") {
        renderTabsAndFolders();
        renderSidebarList();
      }
    })
  );

  unsubs.push(
    subscribeMyChannels(uid, (list) => {
      state.myChannels = list;
      if (state.activeTab === "channels") {
        renderTabsAndFolders();
        renderSidebarList();
      }
      if (state.activeChannelId) updateChannelHeader();
    })
  );

  unsubs.push(
    subscribePublicCommunities((list) => {
      state.publicCommunities = list;
      if (state.activeTab === "groups") renderTabsAndFolders();
    })
  );

  unsubs.push(
    subscribeMyCommunities(uid, (list) => {
      state.myCommunities = list;
      if (state.activeTab === "groups") renderTabsAndFolders();
    })
  );

  unsubs.push(
    subscribeCallHistory(uid, (list) => {
      state.calls = list;
      if (state.activeTab === "calls") renderSidebarList();
    })
  );

  unsubs.push(
    subscribeAiUsage(uid, (quota) => {
      state.aiQuota = quota;
      renderLiveAiBalanceBars();
    })
  );
}

function renderProfileHeader() {
  if (!state.myProfile) return;
  const avatarEl = $("me-avatar");
  if (avatarEl) {
    renderAvatar(avatarEl, {
      name: state.myProfile.displayName,
      color: state.myProfile.avatarColor,
      photoBase64: state.myProfile.profilePhotoBase64,
      sizeClass: "xs"
    });
  }
  setText("me-name", state.myProfile.displayName || "NovaChat");
  setText("me-code", state.myInviteCode);
}

const DEFAULT_ANDROID_FOLDERS = [
  ["all", "الكل", "All"],
  ["unread", "غير مقروءة", "Unread"],
  ["archived", "المؤرشفة", "Archived"],
  ["cat:العائلة", "العائلة", "Family"],
  ["cat:الأصدقاء", "الأصدقاء", "Friends"],
  ["cat:العمل", "العمل", "Work"],
  ["cat:الدراسة", "الدراسة", "Study"]
];

function renderInlineRequestsCard() {
  const slot = $("inline-requests-slot");
  if (!slot) return;
  clear(slot);
  const show = state.activeTab === "chats" && state.activeFolder === "all" && !state.searchQuery.trim() && state.requests.length > 0;
  slot.classList.toggle("hidden", !show);
  if (!show) return;
  const isEn = state.lang === "en";
  const card = el("div", { class: "inline-requests-card" },
    el("div", { class: "inline-requests-title", text: isEn ? `Chat Requests (${state.requests.length})` : `طلبات المراسلة الواردة (${state.requests.length})` })
  );
  for (const req of state.requests) {
    card.appendChild(
      el("div", { class: "inline-request-row" },
        makeAvatarEl({ name: req.fromUserName || "U", color: pickAvatarColor(req.fromUserId || "u"), sizeClass: "sm" }),
        el("div", { style: { flex: "1", minWidth: "0" } },
          el("div", { style: { fontWeight: "700", fontSize: "13px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, text: req.fromUserName || "NovaChat User" })
        ),
        el("div", { class: "inline-request-actions" },
          el("button", {
            class: "btn btn-primary btn-xs",
            type: "button",
            text: isEn ? "Accept" : "قبول",
            onclick: async () => {
              try {
                await respondToContactRequest(req, state.myProfile, true);
                showToast(isEn ? "Request accepted" : "تم قبول الطلب");
              } catch {
                showToast(t("errorGeneric"));
              }
            }
          }),
          el("button", {
            class: "btn btn-secondary btn-xs",
            type: "button",
            text: isEn ? "Decline" : "رفض",
            onclick: async () => {
              try {
                await respondToContactRequest(req, state.myProfile, false);
              } catch {
                showToast(t("errorGeneric"));
              }
            }
          })
        )
      )
    );
  }
  slot.appendChild(card);
}

function renderArchivedBanner(archivedCount) {
  const slot = $("archived-banner-slot");
  if (!slot) return;
  clear(slot);
  const show = state.activeTab === "chats" && state.activeFolder === "all" && archivedCount > 0;
  slot.classList.toggle("hidden", !show);
  if (!show) return;
  const isEn = state.lang === "en";
  slot.appendChild(
    el("button", {
      type: "button",
      class: "archived-banner-row",
      onclick: () => {
        state.activeFolder = "archived";
        renderTabsAndFolders();
        renderSidebarList();
      }
    },
    svgIcon("archive", { size: 20 }),
    el("span", { text: isEn ? "Archived chats" : "المحادثات المؤرشفة" }),
    el("span", { class: "archived-count", text: String(archivedCount) }))
  );
}

function renderTabsAndFolders() {
  const isEn = state.lang === "en";
  const uid = state.myProfile?.userId || "";
  $("tab-chats")?.classList.toggle("active", state.activeTab === "chats");
  $("tab-groups")?.classList.toggle("active", state.activeTab === "groups");
  $("tab-calls")?.classList.toggle("active", state.activeTab === "calls");
  $("tab-channels")?.classList.toggle("active", state.activeTab === "channels");

  const showQuick = state.activeTab === "chats" && state.activeFolder === "all" && !state.searchQuery.trim();
  $("moments-strip")?.classList.toggle("hidden", state.activeTab !== "chats" || Boolean(state.searchQuery.trim()));
  $("folder-chips")?.classList.toggle("hidden", state.activeTab !== "chats");
  const chCatBar = $("channel-category-bar");
  if (chCatBar) {
    chCatBar.classList.toggle("hidden", state.activeTab !== "channels");
    if (state.activeTab === "channels") {
      clear(chCatBar);
      const cats = [
        ["all", isEn ? "All" : "الكل"],
        ["general", isEn ? "General" : "عامة"],
        ["news", isEn ? "News" : "أخبار"],
        ["tech", isEn ? "Tech" : "تقنية"],
        ["education", isEn ? "Education" : "تعليم"],
        ["sports", isEn ? "Sports" : "رياضة"],
        ["entertainment", isEn ? "Entertainment" : "ترفيه"]
      ];
      for (const [id, lbl] of cats) {
        chCatBar.appendChild(el("button", {
          type: "button",
          class: `chip${state.channelCategoryFilter === id ? " active" : ""}`,
          text: lbl,
          onclick: () => {
            state.channelCategoryFilter = id;
            renderTabsAndFolders();
            renderSidebarList();
          }
        }));
      }
    }
  }
  $("pinned-quick-bubbles")?.classList.toggle("hidden", !showQuick);

  const actionRow = $("tab-action-row");
  if (actionRow) {
    actionRow.classList.toggle("hidden", state.activeTab !== "groups" && state.activeTab !== "channels");
    clear(actionRow);
    if (state.activeTab === "groups") {
      actionRow.appendChild(
        el("button", {
          type: "button",
          class: "action-card-btn primary",
          onclick: () => openNewGroupModal(getModalCtx())
        },
        svgIcon("users", { size: 20 }),
        el("div", { style: { minWidth: "0" } },
          el("div", { class: "action-card-title", text: t("newGroup") }),
          el("div", { class: "action-card-sub", text: isEn ? "Create or join" : "إنشاء أو انضمام" })
        ))
      );
      actionRow.appendChild(
        el("button", {
          type: "button",
          class: "action-card-btn",
          onclick: () => openCommunitiesModal(getModalCtx())
        },
        svgIcon("hub", { size: 20 }),
        el("div", { style: { minWidth: "0" } },
          el("div", { class: "action-card-title", text: isEn ? "Communities" : "المجتمعات" }),
          el("div", { class: "action-card-sub", text: isEn ? `${state.myCommunities.length} hubs` : `${state.myCommunities.length} مجتمع` })
        ))
      );
    } else if (state.activeTab === "channels") {
      actionRow.appendChild(
        el("button", {
          type: "button",
          class: "action-card-btn primary",
          onclick: () => openNewChannelModal(getModalCtx())
        },
        svgIcon("megaphone", { size: 20 }),
        el("div", { style: { minWidth: "0" } },
          el("div", { class: "action-card-title", text: t("newChannel") }),
          el("div", { class: "action-card-sub", text: isEn ? "Broadcast updates" : "بث للأعضاء" })
        ))
      );
      actionRow.appendChild(
        el("button", {
          type: "button",
          class: "action-card-btn",
          onclick: () => {
            state.searchOpen = true;
            $("sidebar-search-drawer")?.classList.remove("hidden");
            $("sidebar-search-input")?.focus();
          }
        },
        svgIcon("globe", { size: 20 }),
        el("div", { style: { minWidth: "0" } },
          el("div", { class: "action-card-title", text: isEn ? "Discover" : "استكشاف" }),
          el("div", { class: "action-card-sub", text: isEn ? `${state.publicChannels.length} public` : `${state.publicChannels.length} عامة` })
        ))
      );
    }
  }

  const fab = $("sidebar-fab-btn");
  if (fab) {
    const label = state.activeTab === "groups"
      ? t("newGroup")
      : state.activeTab === "channels"
      ? t("newChannel")
      : (isEn ? "New Chat" : "محادثة جديدة");
    fab.title = label;
    fab.setAttribute("aria-label", label);
    fab.classList.toggle("hidden", state.activeTab === "calls");
    clear(fab);
    fab.appendChild(svgIcon(state.activeTab === "channels" ? "megaphone" : "chat", { size: 22 }));
  }

  const chipsEl = $("folder-chips");
  if (!chipsEl) return;
  clear(chipsEl);

  const visibleConvs = state.conversations.filter((c) => !(c.lockedByIds || []).includes(uid));
  const nonArchived = visibleConvs.filter((c) => !(c.archivedByIds || []).includes(uid));
  const unreadTotal = nonArchived.filter((c) => ((c.unreadCount || {})[uid] || 0) > 0).length;
  const archivedCount = visibleConvs.filter((c) => (c.archivedByIds || []).includes(uid)).length;

  renderArchivedBanner(archivedCount);

  for (const [id, labelAr, labelEn] of DEFAULT_ANDROID_FOLDERS) {
    const base = isEn ? labelEn : labelAr;
    let label = base;
    if (id === "unread" && unreadTotal > 0) label = `${base} (${unreadTotal})`;
    else if (id === "archived" && archivedCount > 0) label = `${base} (${archivedCount})`;
    else if (id.startsWith("cat:")) {
      const cat = id.slice(4);
      const cnt = nonArchived.filter((c) => (c.folderCategory || "") === cat && ((c.unreadCount || {})[uid] || 0) > 0).length;
      if (cnt > 0) label = `${base} • ${cnt}`;
    }
    chipsEl.appendChild(
      el("button", {
        class: `chip${state.activeFolder === id ? " active" : ""}`,
        type: "button",
        text: label,
        onclick: () => {
          state.activeFolder = id;
          renderTabsAndFolders();
          renderSidebarList();
        }
      })
    );
  }

  for (const folderName of state.customFolders) {
    const key = `custom:${folderName}`;
    chipsEl.appendChild(
      el("button", {
        class: `chip${state.activeFolder === key ? " active" : ""}`,
        type: "button",
        onclick: () => {
          state.activeFolder = key;
          renderTabsAndFolders();
          renderSidebarList();
        }
      },
      el("span", { text: folderName }),
      el("span", {
        class: "chip-del",
        title: isEn ? "Remove folder" : "حذف المجلد",
        text: "×",
        onclick: (e) => {
          e.stopPropagation();
          state.customFolders = state.customFolders.filter((f) => f !== folderName);
          saveCustomFolders(state.customFolders);
          if (state.activeFolder === key) state.activeFolder = "all";
          renderTabsAndFolders();
          renderSidebarList();
        }
      }))
    );
  }

  chipsEl.appendChild(
    el("button", {
      class: "chip chip-add",
      type: "button",
      title: isEn ? "New Folder" : "مجلد جديد",
      "aria-label": isEn ? "New Folder" : "مجلد جديد",
      onclick: () => openAddFolderModal(getModalCtx())
    }, svgIcon("plus", { size: 14, strokeWidth: 2.4 }), el("span", { text: isEn ? "New Folder" : "مجلد جديد" }))
  );

  renderLockedVaultBar();
  renderInlineRequestsCard();
}

function makeConversationRow(conv, uid) {
  const disp = getConversationDisplay(conv);
  const unread = (conv.unreadCount || {})[uid] || 0;
  const pinned = (conv.pinnedByIds || []).includes(uid);
  const preview = conv.lastMessageText || (disp.isSelf ? t("myNotesSubtitle") : "");
  const avatarNode = disp.isSelf
    ? el("span", { class: "avatar md", style: { background: "linear-gradient(135deg, #00a884, #00796b)" } }, svgIcon("bookmark", { size: 20, filled: false }))
    : disp.isGroup
    ? el("span", { class: "avatar md", style: { background: disp.color } }, svgIcon("users", { size: 20 }))
    : makeAvatarEl({ name: disp.title, color: disp.color, sizeClass: "md" });
  return el("button", {
    class: `list-item${state.activeConvId === conv.id ? " active" : ""}`,
    type: "button",
    onclick: () => openConversation(conv.id)
  },
  avatarNode,
  el("div", { class: "list-item-body" },
    el("div", { class: "list-item-top" },
      el("span", { class: "list-item-title-wrap" },
        el("span", { class: "list-item-title", text: disp.title })
      ),
      el("span", { class: `list-item-time${unread > 0 ? " has-unread" : ""}`, text: formatTime(tsMillis(conv.lastMessageTimestamp || conv.updatedAt), state.lang) })
    ),
    el("div", { class: "list-item-bottom" },
      el("span", { class: "list-item-preview", text: preview }),
      el("span", { class: "list-item-meta-end" },
        pinned ? svgIcon("pin", { size: 13, className: "pin-indicator" }) : null,
        unread > 0 ? el("span", { class: "unread-badge", text: String(unread) }) : null
      )
    )
  ));
}

function renderLockedVaultBar() {
  const bar = $("locked-vault-bar");
  if (!bar) return;
  clear(bar);
  const uid = state.myProfile?.userId || "";
  const lockedConvs = state.conversations.filter((c) => (c.lockedByIds || []).includes(uid));
  if (state.activeTab !== "chats" || !lockedConvs.length) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  const isEn = state.lang === "en";
  bar.appendChild(
    el("button", {
      type: "button",
      class: "locked-vault-header",
      onclick: () => {
        if (state.vaultUnlocked) {
          state.vaultUnlocked = false;
          renderLockedVaultBar();
        } else {
          openVaultPinModal(getModalCtx(), {
            mode: "unlock",
            onSuccess: () => {
              state.vaultUnlocked = true;
              renderLockedVaultBar();
            }
          });
        }
      }
    },
    el("span", { class: "vault-left" },
      svgIcon(state.vaultUnlocked ? "unlock" : "lock", { size: 17 }),
      el("span", { text: isEn ? `Locked Chats (${lockedConvs.length})` : `المحادثات المقفلة (${lockedConvs.length})` })
    ),
    svgIcon(state.vaultUnlocked ? "chevronUp" : "chevronDown", { size: 17 }))
  );
  if (state.vaultUnlocked) {
    const listWrap = el("div", { class: "locked-vault-list" });
    for (const conv of lockedConvs) {
      listWrap.appendChild(makeConversationRow(conv, uid));
    }
    bar.appendChild(listWrap);
  }
}

function renderMomentsStrip() {
  const strip = $("moments-strip");
  clear(strip);

  // Add my moment button
  const addRing = el(
    "div",
    { class: "moment-ring add" },
    svgIcon("plus", { size: 22, strokeWidth: 2.2 })
  );
  strip.appendChild(
    el("button", {
      class: "moment-bubble",
      type: "button",
      onclick: () => openCreateMomentModal(getModalCtx())
    }, addRing, el("span", { class: "moment-label", text: t("newMoment") }))
  );

  const mutedAuthors = loadMutedMomentAuthors();
  const visibleMoments = state.moments.filter((m) => m.authorId === state.myProfile?.userId || !mutedAuthors.includes(String(m.authorId)));
  for (const m of visibleMoments) {
    const viewed = (m.viewedByIds || []).includes(state.myProfile?.userId);
    strip.appendChild(
      el("button", {
        class: "moment-bubble",
        type: "button",
        onclick: () => openMomentViewerModal(getModalCtx(), m)
      },
      el("div", { class: `moment-ring${viewed ? " viewed" : ""}` },
        makeAvatarEl({
          name: m.authorName || "M",
          color: m.authorAvatarColor || "#00a884",
          photoBase64: m.authorPhotoBase64,
          sizeClass: "sm"
        })
      ),
      el("span", { class: "moment-label", text: m.authorName || "NovaChat" }))
    );
  }
}

function getConversationDisplay(conv) {
  const uid = state.myProfile?.userId || "";
  if (conv.isSelfChat || conv.id === `notes_${uid}`) {
    return { title: t("myNotes"), color: "#00897b", isSelf: true, isGroup: false };
  }
  if (conv.isGroup || conv.id.startsWith("group_")) {
    return {
      title: conv.groupTitle || "Group",
      color: pickAvatarColor(conv.id),
      isSelf: false,
      isGroup: true
    };
  }
  const otherId = (conv.participantIds || []).find((id) => id !== uid) || uid;
  const title = (conv.participantNames || {})[otherId] || "NovaChat User";
  return { title, color: pickAvatarColor(otherId), isSelf: false, isGroup: false };
}

function getMergedChannels() {
  const map = new Map();
  for (const ch of state.myChannels) map.set(ch.id, ch);
  for (const ch of state.publicChannels) map.set(ch.id, ch);
  return Array.from(map.values()).sort(
    (a, b) => (b.lastPostTimestampMillis || 0) - (a.lastPostTimestampMillis || 0)
  );
}

function renderSidebarList() {
  const listEl = $("sidebar-list");
  clear(listEl);
  const q = state.searchQuery.trim().toLowerCase();
  const uid = state.myProfile?.userId || "";

  if (state.activeTab === "chats" || state.activeTab === "groups") {
    let items = state.conversations.filter((c) => {
      if ((c.lockedByIds || []).includes(uid)) return false;
      const isGrp = c.isGroup || c.id.startsWith("group_");
      if (state.activeTab === "groups") {
        return isGrp;
      }
      const archived = (c.archivedByIds || []).includes(uid);
      if (state.activeFolder === "archived") return archived;
      if (archived) return false;
      if (state.activeFolder === "unread") return ((c.unreadCount || {})[uid] || 0) > 0;
      if (state.activeFolder.startsWith("cat:")) {
        const catName = state.activeFolder.slice(4);
        return (c.folderCategory || "") === catName;
      }
      if (state.activeFolder.startsWith("custom:")) {
        const folderName = state.activeFolder.slice("custom:".length);
        return (c.folderCategory || "") === folderName;
      }
      return true;
    });

    if (q) {
      items = items.filter((c) => {
        const { title } = getConversationDisplay(c);
        return title.toLowerCase().includes(q) || String(c.lastMessageText || "").toLowerCase().includes(q);
      });
    }

    items.sort((a, b) => {
      const aPin = (a.pinnedByIds || []).includes(uid) ? 1 : 0;
      const bPin = (b.pinnedByIds || []).includes(uid) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return tsMillis(b.lastMessageTimestamp || b.updatedAt) - tsMillis(a.lastMessageTimestamp || a.updatedAt);
    });

    if (!items.length) {
      const isEn = state.lang === "en";
      if (state.conversationsLoading) {
        listEl.appendChild(
          el("div", { class: "sidebar-empty" },
            el("div", { style: { fontWeight: "700", marginBottom: "6px" }, text: isEn ? "Loading your chats..." : "جاري تحميل محادثاتك..." }),
            el("div", { style: { fontSize: "12px" }, text: isEn ? "Syncing securely with Firebase." : "تتم المزامنة بأمان مع السحابة." })
          )
        );
        return;
      }
      if (state.conversationsError) {
        listEl.appendChild(
          el("div", { class: "sidebar-empty" },
            el("div", { style: { fontWeight: "700", marginBottom: "6px", color: "var(--danger)" }, text: isEn ? "Could not load chats" : "تعذر تحميل المحادثات" }),
            el("div", { dir: "ltr", style: { fontSize: "11.5px", marginBottom: "10px", opacity: "0.85" }, text: String(state.conversationsError) }),
            el("button", {
              type: "button",
              class: "btn btn-primary btn-xs",
              text: isEn ? "Retry" : "إعادة المحاولة",
              onclick: () => {
                if (state.user?.uid) bindUserStreams(state.user.uid);
              }
            })
          )
        );
        return;
      }
      const acctLine = [state.myProfile?.email || state.user?.email || "", state.myInviteCode || ""]
        .filter(Boolean)
        .join(" • ");
      listEl.appendChild(
        el("div", { class: "sidebar-empty" },
          el("div", {
            style: { fontWeight: "700", marginBottom: "6px" },
            text: state.activeTab === "groups"
              ? (isEn ? "No groups yet" : "لا توجد مجموعات بعد")
              : t("noChatsYet")
          }),
          el("div", {
            text: state.activeTab === "groups"
              ? (isEn ? "Create a group or browse Communities above." : "أنشئ مجموعة جديدة أو استكشف المجتمعات بالأعلى.")
              : t("noChatsHint")
          }),
          acctLine
            ? el("div", {
                dir: "ltr",
                style: { marginTop: "10px", fontSize: "11.5px", color: "var(--text-secondary)" },
                text: acctLine
              })
            : null,
          state.activeTab === "chats" && state.myProfile
            ? el("button", {
                type: "button",
                class: "btn btn-secondary btn-xs",
                style: { marginTop: "10px" },
                text: isEn ? "Open My Notes" : "فتح ملاحظاتي المحفوظة",
                onclick: async () => {
                  try {
                    const notes = await ensureSelfNotesConversation(state.myProfile);
                    if (notes?.id) openConversation(notes.id);
                  } catch (err) {
                    showToast(`${t("errorGeneric")} (${err?.code || "err"})`, 4000);
                  }
                }
              })
            : null
        )
      );
      return;
    }

    for (const conv of items) {
      listEl.appendChild(makeConversationRow(conv, uid));
    }
    return;
  }

  if (state.activeTab === "channels") {
    let items = getMergedChannels();
    if (state.channelCategoryFilter && state.channelCategoryFilter !== "all") {
      items = items.filter((ch) => (ch.category || "general") === state.channelCategoryFilter);
    }
    if (q) {
      items = items.filter(
        (ch) => String(ch.title || "").toLowerCase().includes(q) || String(ch.handle || "").toLowerCase().includes(q)
      );
    }
    if (!items.length) {
      listEl.appendChild(el("div", { class: "sidebar-empty", text: t("noChannelsYet") }));
      return;
    }
    for (const ch of items) {
      listEl.appendChild(
        el("button", {
          class: `list-item${state.activeChannelId === ch.id ? " active" : ""}`,
          type: "button",
          onclick: () => openChannel(ch.id)
        },
        makeAvatarEl({ name: ch.title || "C", color: ch.avatarColor || "#027eb5", photoBase64: ch.photoBase64, sizeClass: "md" }),
        el("div", { class: "list-item-body" },
          el("div", { class: "list-item-top" },
            el("span", { class: "list-item-title-wrap" },
              el("span", { class: "list-item-title", text: ch.title || "Channel" }),
              ch.isVerified ? svgIcon("verified", { size: 15, className: "verified-icon" }) : null
            ),
            el("span", { class: "list-item-time", text: formatTime(ch.lastPostTimestampMillis, state.lang) })
          ),
          el("div", { class: "list-item-bottom" },
            el("span", { class: "list-item-preview", text: ch.lastPostText || `@${ch.handle || ""}` }),
            el("span", { class: "list-item-time", text: `${ch.subscriberCount || 0}` })
          )
        ))
      );
    }
    return;
  }

  // Calls tab matching ChatListScreen.kt: direct 1-on-1 contacts + call history
  const isEn = state.lang === "en";
  listEl.appendChild(
    el("div", { class: "info-box", style: { margin: "10px 12px" }, text: t("callsHonestNotice") })
  );
  const directContacts = state.conversations.filter(
    (c) => !(c.lockedByIds || []).includes(uid) && !(c.archivedByIds || []).includes(uid) && !c.isGroup && !c.isSelfChat && !c.id.startsWith("group_") && !c.id.startsWith("notes_")
  );
  if (directContacts.length) {
    for (const conv of directContacts) {
      const disp = getConversationDisplay(conv);
      listEl.appendChild(
        el("div", { class: "list-item", style: { cursor: "pointer" }, onclick: () => openConversation(conv.id) },
          makeAvatarEl({ name: disp.title, color: disp.color, sizeClass: "md" }),
          el("div", { class: "list-item-body" },
            el("div", { class: "list-item-top" },
              el("span", { class: "list-item-title", text: disp.title }),
              el("div", { class: "call-action-btns", onclick: (e) => e.stopPropagation() },
                el("button", {
                  class: "icon-btn icon-btn-accent",
                  type: "button",
                  title: isEn ? "Open chat" : "فتح المحادثة",
                  "aria-label": isEn ? "Open chat" : "فتح المحادثة",
                  onclick: () => openConversation(conv.id)
                }, svgIcon("phone", { size: 18 })),
                el("button", {
                  class: "icon-btn icon-btn-accent",
                  type: "button",
                  title: isEn ? "Video calls on Android app" : "مكالمات الفيديو متاحة عبر تطبيق أندرويد",
                  "aria-label": isEn ? "Video call info" : "مكالمة فيديو",
                  onclick: () => showToast(t("callsHonestNotice"), 4000)
                }, svgIcon("video", { size: 18 }))
              )
            ),
            el("div", { class: "list-item-preview", text: isEn ? "Voice & video calls via NovaChat Android" : "المكالمات الصوتية والمرئية المباشرة عبر تطبيق أندرويد" })
          ))
      );
    }
  }
  if (state.calls.length) {
    listEl.appendChild(el("div", { class: "section-label", style: { padding: "6px 14px" }, text: isEn ? "Recent Call History" : "سجل المكالمات الأخيرة" }));
    for (const call of state.calls) {
      const outgoing = call.callerId === uid;
      const label = outgoing ? t("outgoingCall") : t("incomingCall");
      const callIcon = el("span", { class: "avatar md", style: { background: "rgba(2, 126, 181, 0.22)", color: "#53bdeb" } },
        svgIcon(call.callType === "video" ? "video" : "phone", { size: 20 })
      );
      listEl.appendChild(
        el("div", { class: "list-item", style: { cursor: "default" } },
          callIcon,
          el("div", { class: "list-item-body" },
            el("div", { class: "list-item-top" },
              el("span", { class: "list-item-title", text: `${label} • ${call.status || ""}` }),
              el("span", { class: "list-item-time", text: formatTime(call.createdAtMillis || tsMillis(call.createdAt), state.lang) })
            ),
            el("div", { class: "list-item-preview", text: call.callerName || call.receiverName || "" })
          ))
      );
    }
  } else if (!directContacts.length) {
    listEl.appendChild(el("div", { class: "sidebar-empty", text: t("noCallsYet") }));
  }
}

function updateChatHeader() {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv) return;
  const uid = state.myProfile?.userId || "";
  const disp = getConversationDisplay(conv);
  const chatAvatar = $("chat-avatar");
  if (disp.isSelf) {
    clear(chatAvatar);
    chatAvatar.className = "avatar sm";
    chatAvatar.style.background = "linear-gradient(135deg, #00a884, #00796b)";
    chatAvatar.appendChild(svgIcon("bookmark", { size: 18 }));
  } else {
    renderAvatar(chatAvatar, {
      name: disp.title,
      color: disp.color,
      sizeClass: "sm"
    });
  }
  $("chat-title").textContent = disp.title;
  $("chat-subtitle").textContent = disp.isGroup
    ? `${(conv.participantIds || []).length} ${t("members")}`
    : disp.isSelf
    ? t("myNotesSubtitle")
    : "AES-256-GCM";

  const isAdmin = (conv.adminIds || []).includes(uid) || conv.createdBy === uid;
  const restricted = disp.isGroup && conv.onlyAdminsCanSend && !isAdmin;
  $("composer").classList.toggle("hidden", restricted);
  $("admin-only-bar").classList.toggle("hidden", !restricted);
  if (restricted) $("admin-only-bar").textContent = t("onlyAdminsCanSend");

  renderDisappearingAndPinnedBanners(conv);
  renderLiveAiBalanceBars();
}

function renderLiveAiBalanceBars() {
  const isEn = state.lang === "en";
  const sidebarSlot = $("live-ai-balance-bar");
  if (sidebarSlot) {
    clear(sidebarSlot);
    if (state.aiQuota) {
      sidebarSlot.classList.remove("hidden");
      sidebarSlot.appendChild(buildLiveAiBalanceBarEl({
        quota: state.aiQuota,
        expanded: state.aiBalanceExpanded,
        compact: false,
        isEn,
        onToggle: () => {
          state.aiBalanceExpanded = !state.aiBalanceExpanded;
          renderLiveAiBalanceBars();
        }
      }));
    } else {
      sidebarSlot.classList.add("hidden");
    }
  }
  const chatSlot = $("chat-ai-balance-slot");
  if (chatSlot) {
    clear(chatSlot);
    if (state.aiQuota && state.activeConvId) {
      chatSlot.classList.remove("hidden");
      chatSlot.appendChild(buildLiveAiBalanceBarEl({
        quota: state.aiQuota,
        expanded: state.chatAiBalanceExpanded,
        compact: true,
        isEn,
        onToggle: () => {
          state.chatAiBalanceExpanded = !state.chatAiBalanceExpanded;
          renderLiveAiBalanceBars();
        }
      }));
    } else {
      chatSlot.classList.add("hidden");
    }
  }
}

function renderDisappearingAndPinnedBanners(conv) {
  const isEn = state.lang === "en";
  const dBanner = $("disappearing-banner");
  if (dBanner) {
    clear(dBanner);
    const hrs = Number(conv?.disappearingDurationHours || 0);
    if (hrs > 0) {
      dBanner.classList.remove("hidden");
      dBanner.appendChild(svgIcon("timer", { size: 15 }));
      const label = hrs === 24
        ? (isEn ? "24 hours" : "24 ساعة")
        : hrs === 168
        ? (isEn ? "7 days" : "7 أيام")
        : hrs === 2160
        ? (isEn ? "90 days" : "90 يوماً")
        : `${hrs}h`;
      dBanner.appendChild(el("span", {
        text: isEn
          ? `Disappearing messages enabled (${label})`
          : `الرسائل ذاتية الاختفاء مفعّلة (${label})`
      }));
    } else {
      dBanner.classList.add("hidden");
    }
  }

  const pBanner = $("pinned-message-banner");
  if (!pBanner) return;
  clear(pBanner);
  const uid = state.myProfile?.userId || "";
  const pinnedList = state.messages.filter(
    (m) => m.isPinned && !m.isDeletedForEveryone && m.messageType !== "deleted" && !(m.deletedByIds || []).includes(uid)
  );
  const latestPinned = pinnedList[pinnedList.length - 1];
  if (!latestPinned || !conv) {
    pBanner.classList.add("hidden");
    return;
  }
  pBanner.classList.remove("hidden");
  const preview = isReadablePlainText(latestPinned.plainText)
    ? latestPinned.plainText
    : (latestPinned.caption || latestPinned.fileName || latestPinned.messageType || "");
  pBanner.appendChild(el("button", {
    type: "button",
    class: "pinned-banner-btn",
    onclick: () => jumpToMessage(latestPinned.id)
  },
  svgIcon("pin", { size: 16 }),
  el("span", { class: "pinned-banner-text" },
    el("span", { class: "pinned-banner-title", text: isEn ? "Pinned message" : "رسالة مثبّتة" }),
    el("span", { class: "pinned-banner-preview", text: String(preview).slice(0, 90) })
  )));
  pBanner.appendChild(el("button", {
    type: "button",
    class: "icon-btn",
    style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px" },
    title: t("unpin"),
    "aria-label": t("unpin"),
    onclick: () => toggleMessagePin(conv, latestPinned.id, false)
  }, svgIcon("close", { size: 16 })));
}

function jumpToMessage(msgId) {
  const container = $("messages-container");
  if (!container || !msgId) return;
  const target = Array.from(container.querySelectorAll(".msg-bubble")).find((n) => n.dataset.msgId === msgId);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.remove("is-highlighted");
  void target.offsetWidth;
  target.classList.add("is-highlighted");
  setTimeout(() => target.classList.remove("is-highlighted"), 1700);
}

function closeChatPopovers() {
  state.moreMenuOpen = false;
  state.emojiOpen = false;
  state.attachOpen = false;
  $("chat-more-menu")?.classList.add("hidden");
  $("chat-more-menu-btn")?.setAttribute("aria-expanded", "false");
  const emojiSlot = $("emoji-popover-slot");
  if (emojiSlot) {
    emojiSlot.classList.add("hidden");
    clear(emojiSlot);
  }
  const attachSlot = $("attach-sheet-slot");
  if (attachSlot) {
    attachSlot.classList.add("hidden");
    clear(attachSlot);
  }
}

function toggleMoreMenu() {
  const menu = $("chat-more-menu");
  const btn = $("chat-more-menu-btn");
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!menu || !conv) return;
  if (state.moreMenuOpen) {
    closeChatPopovers();
    return;
  }
  closeChatPopovers();
  state.moreMenuOpen = true;
  btn?.setAttribute("aria-expanded", "true");
  clear(menu);
  const uid = state.myProfile?.userId || "";
  const isEn = state.lang === "en";
  const pinned = (conv.pinnedByIds || []).includes(uid);
  const archived = (conv.archivedByIds || []).includes(uid);
  const locked = (conv.lockedByIds || []).includes(uid);
  const hrs = Number(conv.disappearingDurationHours || 0);

  const addItem = (iconName, label, onClick, muted = false) => {
    menu.appendChild(el("button", {
      type: "button",
      role: "menuitem",
      class: `chat-menu-item${muted ? " muted-icon" : ""}`,
      onclick: () => {
        closeChatPopovers();
        onClick();
      }
    }, svgIcon(iconName, { size: 18 }), el("span", { text: label })));
  };

  const isGrp = Boolean(conv.isGroup || conv.id.startsWith("group_"));
  addItem("info", isEn ? "Chat Info & Media" : "معلومات المحادثة والوسائط", () => openChatInfoAndGalleryModal(getModalCtx(), conv));
  addItem("search", isEn ? "Search in Chat" : "بحث في المحادثة", () => openInChatSearchModal({ isEn, messages: state.messages, lang: state.lang, onJump: jumpToMessage }));
  addItem("star", isEn ? "Starred & Important" : "الرسائل الهامة والمميزة", () => openStarredMessagesModal({ isEn, messages: state.messages, lang: state.lang, onJump: jumpToMessage }));
  menu.appendChild(el("div", { class: "chat-menu-sep" }));
  addItem("clock", isEn ? "Scheduled Messages" : "الرسائل المجدولة", () => openScheduledMessagesModal({ isEn, conv, myProfile: state.myProfile, lang: state.lang }));
  addItem("bell", isEn ? "Smart Reminders" : "التذكيرات الذكية", () => openSmartRemindersModal({ isEn, conv, myProfile: state.myProfile, lang: state.lang }));
  addItem("palette", isEn ? "Photo Studio" : "استوديو الصور", () => openPhotoStudioModal({ isEn, onSendFile: handleFileSelected }));
  addItem("sliders", isEn ? "Audio Studio" : "استوديو الصوت", () => openAudioStudioModal({ isEn, onSendFile: handleFileSelected }));
  addItem("sparkles", isEn ? "Sticker Studio" : "استوديو الملصقات", () => openStickerMakerModal({ isEn, myProfile: state.myProfile, onSendSticker: sendStickerToActiveChat }));
  addItem("edit", isEn ? "Annotate Image" : "التعليق والتوقيع على صورة", () => openImageAnnotatorModal({ isEn, onSendFile: handleFileSelected }));
  addItem("video", isEn ? "Video Note" : "رسالة فيديو دائرية", () => openVideoNoteRecorderModal({ isEn, onSendVideoNote: sendVideoNoteToActiveChat }));
  if (isGrp) {
    addItem("barChart", isEn ? "Group Polls & Quizzes" : "استطلاعات الرأي والمسابقات", () => openGroupPollsModal({ isEn, conv, myProfile: state.myProfile }));
    addItem("calendar", isEn ? "Group Events" : "الفعاليات والمواعيد", () => openGroupEventsModal({ isEn, conv, myProfile: state.myProfile, lang: state.lang }));
    addItem("hash", isEn ? "Group Topics" : "مواضيع المجموعة", () => openGroupTopicsModal({
      isEn,
      conv,
      myProfile: state.myProfile,
      activeTopicId: state.activeTopicId,
      onSelectTopic: (tid) => {
        state.activeTopicId = tid;
        renderGroupTopicsBar(conv);
        renderMessages();
      }
    }));
  }
  menu.appendChild(el("div", { class: "chat-menu-sep" }));
  addItem("timer", hrs > 0 ? (isEn ? `Disappearing (${hrs}h)` : `الرسائل المختفية (${hrs}س)`) : (isEn ? "Disappearing Messages" : "الرسائل ذاتية الاختفاء"), () => {
    openDisappearingTimerModal({
      isEn,
      currentHours: hrs,
      onSave: async (nextHrs) => {
        try {
          await setDisappearingDuration(conv.id, nextHrs);
          showToast(nextHrs > 0 ? (isEn ? "Disappearing timer updated." : "تم تحديث مؤقت اختفاء الرسائل.") : (isEn ? "Disappearing messages turned off." : "تم إيقاف اختفاء الرسائل."));
        } catch {
          showToast(t("errorGeneric"));
        }
      }
    });
  }, hrs === 0);
  addItem("palette", isEn ? "Chat Theme & Wallpaper" : "مظهر الدردشة والخلفية", () => openChatThemeModal(getModalCtx(), conv.id));
  menu.appendChild(el("div", { class: "chat-menu-sep" }));
  addItem("pin", pinned ? t("unpin") : t("pin"), () => toggleConversationFlag(conv.id, "pinnedByIds", uid, !pinned), !pinned);
  addItem("archive", archived ? t("unarchive") : t("archive"), () => toggleConversationFlag(conv.id, "archivedByIds", uid, !archived), !archived);
  addItem(locked ? "unlock" : "lock", locked ? (isEn ? "Unlock Chat" : "إلغاء قفل المحادثة") : (isEn ? "Lock Chat" : "قفل المحادثة"), () => {
    if (locked) {
      toggleConversationFlag(conv.id, "lockedByIds", uid, false);
    } else {
      openVaultPinModal(getModalCtx(), {
        mode: "setup",
        onSuccess: () => toggleConversationFlag(conv.id, "lockedByIds", uid, true)
      });
    }
  }, !locked);
  menu.appendChild(el("div", { class: "chat-menu-sep" }));
  addItem("download", isEn ? "Export Chat (TXT)" : "تصدير المحادثة (TXT)", () => exportChatAsTxt(getConversationDisplay(conv).title, state.messages, state.lang));
  addItem("shield", t("safetyNumber"), () => openSafetyNumberModal(getModalCtx(), conv.id, getConversationDisplay(conv).title));

  menu.classList.remove("hidden");
}

function syncComposerActionButtons() {
  const input = $("message-input");
  const hasText = Boolean(input && input.value.trim().length > 0);
  const isRecording = Boolean(state.mediaRecorder && state.mediaRecorder.state === "recording");
  const showSend = !isRecording && (hasText || Boolean(state.editingMsg));
  $("send-btn")?.classList.toggle("hidden", !showSend);
  $("voice-btn")?.classList.toggle("hidden", showSend);
}

function insertEmojiAtCursor(emoji) {
  const input = $("message-input");
  if (!input) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
  const nextPos = start + emoji.length;
  input.focus();
  input.setSelectionRange(nextPos, nextPos);
  syncComposerActionButtons();
}

function sendLiveLocation() {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv) return;
  const isEn = state.lang === "en";
  if (!navigator.geolocation) {
    showToast(isEn ? "Geolocation is not supported in this browser." : "الموقع الجغرافي غير مدعوم في هذا المتصفح.");
    return;
  }
  showToast(isEn ? "Getting your current location..." : "جارٍ تحديد موقعك الحالي...");
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
      const text = isEn
        ? `📍 Shared Location\nLat: ${lat}, Lng: ${lng}\n${url}`
        : `📍 موقع جغرافي مشارك\nالإحداثيات: ${lat}, ${lng}\n${url}`;
      try {
        await sendEncryptedMessage({
          conversation: conv,
          myProfile: state.myProfile,
          plainContent: text,
          messageType: "text"
        });
      } catch {
        showToast(t("errorGeneric"));
      }
    },
    () => {
      showToast(isEn ? "Location permission denied or unavailable." : "تم رفض إذن الموقع أو تعذر تحديده.");
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function applyActiveChatTheme(convId) {
  const pane = $("main-pane");
  const view = $("chat-view");
  if (!pane || !view) return;
  if (!convId) {
    pane.style.background = "";
    pane.classList.remove("no-doodle");
    view.classList.remove("chat-theme-custom");
    view.style.removeProperty("--custom-bubble-out");
    view.style.removeProperty("--custom-bubble-out-text");
    view.style.removeProperty("--custom-bubble-in");
    view.style.removeProperty("--custom-bubble-in-text");
    return;
  }
  const cfg = loadChatTheme(convId);
  const preset = resolveChatThemePreset(cfg.presetId);
  const isCustom = preset.id !== "default" || Boolean(cfg.customOutgoingHex);
  const useAppDark = document.documentElement.getAttribute("data-theme") !== "light";
  const top = preset.isDark === null && !useAppDark ? preset.bgTopLight : preset.bgTop;
  const bot = preset.isDark === null && !useAppDark ? preset.bgBottomLight : preset.bgBottom;
  const outBg = cfg.customOutgoingHex || (preset.isDark === null && !useAppDark ? preset.outgoingLight : preset.outgoing);
  const inBg = preset.isDark === null && !useAppDark ? preset.incomingLight : preset.incoming;

  pane.classList.toggle("no-doodle", cfg.showDoodlePattern === false);
  if (isCustom) {
    pane.style.background = `linear-gradient(160deg, ${top}, ${bot})`;
    view.classList.add("chat-theme-custom");
    view.style.setProperty("--custom-bubble-out", outBg);
    view.style.setProperty("--custom-bubble-out-text", isDarkHex(outBg) ? "#ffffff" : "#111b21");
    view.style.setProperty("--custom-bubble-in", inBg);
    view.style.setProperty("--custom-bubble-in-text", isDarkHex(inBg) ? "#e9edef" : "#111b21");
  } else {
    pane.style.background = "";
    view.classList.remove("chat-theme-custom");
    view.style.removeProperty("--custom-bubble-out");
    view.style.removeProperty("--custom-bubble-out-text");
    view.style.removeProperty("--custom-bubble-in");
    view.style.removeProperty("--custom-bubble-in-text");
  }
}

function isSelfNotesConv(conv) {
  const uid = state.myProfile?.userId || "";
  return Boolean(conv && (conv.isSelfChat || conv.id === `notes_${uid}`));
}

function renderSavedWorkspaceBar(conv) {
  const bar = $("saved-workspace-bar");
  if (!bar) return;
  if (!isSelfNotesConv(conv)) {
    bar.classList.add("hidden");
    clear(bar);
    return;
  }
  bar.classList.remove("hidden");
  clear(bar);
  const uid = state.myProfile?.userId || "";
  const isEn = state.lang === "en";
  const alive = state.messages.filter(
    (m) => !(m.deletedByIds || []).includes(uid) && !m.isDeletedForEveryone && m.messageType !== "deleted"
  );
  const counts = { all: alive.length, tasks: 0, files: 0, links: 0, media: 0 };
  for (const m of alive) {
    const c = classifySavedWorkspace(m);
    if (c.isTask) counts.tasks++;
    if (c.isFile) counts.files++;
    if (c.hasUrl) counts.links++;
    if (c.isMedia) counts.media++;
  }
  const tabs = [
    ["all", isEn ? "All" : "الكل", counts.all, "bookmark"],
    ["tasks", isEn ? "Tasks" : "المهام", counts.tasks, "check"],
    ["files", isEn ? "Files" : "الملفات", counts.files, "file"],
    ["links", isEn ? "Links" : "الروابط", counts.links, "link"],
    ["media", isEn ? "Media" : "الوسائط", counts.media, "image"]
  ];
  for (const [key, label, count, iconName] of tabs) {
    bar.appendChild(
      el("button", {
        type: "button",
        class: `chip${state.savedFilter === key ? " active" : ""}`,
        onclick: () => {
          state.savedFilter = key;
          renderSavedWorkspaceBar(conv);
          renderMessages();
        }
      },
      svgIcon(iconName, { size: 13 }),
      el("span", { text: `${label} (${count})` }))
    );
  }
}

function renderGroupTopicsBar(conv) {
  const bar = $("group-topics-bar");
  if (!bar) return;
  const isGrp = Boolean(conv && (conv.isGroup || conv.id.startsWith("group_")));
  clear(bar);
  if (!isGrp || !state.groupTopics.length) {
    bar.classList.add("hidden");
    return;
  }
  const isEn = state.lang === "en";
  bar.classList.remove("hidden");
  bar.appendChild(el("button", {
    type: "button",
    class: `chip${!state.activeTopicId ? " active" : ""}`,
    text: isEn ? "All" : "الكل",
    onclick: () => {
      state.activeTopicId = "";
      renderGroupTopicsBar(conv);
      renderMessages();
    }
  }));
  for (const topic of state.groupTopics) {
    bar.appendChild(el("button", {
      type: "button",
      class: `chip${state.activeTopicId === topic.id ? " active" : ""}`,
      text: `${topic.iconEmoji || "💬"} ${topic.title}`,
      onclick: () => {
        state.activeTopicId = topic.id;
        renderGroupTopicsBar(conv);
        renderMessages();
      }
    }));
  }
}

function openConversation(convId) {
  closeChatPopovers();
  state.activeConvId = convId;
  state.activeChannelId = null;
  state.replyTo = null;
  state.editingMsg = null;
  state.savedFilter = "all";
  state.groupTopics = [];
  state.activeTopicId = "";
  state.selectedMsgIds = new Set();
  renderSelectionActionBar();
  updateContextBar();

  $("empty-state")?.classList.add("hidden");
  $("channel-view")?.classList.add("hidden");
  $("chat-view")?.classList.remove("hidden");
  $("app-shell")?.classList.add("showing-chat");

  const conv = state.conversations.find((c) => c.id === convId);
  applyActiveChatTheme(convId);
  updateChatHeader();
  renderGroupTopicsBar(conv);
  renderSavedWorkspaceBar(conv);
  renderSidebarList();
  renderLockedVaultBar();
  if (state.myProfile?.userId || state.user?.uid) {
    markConversationRead(convId, state.myProfile?.userId || state.user?.uid);
  }
  syncComposerActionButtons();

  topicsUnsub?.();
  topicsUnsub = null;
  if (conv && (conv.isGroup || conv.id.startsWith("group_"))) {
    topicsUnsub = subscribeGroupTopics(convId, (topics) => {
      state.groupTopics = topics;
      renderGroupTopicsBar(state.conversations.find((c) => c.id === convId));
    });
  }

  msgUnsub?.();
  clear($("messages-container"));
  msgUnsub = subscribeMessages(
    convId,
    (items) => {
      state.messages = items;
      const currentConv = state.conversations.find((c) => c.id === convId);
      renderDisappearingAndPinnedBanners(currentConv);
      renderSavedWorkspaceBar(currentConv);
      renderMessages();
      if (state.myProfile?.userId || state.user?.uid) {
        markConversationRead(convId, state.myProfile?.userId || state.user?.uid);
      }
    },
    (err) => showToast(`${t("errorGeneric")} (${err?.code || "msg"})`, 4000)
  );
}

function closeActivePane() {
  closeChatPopovers();
  state.activeConvId = null;
  state.activeChannelId = null;
  state.savedFilter = "all";
  state.groupTopics = [];
  state.activeTopicId = "";
  state.selectedMsgIds = new Set();
  renderSelectionActionBar();
  msgUnsub?.();
  msgUnsub = null;
  topicsUnsub?.();
  topicsUnsub = null;
  channelPostsUnsub?.();
  channelPostsUnsub = null;
  applyActiveChatTheme(null);
  $("chat-ai-balance-slot")?.classList.add("hidden");
  $("disappearing-banner")?.classList.add("hidden");
  $("pinned-message-banner")?.classList.add("hidden");
  $("group-topics-bar")?.classList.add("hidden");
  $("saved-workspace-bar")?.classList.add("hidden");
  $("chat-view")?.classList.add("hidden");
  $("channel-view")?.classList.add("hidden");
  $("empty-state")?.classList.remove("hidden");
  $("app-shell")?.classList.remove("showing-chat");
  renderSidebarList();
  renderLockedVaultBar();
}

function updateContextBar() {
  const bar = $("context-bar");
  if (state.editingMsg) {
    bar.classList.remove("hidden");
    $("context-bar-title").textContent = t("editingMessage");
    $("context-bar-preview").textContent = state.editingMsg.plainText || "";
    $("message-input").value = state.editingMsg.plainText || "";
    $("message-input").focus();
  } else if (state.replyTo) {
    bar.classList.remove("hidden");
    $("context-bar-title").textContent = `${t("replyingTo")} ${state.replyTo.senderName}`;
    $("context-bar-preview").textContent = state.replyTo.preview;
  } else {
    bar.classList.add("hidden");
  }
  syncComposerActionButtons();
}

async function resolveMediaElement(msg, convId) {
  const type = msg.messageType || "text";
  const raw = msg.plainText || "";
  const ptr = parseStoragePointer(raw);

  if (ptr) {
    const cacheKey = `${convId}:${ptr.path}`;
    const placeholder = el("div", { style: { fontSize: "12.5px", color: "var(--text-secondary)", padding: "6px 0" }, text: t("loading") });
    const mimeHint =
      type === "image" ? "image/jpeg"
      : type === "audio" || type === "voice" ? "audio/webm"
      : type === "video" ? "video/mp4"
      : "application/octet-stream";

    (async () => {
      try {
        let blobUrl = mediaBlobCache.get(cacheKey);
        if (!blobUrl) {
          blobUrl = await resolveStorageMediaUrl(ptr.path, ptr.iv, convId, mimeHint);
          mediaBlobCache.set(cacheKey, blobUrl);
        }
        clear(placeholder);
        if (type === "image") {
          placeholder.appendChild(el("img", {
            class: "msg-media-img",
            src: blobUrl,
            alt: msg.caption || t("photoMessage"),
            loading: "lazy",
            onclick: (e) => {
              e.stopPropagation();
              openImageLightbox(blobUrl, msg.caption || msg.fileName || t("photoMessage"));
            }
          }));
        } else if (type === "sticker") {
          placeholder.appendChild(el("img", { class: "msg-sticker-img", src: blobUrl, alt: msg.fileName || "Sticker" }));
        } else if (type === "video_note") {
          placeholder.appendChild(el("video", { class: "msg-video-note", controls: true, playsinline: true, src: blobUrl, onclick: (e) => e.stopPropagation() }));
        } else if (type === "video") {
          placeholder.appendChild(el("video", { class: "msg-video", controls: true, playsinline: true, src: blobUrl, onclick: (e) => e.stopPropagation() }));
        } else if (type === "audio" || type === "voice") {
          placeholder.appendChild(el("audio", { class: "msg-audio", controls: true, src: blobUrl }));
        } else {
          placeholder.appendChild(el("a", {
            class: "msg-file-link",
            href: blobUrl,
            download: msg.fileName || "file",
            onclick: (e) => e.stopPropagation()
          }, svgIcon("file", { size: 17 }), el("span", { text: msg.fileName || t("openFile") })));
        }
      } catch {
        clear(placeholder);
        placeholder.appendChild(el("span", { class: "msg-deleted-row" }, svgIcon("paperclip", { size: 15 }), el("span", { text: msg.fileName || t("fileMessage") })));
      }
    })();
    return placeholder;
  }

  if (type === "sticker") {
    const src = safeImageSrc(raw);
    return src
      ? el("img", { class: "msg-sticker-img", src, alt: msg.fileName || "Sticker", loading: "lazy" })
      : el("div", { class: "msg-deleted-row" }, svgIcon("sparkles", { size: 16 }), el("span", { text: state.lang === "en" ? "Sticker" : "ملصق" }));
  }
  if (type === "image") {
    const src = safeImageSrc(raw);
    return src
      ? el("img", {
          class: "msg-media-img",
          src,
          alt: msg.caption || t("photoMessage"),
          loading: "lazy",
          onclick: (e) => {
            e.stopPropagation();
            openImageLightbox(src, msg.caption || msg.fileName || t("photoMessage"));
          }
        })
      : el("div", { class: "msg-deleted-row" }, svgIcon("image", { size: 16 }), el("span", { text: t("photoMessage") }));
  }
  if (type === "audio" || type === "voice") {
    const src = safeAudioSrc(raw);
    return src
      ? el("audio", { class: "msg-audio", controls: true, src, onclick: (e) => e.stopPropagation() })
      : el("div", { class: "msg-deleted-row" }, svgIcon("mic", { size: 16 }), el("span", { text: t("voiceMessage") }));
  }
  if (type === "video_note" || type === "video") {
    const src = safeVideoSrc(raw);
    if (src) {
      return el("video", {
        class: type === "video_note" ? "msg-video-note" : "msg-video",
        controls: true,
        playsinline: true,
        src,
        onclick: (e) => e.stopPropagation()
      });
    }
    return el("div", { class: "msg-deleted-row" }, svgIcon("video", { size: 16 }), el("span", { text: msg.caption || t("videoMessage") }));
  }
  if (type === "file") {
    const href = safeFileDataUrl(raw, msg.fileName);
    const label = `${msg.fileName || t("fileMessage")}${msg.fileSize ? ` (${msg.fileSize})` : ""}`;
    return href
      ? el("a", { class: "msg-file-link", href, download: msg.fileName || "file", onclick: (e) => e.stopPropagation() }, svgIcon("file", { size: 17 }), el("span", { text: label }))
      : el("div", { class: "msg-deleted-row" }, svgIcon("file", { size: 16 }), el("span", { text: label }));
  }
  return null;
}

function renderMessages() {
  const container = $("messages-container");
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 140;
  clear(container);

  container.appendChild(el("div", { class: "e2ee-banner" }, svgIcon("lock", { size: 14 }), el("span", { text: t("e2eeBanner") })));

  const uid = state.myProfile?.userId || "";
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  const isGroup = conv && (conv.isGroup || conv.id.startsWith("group_"));
  const inSelfNotes = isSelfNotesConv(conv);
  let lastDateKey = "";
  let renderedCount = 0;

  for (const msg of state.messages) {
    if ((msg.deletedByIds || []).includes(uid)) continue;
    if (isGroup && state.activeTopicId && (msg.topicId || "") !== state.activeTopicId) continue;
    if (inSelfNotes && state.savedFilter !== "all") {
      if (msg.isDeletedForEveryone || msg.messageType === "deleted") continue;
      const cls = classifySavedWorkspace(msg);
      if (state.savedFilter === "tasks" && !cls.isTask) continue;
      if (state.savedFilter === "files" && !cls.isFile) continue;
      if (state.savedFilter === "links" && !cls.hasUrl) continue;
      if (state.savedFilter === "media" && !cls.isMedia) continue;
    }
    renderedCount++;
    const ms = tsMillis(msg.createdAt) || Date.now();
    const d = new Date(ms);
    const dateKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (dateKey !== lastDateKey) {
      lastDateKey = dateKey;
      container.appendChild(el("div", { class: "date-divider", text: formatDateDivider(ms, t, state.lang) }));
    }

    const isOut = msg.senderId === uid;
    const isDeleted = msg.isDeletedForEveryone || msg.messageType === "deleted";
    const mType = msg.messageType || "text";
    const isImageBubble = !isDeleted && !msg.isViewOnce && (mType === "image" || mType === "sticker" || mType === "video_note");
    const isMediaCornerMenu = !isDeleted && !msg.isViewOnce && (mType === "image" || mType === "video" || mType === "sticker" || mType === "video_note");
    const isBorderlessMedia = !isDeleted && !msg.isViewOnce && (mType === "sticker" || mType === "video_note");
    const inSelMode = state.selectedMsgIds.size > 0;
    const isChecked = state.selectedMsgIds.has(msg.id);

    const bubble = el("div", {
      class: `msg-bubble${isDeleted ? " deleted" : ""}${isImageBubble ? " media-only" : ""}${isBorderlessMedia ? " borderless-media" : ""}`,
      dataset: { msgId: msg.id }
    });

    if (isGroup && !isOut && !isDeleted) {
      bubble.appendChild(el("div", { class: "msg-sender", text: msg.isAnonymous ? (msg.anonymousAlias || "Anonymous") : (msg.senderName || "Member") }));
    }

    if (msg.replyToText && !isDeleted) {
      bubble.appendChild(
        el("div", { class: "msg-reply-quote" },
          el("div", { class: "msg-reply-sender", text: msg.replyToSender || "" }),
          el("div", { text: msg.replyToText })
        )
      );
    }

    if (isDeleted) {
      bubble.appendChild(el("div", { class: "msg-deleted-row" }, svgIcon("ban", { size: 15 }), el("span", { text: t("deletedMessage") })));
    } else if (msg.isViewOnce) {
      bubble.appendChild(el("div", { class: "msg-deleted-row" }, svgIcon("eye", { size: 15 }), el("span", { text: t("viewOnceMessage") })));
    } else if (mType === "text") {
      bubble.appendChild(el("div", { class: "msg-text", text: msg.plainText || "" }));
    } else {
      resolveMediaElement(msg, state.activeConvId).then((node) => {
        if (!node) return;
        const metaNode = bubble.querySelector(".msg-caption, .msg-meta");
        if (metaNode) bubble.insertBefore(node, metaNode);
        else bubble.appendChild(node);
      });
      if (msg.caption) {
        bubble.appendChild(el("div", { class: "msg-text msg-caption", text: msg.caption }));
      }
    }

    // Reactions
    const reactEntries = Object.values(msg.reactions || {}).filter(Boolean);
    if (reactEntries.length > 0 && !isDeleted) {
      const counts = {};
      for (const e of reactEntries) counts[e] = (counts[e] || 0) + 1;
      const reactRow = el("div", { class: "msg-reactions" });
      for (const [emoji, cnt] of Object.entries(counts)) {
        reactRow.appendChild(
          el("button", {
            class: "reaction-pill",
            type: "button",
            text: cnt > 1 ? `${emoji} ${cnt}` : emoji,
            onclick: (e) => {
              e.stopPropagation();
              if (state.selectedMsgIds.size > 0) {
                toggleMessageSelection(msg.id);
                return;
              }
              toggleMessageReaction(state.activeConvId, msg, uid, emoji);
            }
          })
        );
      }
      bubble.appendChild(reactRow);
    }

    // Meta line with crisp vector ticks
    const meta = el("div", { class: "msg-meta" },
      msg.isImportant ? svgIcon("flag", { size: 12, className: "meta-important", filled: true }) : null,
      msg.isPinned ? svgIcon("pin", { size: 12, className: "meta-pin" }) : null,
      msg.isStarred ? svgIcon("star", { size: 12, className: "meta-star", filled: true }) : null,
      msg.isEdited && !isDeleted ? el("span", { text: t("edited") }) : null,
      el("span", { text: formatTime(ms, state.lang) }),
      isOut
        ? svgIcon(msg.status === "read" ? "checks" : "check", {
            size: 14,
            className: msg.status === "read" ? "read-tick" : "sent-tick",
            strokeWidth: 2.1
          })
        : null
    );
    bubble.appendChild(meta);

    // Compact 3-dots contextual button (overlay corner for media, whisper-subtle beside bubble for text/audio/file)
    let moreBtn = null;
    if (!isDeleted && !inSelMode) {
      moreBtn = el("button", {
        type: "button",
        class: `msg-more-btn${isMediaCornerMenu ? " msg-more-btn-overlay" : ""}`,
        title: state.lang === "en" ? "Message options" : "خيارات الرسالة",
        "aria-label": state.lang === "en" ? "Message options" : "خيارات الرسالة",
        onclick: (e) => {
          e.stopPropagation();
          openMessageActionsSheet(msg, conv, ms);
        }
      }, svgIcon("more", { size: 16 }));
      if (isMediaCornerMenu) bubble.appendChild(moreBtn);
    }

    // Long-press enters multi-select mode cleanly
    if (!isDeleted) {
      let lpTimer = null;
      let lpMoved = false;
      bubble.addEventListener("pointerdown", (e) => {
        if (e.button === 2) return;
        lpMoved = false;
        lpTimer = setTimeout(() => {
          lpTimer = null;
          if (!lpMoved) {
            navigator.vibrate?.(18);
            toggleMessageSelection(msg.id);
          }
        }, 460);
      });
      const cancelLp = () => {
        if (lpTimer) {
          clearTimeout(lpTimer);
          lpTimer = null;
        }
      };
      bubble.addEventListener("pointermove", () => { lpMoved = true; cancelLp(); });
      bubble.addEventListener("pointerup", cancelLp);
      bubble.addEventListener("pointercancel", cancelLp);
      bubble.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openMessageActionsSheet(msg, conv, ms);
      });
    }

    const rowInner = el("div", { class: "msg-row-wrap" }, bubble, (!isMediaCornerMenu && moreBtn) ? moreBtn : null);
    const checkEl = inSelMode && !isDeleted
      ? el("span", { class: `msg-select-check${isChecked ? " checked" : ""}`, "aria-hidden": "true" },
          isChecked ? svgIcon("check", { size: 14, strokeWidth: 2.8 }) : null)
      : null;

    const row = el("div", {
      class: `msg-row ${isOut ? "out" : "in"}${inSelMode ? " selection-active" : ""}${isChecked ? " is-checked" : ""}`,
      onclick: (e) => {
        if (state.selectedMsgIds.size === 0 || isDeleted) return;
        e.stopPropagation();
        toggleMessageSelection(msg.id);
      }
    }, checkEl, rowInner);

    container.appendChild(row);
  }

  if (inSelfNotes && state.savedFilter !== "all" && renderedCount === 0) {
    container.appendChild(
      el("div", { class: "date-divider", style: { marginTop: "24px" }, text: state.lang === "en" ? "No items in this category yet." : "لا توجد عناصر في هذا التصنيف بعد." })
    );
  }

  if (nearBottom || container.scrollTop === 0) {
    container.scrollTop = container.scrollHeight;
  }
}

/* ==================== V15: MESSAGE 3-DOT SHEET & MULTI-SELECT ==================== */

async function resolveMessageMediaFile(msg, convId) {
  const type = msg.messageType || "text";
  const raw = msg.plainText || "";
  const mimeHint =
    type === "image" ? "image/jpeg"
    : type === "sticker" ? "image/png"
    : type === "audio" || type === "voice" ? "audio/webm"
    : type === "video" || type === "video_note" ? "video/mp4"
    : "application/octet-stream";
  const fallbackName =
    msg.fileName ||
    (type === "image" ? "novachat_photo.jpg"
      : type === "sticker" ? "novachat_sticker.png"
      : type === "audio" || type === "voice" ? "novachat_audio.webm"
      : type === "video" || type === "video_note" ? "novachat_video.mp4"
      : "novachat_file");
  const ptr = parseStoragePointer(raw);
  let url = "";
  if (ptr) {
    const cacheKey = `${convId}:${ptr.path}`;
    url = mediaBlobCache.get(cacheKey) || await resolveStorageMediaUrl(ptr.path, ptr.iv, convId, mimeHint);
    mediaBlobCache.set(cacheKey, url);
  } else if (type === "image" || type === "sticker") {
    url = safeImageSrc(raw);
  } else if (type === "audio" || type === "voice") {
    url = safeAudioSrc(raw);
  } else if (type === "video" || type === "video_note") {
    url = safeVideoSrc(raw);
  } else if (type === "file") {
    url = safeFileDataUrl(raw, fallbackName);
  }
  if (!url) return null;
  const resp = await fetch(url);
  const blob = await resp.blob();
  return new File([blob], fallbackName, { type: blob.type || mimeHint });
}

async function downloadMessageMedia(msg, convId) {
  try {
    const file = await resolveMessageMediaFile(msg, convId);
    if (!file) {
      showToast(state.lang === "en" ? "Media unavailable." : "تعذر تجهيز الملف للتحميل.");
      return false;
    }
    const dlUrl = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = dlUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
    return true;
  } catch {
    showToast(state.lang === "en" ? "Download failed." : "فشل تحميل الملف.");
    return false;
  }
}

function toggleMessageSelection(msgId) {
  if (!msgId) return;
  if (state.selectedMsgIds.has(msgId)) state.selectedMsgIds.delete(msgId);
  else state.selectedMsgIds.add(msgId);
  renderSelectionActionBar();
  renderMessages();
}

function clearMessageSelection() {
  if (state.selectedMsgIds.size === 0) return;
  state.selectedMsgIds.clear();
  renderSelectionActionBar();
  renderMessages();
}

function getSelectedMessages() {
  const uid = state.myProfile?.userId || "";
  return state.messages.filter(
    (m) =>
      state.selectedMsgIds.has(m.id) &&
      !(m.deletedByIds || []).includes(uid) &&
      !m.isDeletedForEveryone &&
      m.messageType !== "deleted"
  );
}

function openMessageActionsSheet(msg, conv, ms) {
  const uid = state.myProfile?.userId || "";
  const isEn = state.lang === "en";
  const isOut = msg.senderId === uid;
  const mType = msg.messageType || "text";
  const canDeleteAll = isOut && Date.now() - ms <= APP_CONFIG.deleteForEveryoneWindowMs;
  const canCopy = (mType === "text" && isReadablePlainText(msg.plainText)) || isReadablePlainText(msg.caption);
  const copyPayload = mType === "text" ? msg.plainText : msg.caption;

  const typeLabelMap = {
    text: isEn ? "Text message" : "رسالة نصية",
    image: isEn ? "Photo" : "صورة",
    audio: isEn ? "Audio" : "مقطع صوتي",
    voice: isEn ? "Voice note" : "تسجيل صوتي",
    video: isEn ? "Video" : "فيديو",
    video_note: isEn ? "Video note" : "رسالة فيديو دائرية",
    sticker: isEn ? "Sticker" : "ملصق",
    file: isEn ? "Document" : "ملف"
  };

  const reactRow = el("div", { class: "msg-sheet-reactions" },
    ...["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) =>
      el("button", {
        type: "button",
        class: "msg-sheet-emoji",
        text: emoji,
        onclick: () => {
          toggleMessageReaction(state.activeConvId, msg, uid, emoji);
          closeModal();
        }
      })
    )
  );

  const list = el("div", { class: "msg-sheet-list" });
  const addSheetItem = (iconName, label, onClick, variant = "") => {
    list.appendChild(
      el("button", {
        type: "button",
        class: `msg-sheet-item${variant ? ` ${variant}` : ""}`,
        onclick: () => {
          closeModal();
          onClick();
        }
      }, svgIcon(iconName, { size: 18 }), el("span", { text: label }))
    );
  };
  const addDivider = () => list.appendChild(el("div", { class: "msg-sheet-divider" }));

  // Type-specific editing & saving tools
  if (mType === "image" && !msg.isViewOnce) {
    addSheetItem("palette", isEn ? "Edit in Photo Studio" : "تعديل في استوديو الصور", async () => {
      const f = await resolveMessageMediaFile(msg, state.activeConvId);
      if (f) openPhotoStudioModal({ isEn, initialFile: f, onSendFile: handleFileSelected });
      else showToast(isEn ? "Could not load photo." : "تعذر تحميل الصورة.");
    }, "accent");
    addSheetItem("edit", isEn ? "Annotate / Draw on Photo" : "رسم وتعليق على الصورة", async () => {
      const f = await resolveMessageMediaFile(msg, state.activeConvId);
      if (f) openImageAnnotatorModal({ isEn, initialFile: f, onSendFile: handleFileSelected });
      else showToast(isEn ? "Could not load photo." : "تعذر تحميل الصورة.");
    }, "accent");
    addSheetItem("sparkles", isEn ? "Create Sticker from Photo" : "تحويل الصورة إلى ملصق", async () => {
      const f = await resolveMessageMediaFile(msg, state.activeConvId);
      if (f) openStickerMakerModal({ isEn, myProfile: state.myProfile, initialFile: f, onSendSticker: sendStickerToActiveChat });
      else showToast(isEn ? "Could not load photo." : "تعذر تحميل الصورة.");
    }, "accent");
    addSheetItem("download", isEn ? "Save Photo" : "حفظ الصورة", () => downloadMessageMedia(msg, state.activeConvId));
    addDivider();
  } else if ((mType === "audio" || mType === "voice") && !msg.isViewOnce) {
    addSheetItem("sliders", isEn ? "Edit in Audio Studio" : "تعديل في استوديو الصوت", async () => {
      const f = await resolveMessageMediaFile(msg, state.activeConvId);
      if (f) openAudioStudioModal({ isEn, initialFile: f, onSendFile: handleFileSelected });
      else showToast(isEn ? "Could not load audio." : "تعذر تحميل الصوت.");
    }, "accent");
    addSheetItem("download", isEn ? "Save Audio" : "حفظ الصوت", () => downloadMessageMedia(msg, state.activeConvId));
    addDivider();
  } else if ((mType === "video" || mType === "video_note" || mType === "file" || mType === "sticker") && !msg.isViewOnce) {
    addSheetItem(
      "download",
      mType === "file"
        ? (isEn ? "Download File" : "تحميل الملف")
        : (isEn ? "Save Media" : "حفظ الوسائط"),
      () => downloadMessageMedia(msg, state.activeConvId),
      "accent"
    );
    addDivider();
  }

  // Common actions
  addSheetItem("reply", t("reply"), () => {
    state.editingMsg = null;
    state.replyTo = {
      id: msg.id,
      senderName: msg.senderName || "User",
      preview: (msg.plainText || msg.caption || msg.messageType || "").slice(0, 100)
    };
    updateContextBar();
  });
  if (canCopy) {
    addSheetItem("copy", t("copy"), async () => {
      await navigator.clipboard?.writeText(String(copyPayload || "")).catch(() => {});
      showToast(t("copied"));
    });
  }
  if (mType === "text" && isOut) {
    addSheetItem("edit", t("edit"), () => {
      state.replyTo = null;
      state.editingMsg = msg;
      updateContextBar();
    });
  }
  addSheetItem("star", msg.isStarred ? t("unstar") : t("star"), () =>
    toggleMessageStar(state.activeConvId, msg.id, !msg.isStarred)
  );
  addSheetItem("flag", msg.isImportant ? (isEn ? "Unmark Important" : "إلغاء مهم") : (isEn ? "Mark Important" : "تحديد كمهم"), () =>
    toggleMessageImportant(state.activeConvId, msg.id, !msg.isImportant)
  );
  if (conv) {
    addSheetItem("pin", msg.isPinned ? t("unpin") : t("pin"), () =>
      toggleMessagePin(conv, msg.id, !msg.isPinned)
    );
  }
  addSheetItem("forward", isEn ? "Forward" : "إعادة توجيه", () => {
    openForwardMessageModal({
      isEn,
      msg,
      conversations: state.conversations,
      myProfile: state.myProfile,
      getDisplay: getConversationDisplay
    });
  });
  addSheetItem("info", isEn ? "Message Info" : "معلومات الرسالة", () =>
    openMessageInfoModal({ isEn, msg, ms, lang: state.lang })
  );
  addDivider();
  addSheetItem("check", isEn ? "Select Message" : "تحديد الرسالة (تحديد متعدد)", () => {
    toggleMessageSelection(msg.id);
  }, "accent");
  addDivider();
  addSheetItem("trash", t("deleteForMe"), () =>
    deleteMessageForMe(state.activeConvId, msg.id, uid), "danger"
  );
  if (canDeleteAll) {
    addSheetItem("ban", t("deleteForEveryone"), () =>
      deleteMessageForEveryone(state.activeConvId, msg.id), "danger"
    );
  }

  openModal({
    title: isEn ? "Message Options" : "خيارات الرسالة",
    bodyNodes: [
      el("div", { class: "msg-sheet-type-tag", text: typeLabelMap[mType] || typeLabelMap.text }),
      reactRow,
      list
    ]
  });
}

function renderSelectionActionBar() {
  const bar = $("selection-action-bar");
  const header = document.querySelector("#chat-view .chat-header");
  if (!bar) return;
  const selected = getSelectedMessages();
  if (selected.length === 0) {
    bar.classList.add("hidden");
    header?.classList.remove("hidden");
    clear(bar);
    return;
  }

  header?.classList.add("hidden");
  bar.classList.remove("hidden");
  clear(bar);

  const uid = state.myProfile?.userId || "";
  const isEn = state.lang === "en";
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  const count = selected.length;
  const single = count === 1 ? selected[0] : null;
  const singleType = single ? (single.messageType || "text") : "";

  const copyable = selected.filter((m) =>
    ((m.messageType || "text") === "text" && isReadablePlainText(m.plainText)) ||
    isReadablePlainText(m.caption)
  );
  const mediaMsgs = selected.filter((m) =>
    ["image", "audio", "voice", "video", "video_note", "file", "sticker"].includes(m.messageType || "") &&
    !m.isViewOnce
  );
  const allMineDeletable = selected.every(
    (m) => m.senderId === uid && Date.now() - (tsMillis(m.createdAt) || Date.now()) <= APP_CONFIG.deleteForEveryoneWindowMs
  );
  const allStarred = selected.every((m) => Boolean(m.isStarred));
  const allImportant = selected.every((m) => Boolean(m.isImportant));

  const left = el("div", { class: "selection-bar-left" },
    el("button", {
      type: "button",
      class: "icon-btn",
      "aria-label": isEn ? "Cancel selection" : "إلغاء التحديد",
      onclick: clearMessageSelection
    }, svgIcon("close", { size: 19 })),
    el("span", { class: "selection-count-badge", text: isEn ? `${count} selected` : `${count} محدد` }),
    el("button", {
      type: "button",
      class: "sel-action-btn",
      text: isEn ? "All" : "الكل",
      onclick: () => {
        const aliveIds = state.messages
          .filter((m) => !(m.deletedByIds || []).includes(uid) && !m.isDeletedForEveryone && m.messageType !== "deleted")
          .map((m) => m.id);
        state.selectedMsgIds = new Set(aliveIds);
        renderSelectionActionBar();
        renderMessages();
      }
    })
  );

  const actions = el("div", { class: "selection-bar-actions" });
  const addSelBtn = (iconName, label, onClick, cls = "") => {
    actions.appendChild(
      el("button", {
        type: "button",
        class: `sel-action-btn${cls ? ` ${cls}` : ""}`,
        title: label,
        onclick: onClick
      }, svgIcon(iconName, { size: 15 }), el("span", { text: label }))
    );
  };

  // Contextual actions strictly matched to selected message types
  if (single && singleType === "image" && !single.isViewOnce) {
    addSelBtn("palette", isEn ? "Studio" : "استوديو", async () => {
      const f = await resolveMessageMediaFile(single, state.activeConvId);
      clearMessageSelection();
      if (f) openPhotoStudioModal({ isEn, initialFile: f, onSendFile: handleFileSelected });
    });
    addSelBtn("sparkles", isEn ? "Sticker" : "ملصق", async () => {
      const f = await resolveMessageMediaFile(single, state.activeConvId);
      clearMessageSelection();
      if (f) openStickerMakerModal({ isEn, myProfile: state.myProfile, initialFile: f, onSendSticker: sendStickerToActiveChat });
    });
  }
  if (single && (singleType === "audio" || singleType === "voice") && !single.isViewOnce) {
    addSelBtn("sliders", isEn ? "Audio Studio" : "استوديو الصوت", async () => {
      const f = await resolveMessageMediaFile(single, state.activeConvId);
      clearMessageSelection();
      if (f) openAudioStudioModal({ isEn, initialFile: f, onSendFile: handleFileSelected });
    });
  }
  if (single) {
    addSelBtn("reply", t("reply"), () => {
      state.editingMsg = null;
      state.replyTo = {
        id: single.id,
        senderName: single.senderName || "User",
        preview: (single.plainText || single.caption || single.messageType || "").slice(0, 100)
      };
      clearMessageSelection();
      updateContextBar();
    });
    if (singleType === "text" && single.senderId === uid) {
      addSelBtn("edit", t("edit"), () => {
        state.replyTo = null;
        state.editingMsg = single;
        clearMessageSelection();
        updateContextBar();
      });
    }
    if (conv) {
      addSelBtn("pin", single.isPinned ? t("unpin") : t("pin"), () => {
        toggleMessagePin(conv, single.id, !single.isPinned);
        clearMessageSelection();
      });
    }
  }
  if (copyable.length > 0) {
    addSelBtn("copy", count > 1 ? (isEn ? `Copy (${copyable.length})` : `نسخ (${copyable.length})`) : t("copy"), async () => {
      const joined = copyable.map((m) => (m.messageType || "text") === "text" ? m.plainText : m.caption).join("\n");
      await navigator.clipboard?.writeText(joined).catch(() => {});
      showToast(t("copied"));
      clearMessageSelection();
    });
  }
  if (mediaMsgs.length > 0) {
    addSelBtn("download", mediaMsgs.length > 1 ? (isEn ? `Save (${mediaMsgs.length})` : `حفظ (${mediaMsgs.length})`) : (isEn ? "Save" : "حفظ"), async () => {
      let ok = 0;
      for (const m of mediaMsgs) {
        if (await downloadMessageMedia(m, state.activeConvId)) ok++;
      }
      if (ok > 0) showToast(isEn ? `Saved ${ok} file(s)` : `تم حفظ ${ok} ملف`);
      clearMessageSelection();
    });
  }
  addSelBtn("star", allStarred ? t("unstar") : t("star"), async () => {
    await Promise.all(selected.map((m) => toggleMessageStar(state.activeConvId, m.id, !allStarred)));
    clearMessageSelection();
  });
  addSelBtn("flag", allImportant ? (isEn ? "Unmark" : "إلغاء مهم") : (isEn ? "Important" : "مهم"), async () => {
    await Promise.all(selected.map((m) => toggleMessageImportant(state.activeConvId, m.id, !allImportant)));
    clearMessageSelection();
  });
  if (single) {
    addSelBtn("forward", isEn ? "Forward" : "توجيه", () => {
      const target = single;
      clearMessageSelection();
      openForwardMessageModal({
        isEn,
        msg: target,
        conversations: state.conversations,
        myProfile: state.myProfile,
        getDisplay: getConversationDisplay
      });
    });
  } else if (copyable.length > 0) {
    addSelBtn("forward", isEn ? "Forward Text" : "توجيه النص", () => {
      const combined = {
        messageType: "text",
        plainText: copyable.map((m) => `${m.senderName ? `${m.senderName}: ` : ""}${(m.messageType || "text") === "text" ? m.plainText : m.caption}`).join("\n")
      };
      clearMessageSelection();
      openForwardMessageModal({
        isEn,
        msg: combined,
        conversations: state.conversations,
        myProfile: state.myProfile,
        getDisplay: getConversationDisplay
      });
    });
  }
  addSelBtn("trash", isEn ? "Delete" : "حذف", () => {
    openModal({
      title: isEn ? `Delete ${count} message(s)?` : `حذف ${count} رسالة؟`,
      bodyNodes: [
        el("div", {
          class: "info-box",
          text: isEn
            ? "Choose whether to remove these messages for you only or for everyone."
            : "اختر حذف الرسائل المحددة لديك فقط أو لدى الجميع."
        })
      ],
      footerNodes: [
        el("button", { type: "button", class: "btn btn-secondary", text: isEn ? "Cancel" : "إلغاء", onclick: closeModal }),
        el("button", {
          type: "button",
          class: "btn btn-danger",
          text: t("deleteForMe"),
          onclick: async () => {
            closeModal();
            await Promise.all(selected.map((m) => deleteMessageForMe(state.activeConvId, m.id, uid)));
            clearMessageSelection();
          }
        }),
        allMineDeletable
          ? el("button", {
              type: "button",
              class: "btn btn-danger",
              text: t("deleteForEveryone"),
              onclick: async () => {
                closeModal();
                await Promise.all(selected.map((m) => deleteMessageForEveryone(state.activeConvId, m.id)));
                clearMessageSelection();
              }
            })
          : null
      ]
    });
  }, "danger");

  bar.appendChild(left);
  bar.appendChild(actions);
}

/* ==================== CHANNELS ==================== */

function getActiveChannel() {
  return getMergedChannels().find((c) => c.id === state.activeChannelId) || null;
}

function updateChannelHeader() {
  const ch = getActiveChannel();
  if (!ch) return;
  const uid = state.myProfile?.userId || "";
  renderAvatar($("channel-avatar"), {
    name: ch.title || "C",
    color: ch.avatarColor || "#027eb5",
    photoBase64: ch.photoBase64,
    sizeClass: "sm"
  });
  $("channel-title").textContent = `${ch.title || "Channel"}${ch.isVerified ? " ✓" : ""}`;
  $("channel-subtitle").textContent = `@${ch.handle || ""} • ${ch.subscriberCount || 0} ${t("subscribers")}`;

  const isAdmin = ch.ownerId === uid || (ch.adminIds || []).includes(uid);
  const isSub = (ch.subscriberIds || []).includes(uid);
  const isMuted = (ch.mutedByIds || []).includes(uid);
  $("channel-composer").classList.toggle("hidden", !isAdmin);
  $("channel-poll-btn")?.classList.toggle("hidden", !isAdmin);
  $("channel-sub-btn").classList.toggle("hidden", ch.ownerId === uid);
  $("channel-sub-btn").textContent = isSub ? t("subscribed") : t("subscribe");
  $("channel-sub-btn").className = `btn ${isSub ? "btn-secondary" : "btn-primary"} btn-xs`;
  const muteBtn = $("channel-mute-btn");
  if (muteBtn) {
    muteBtn.classList.toggle("is-muted", isMuted);
    muteBtn.title = isMuted ? (state.lang === "en" ? "Unmute" : "إلغاء الكتم") : (state.lang === "en" ? "Mute" : "كتم القناة");
  }
  const pinBanner = $("channel-pinned-banner");
  if (pinBanner) {
    if (ch.pinnedPostPreview) {
      clear(pinBanner);
      pinBanner.appendChild(el("div", { class: "pinned-banner-btn" },
        svgIcon("pin", { size: 15 }),
        el("div", { class: "pinned-banner-text" },
          el("span", { class: "pinned-banner-title", text: state.lang === "en" ? "Pinned Post" : "منشور مثبّت" }),
          el("span", { class: "pinned-banner-preview", text: ch.pinnedPostPreview })
        )
      ));
      pinBanner.classList.remove("hidden");
    } else {
      pinBanner.classList.add("hidden");
    }
  }
}

function openChannel(channelId) {
  state.activeChannelId = channelId;
  state.activeConvId = null;
  msgUnsub?.();
  msgUnsub = null;

  applyActiveChatTheme(null);
  $("empty-state")?.classList.add("hidden");
  $("chat-view")?.classList.add("hidden");
  $("channel-view")?.classList.remove("hidden");
  $("app-shell")?.classList.add("showing-chat");

  updateChannelHeader();
  renderSidebarList();

  channelPostsUnsub?.();
  channelPostsUnsub = subscribeChannelPosts(channelId, (posts) => {
    state.channelPosts = posts;
    renderChannelPosts();
  });
}

function renderChannelPosts() {
  const container = $("channel-posts-container");
  clear(container);
  const ch = getActiveChannel();
  const uid = state.myProfile?.userId || "";
  if (!ch) return;

  const isAdmin = ch.ownerId === uid || (ch.adminIds || []).includes(uid);
  const isEn = state.lang === "en";
  for (const post of state.channelPosts) {
    const card = el("div", { class: "channel-post-card" },
      el("div", { class: "channel-post-header" },
        el("span", { text: `${post.isPinned ? "📌 " : ""}${post.showAuthorSignature !== false ? (post.authorName || ch.title) : ch.title}` }),
        el("span", { style: { display: "inline-flex", alignItems: "center", gap: "6px" } },
          isAdmin ? el("button", {
            type: "button",
            class: "btn btn-ghost",
            style: { minHeight: "26px", padding: "0 6px", fontSize: "11px" },
            text: post.isPinned ? (isEn ? "Unpin" : "إلغاء التثبيت") : (isEn ? "Pin" : "تثبيت"),
            onclick: () => toggleChannelPinPost(ch, post, !post.isPinned).catch(() => showToast(t("errorGeneric")))
          }) : null,
          el("span", { text: formatTime(post.createdAtMillis, state.lang) })
        )
      )
    );
    const imgSrc = safeImageSrc(post.imageBase64);
    if (imgSrc) card.appendChild(el("img", { class: "msg-media-img", src: imgSrc, alt: ch.title }));
    if (post.text) card.appendChild(el("div", { class: "channel-post-text", text: post.text }));

    if (post.pollQuestion && Array.isArray(post.pollOptions) && post.pollOptions.length > 0) {
      const votes = post.pollVotes || {};
      const total = Object.keys(votes).length;
      const pollWrap = el("div", { class: "channel-poll-card" },
        el("div", { class: "channel-poll-title", text: `📊 ${post.pollQuestion}` })
      );
      post.pollOptions.forEach((opt, idx) => {
        const count = Object.values(votes).filter((v) => String(v) === String(idx)).length;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const mine = String(votes[uid]) === String(idx);
        pollWrap.appendChild(el("button", {
          type: "button",
          class: `poll-bar-btn${mine ? " selected" : ""}`,
          onclick: () => voteChannelPoll(ch.id, post, uid, idx).catch(() => showToast(t("errorGeneric")))
        },
        el("span", { class: "poll-bar-fill", style: { width: `${pct}%` } }),
        el("span", { class: "poll-bar-label", text: `${mine ? "✓ " : ""}${opt}` }),
        el("span", { class: "poll-bar-pct", text: `${pct}% (${count})` })));
      });
      pollWrap.appendChild(el("div", {
        class: "prod-card-meta",
        text: isEn ? `${total} vote(s)${post.isAnonymousPoll ? " • Anonymous" : ""}` : `${total} صوت${post.isAnonymousPoll ? " • مجهول" : ""}`
      }));
      card.appendChild(pollWrap);
    }

    const reactRow = el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } });
    for (const emoji of ["👍", "❤️", "🔥", "🎉"]) {
      const count = Object.values(post.reactions || {}).filter((v) => v === emoji).length;
      reactRow.appendChild(
        el("button", {
          class: "reaction-pill",
          type: "button",
          text: count > 0 ? `${emoji} ${count}` : emoji,
          onclick: () => reactToChannelPost(ch.id, post, uid, emoji).catch(() => showToast(t("errorGeneric")))
        })
      );
    }

    card.appendChild(
      el("div", { class: "channel-post-footer" },
        reactRow,
        el("div", { style: { display: "flex", alignItems: "center", gap: "10px" } },
          el("span", { text: `👁 ${post.viewCount || 0}` }),
          ch.allowComments !== false
            ? el("button", {
                class: "btn btn-ghost",
                type: "button",
                style: { minHeight: "30px", padding: "0 6px", fontSize: "12px" },
                text: `💬 ${post.commentCount || 0} ${t("comments")}`,
                onclick: () => openPostCommentsModal(getModalCtx(), ch, post)
              })
            : null
        )
      )
    );
    container.appendChild(card);
  }
}

/* ==================== MEDIA & VOICE ==================== */

async function handleFileSelected(file) {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!file || !conv) return;
  if (file.size > APP_CONFIG.maxStorageUploadBytes) {
    showToast(t("fileTooLarge"));
    return;
  }
  try {
    if (file.type.startsWith("image/")) {
      const compressed = await compressImageToBase64(file, 1024, 0.72);
      if (compressed.length <= APP_CONFIG.maxInlineImageChars) {
        await sendEncryptedMessage({
          conversation: conv,
          myProfile: state.myProfile,
          plainContent: `data:image/jpeg;base64,${compressed}`,
          messageType: "image",
          fileName: file.name,
          fileSize: formatBytes(file.size)
        });
      } else {
        const bytes = await fileToBytes(file);
        const ptr = await uploadEncryptedMediaBlob(conv.id, bytes, "jpg");
        await sendEncryptedMessage({
          conversation: conv,
          myProfile: state.myProfile,
          plainContent: ptr,
          messageType: "image",
          fileName: file.name,
          fileSize: formatBytes(file.size)
        });
      }
    } else {
      const bytes = await fileToBytes(file);
      const ext = file.name.split(".").pop() || "bin";
      const ptr = await uploadEncryptedMediaBlob(conv.id, bytes, ext);
      await sendEncryptedMessage({
        conversation: conv,
        myProfile: state.myProfile,
        plainContent: ptr,
        messageType: file.type.startsWith("audio/") ? "audio" : file.type.startsWith("video/") ? "video" : "file",
        fileName: file.name,
        fileSize: formatBytes(file.size)
      });
    }
  } catch {
    showToast(t("errorGeneric"));
  }
}

async function sendStickerToActiveChat(rawBase64, label = "sticker") {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv || !rawBase64) return;
  try {
    const cleanB64 = String(rawBase64).includes("base64,") ? String(rawBase64).split("base64,").pop() : String(rawBase64);
    await sendEncryptedMessage({
      conversation: conv,
      myProfile: state.myProfile,
      plainContent: `data:image/webp;base64,${cleanB64}`,
      messageType: "sticker",
      fileName: `${String(label || "sticker").slice(0, 32)}.png`,
      topicId: state.activeTopicId || ""
    });
  } catch {
    showToast(t("errorGeneric"));
  }
}

async function sendVideoNoteToActiveChat(blob, durationSec = 0) {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv || !blob) return;
  try {
    const ext = blob.type && blob.type.includes("mp4") ? "mp4" : "webm";
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const ptr = await uploadEncryptedMediaBlob(conv.id, bytes, ext);
    await sendEncryptedMessage({
      conversation: conv,
      myProfile: state.myProfile,
      plainContent: ptr,
      messageType: "video_note",
      audioDurationSec: Math.max(1, Math.round(durationSec || 0)),
      fileName: `videonote-${Date.now()}.${ext}`,
      fileSize: formatBytes(blob.size),
      topicId: state.activeTopicId || ""
    });
  } catch {
    showToast(t("errorGeneric"));
  }
}

async function toggleVoiceRecording() {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv) return;

  if (state.mediaRecorder && state.mediaRecorder.state === "recording") {
    state.recordCancelled = false;
    state.mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.recordChunks = [];
    state.recordSeconds = 0;
    state.recordCancelled = false;
    const recorder = new MediaRecorder(stream);
    state.mediaRecorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.recordChunks.push(e.data);
    };
    recorder.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      clearInterval(state.recordTimerId);
      $("recording-indicator").classList.add("hidden");
      $("message-input").classList.remove("hidden");
      const vBtn = $("voice-btn");
      if (vBtn) {
        clear(vBtn);
        vBtn.classList.remove("is-active");
        vBtn.appendChild(svgIcon("mic", { size: 21 }));
      }
      syncComposerActionButtons();
      const duration = state.recordSeconds;
      if (state.recordCancelled || state.recordChunks.length === 0) return;

      try {
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(state.recordChunks, { type: mimeType });
        const b64 = await blobToBase64NoPrefix(blob);
        if (b64.length <= APP_CONFIG.maxInlineAudioChars) {
          await sendEncryptedMessage({
            conversation: conv,
            myProfile: state.myProfile,
            plainContent: `data:${mimeType};base64,${b64}`,
            messageType: "audio",
            mediaDuration: duration
          });
        } else {
          const buf = new Uint8Array(await blob.arrayBuffer());
          const ptr = await uploadEncryptedMediaBlob(conv.id, buf, "webm");
          await sendEncryptedMessage({
            conversation: conv,
            myProfile: state.myProfile,
            plainContent: ptr,
            messageType: "audio",
            mediaDuration: duration
          });
        }
      } catch {
        showToast(t("errorGeneric"));
      }
    };

    recorder.start();
    $("message-input").classList.add("hidden");
    $("recording-indicator").classList.remove("hidden");
    const vBtn = $("voice-btn");
    if (vBtn) {
      clear(vBtn);
      vBtn.classList.remove("hidden");
      vBtn.classList.add("is-active");
      vBtn.appendChild(svgIcon("stop", { size: 18 }));
    }
    $("send-btn")?.classList.add("hidden");
    $("recording-timer").textContent = "00:00";
    state.recordTimerId = setInterval(() => {
      state.recordSeconds += 1;
      $("recording-timer").textContent = formatDuration(state.recordSeconds);
    }, 1000);
  } catch {
    showToast(t("micDenied"));
  }
}

function renderAll() {
  applyTranslations();
  renderProfileHeader();
  renderLiveAiBalanceBars();
  renderTabsAndFolders();
  renderMomentsStrip();
  renderLockedVaultBar();
  renderSidebarList();
  if (state.activeConvId) {
    applyActiveChatTheme(state.activeConvId);
    updateChatHeader();
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    renderSavedWorkspaceBar(conv);
    renderMessages();
  }
  if (state.activeChannelId) {
    updateChannelHeader();
    renderChannelPosts();
  }
}

/* ==================== BOOT & EVENT LISTENERS ==================== */

function bindEvents() {
  onEl("auth-lang-btn", "click", () => setLanguage(state.lang === "ar" ? "en" : "ar"));
  onEl("auth-theme-btn", "click", () => setTheme(state.theme === "dark" ? "light" : "dark"));
  onEl("auth-tab-login", "click", () => setAuthMode("login"));
  onEl("auth-tab-register", "click", () => setAuthMode("register"));
  onEl("auth-tab-qr", "click", () => setAuthMode("qr"));
  onEl("qr-refresh-btn", "click", () => startQrPairing());
  onEl("qr-copy-btn", "click", async () => {
    if (!state.qrPairingCode) return;
    await navigator.clipboard?.writeText(state.qrPairingCode).catch(() => {});
    showToast(t("copied"));
  });
  const handleGoogleSignIn = async (btnEl, hint = "", tokenToConsume = "") => {
    clearAuthErrors();
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.dataset.origText = btnEl.textContent || "";
      btnEl.textContent = t("loading");
    }
    try {
      const user = await loginWithGoogle(hint);
      if (user && tokenToConsume) consumePairingSession(tokenToConsume);
    } catch (err) {
      showAuthError(mapAuthError(err));
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        if (btnEl.dataset.origText) btnEl.textContent = btnEl.dataset.origText;
      }
    }
  };

  onEl("qr-continue-google-btn", "click", () => {
    const hint = state.qrApproved?.ownerEmail || "";
    const tokenToConsume = state.qrApproved?.sessionToken || state.qrSessionToken;
    handleGoogleSignIn($("qr-continue-google-btn"), hint, tokenToConsume);
  });

  $("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("auth-email-input").value.trim();
    const password = $("auth-password-input").value;
    const submitBtn = $("auth-submit-btn");
    submitBtn.disabled = true;
    clearAuthErrors();
    try {
      if (state.authMode === "login") {
        await loginWithEmail(email, password);
      } else {
        const name = $("auth-name-input").value.trim();
        const phone = $("auth-phone-input").value.trim();
        await registerWithEmail(name, email, password, phone);
        showToast(t("verifyEmailNotice"));
      }
    } catch (err) {
      showAuthError(mapAuthError(err));
    } finally {
      submitBtn.disabled = false;
    }
  });

  $("auth-reset-btn").addEventListener("click", async () => {
    const email = $("auth-email-input").value.trim();
    if (!email) {
      showAuthError(t("email"));
      return;
    }
    try {
      await requestPasswordReset(email);
      showToast(t("resetEmailSent"));
    } catch (err) {
      showAuthError(mapAuthError(err));
    }
  });

  onEl("auth-google-btn", "click", () => {
    handleGoogleSignIn($("auth-google-btn"));
  });

  onEl("open-settings-btn", "click", () => openFullSettingsModal(getModalCtx()));
  onEl("open-profile-btn", "click", () => openProfileModal(getModalCtx()));
  onEl("open-linked-devices-btn", "click", () => openLinkedDevicesModal(getModalCtx()));
  onEl("open-requests-btn", "click", () => openRequestsModal(getModalCtx()));
  onEl("open-ai-btn", "click", () => openNovaAiModal(getModalCtx()));
  onEl("quick-ai-pill", "click", () => openNovaAiModal(getModalCtx()));
  onEl("quick-notes-pill", "click", async () => {
    const profile = state.myProfile || (state.user ? {
      userId: state.user.uid,
      displayName: state.user.displayName || state.user.email?.split("@")[0] || "NovaChat User"
    } : null);
    if (!profile) return;
    try {
      const notes = await ensureSelfNotesConversation(profile);
      if (notes?.id) openConversation(notes.id);
    } catch (err) {
      showToast(`${t("errorGeneric")} (${err?.code || "notes"})`, 4000);
    }
  });
  onEl("empty-ai-btn", "click", () => openNovaAiModal(getModalCtx()));
  onEl("empty-new-chat-btn", "click", () => openNewChatModal(getModalCtx()));
  onEl("empty-communities-btn", "click", () => openCommunitiesModal(getModalCtx()));
  onEl("open-smart-search-btn", "click", () => openSmartSearchModal(getModalCtx()));

  onEl("toggle-search-btn", "click", () => {
    state.searchOpen = !state.searchOpen;
    const drawer = $("sidebar-search-drawer");
    drawer?.classList.toggle("hidden", !state.searchOpen);
    if (state.searchOpen) {
      $("sidebar-search-input")?.focus();
    } else {
      state.searchQuery = "";
      const inp = $("sidebar-search-input");
      if (inp) inp.value = "";
      renderTabsAndFolders();
      renderSidebarList();
    }
  });

  onEl("sidebar-fab-btn", "click", () => {
    if (state.activeTab === "groups") openNewGroupModal(getModalCtx());
    else if (state.activeTab === "channels") openNewChannelModal(getModalCtx());
    else openNewChatModal(getModalCtx());
  });

  onEl("sidebar-search-input", "input", (e) => {
    state.searchQuery = e.target.value;
    renderTabsAndFolders();
    renderSidebarList();
  });

  onEl("tab-chats", "click", () => {
    state.activeTab = "chats";
    renderTabsAndFolders();
    renderSidebarList();
  });
  onEl("tab-groups", "click", () => {
    state.activeTab = "groups";
    renderTabsAndFolders();
    renderSidebarList();
  });
  onEl("tab-calls", "click", () => {
    state.activeTab = "calls";
    renderTabsAndFolders();
    renderSidebarList();
  });
  onEl("tab-channels", "click", () => {
    state.activeTab = "channels";
    renderTabsAndFolders();
    renderSidebarList();
  });

  onEl("chat-back-btn", "click", closeActivePane);
  onEl("channel-back-btn", "click", closeActivePane);

  onEl("chat-video-call-btn", "click", () => showToast(t("callsHonestNotice"), 4200));
  onEl("chat-voice-call-btn", "click", () => showToast(t("callsHonestNotice"), 4200));
  onEl("chat-ai-btn", "click", () => openNovaAiModal(getModalCtx()));
  onEl("chat-more-menu-btn", "click", (e) => {
    e.stopPropagation();
    toggleMoreMenu();
  });

  const openActiveChatInfo = () => {
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    if (!conv) return;
    openChatInfoAndGalleryModal(getModalCtx(), conv);
  };
  onEl("chat-header-info", "click", openActiveChatInfo);

  $("context-bar-close").addEventListener("click", () => {
    state.replyTo = null;
    state.editingMsg = null;
    updateContextBar();
  });

  onEl("message-input", "input", syncComposerActionButtons);

  $("composer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    const input = $("message-input");
    const text = input.value.trim();
    if (!conv || !text) return;
    input.value = "";
    closeChatPopovers();
    syncComposerActionButtons();
    try {
      if (state.editingMsg) {
        const msgId = state.editingMsg.id;
        state.editingMsg = null;
        updateContextBar();
        await editEncryptedMessage(conv.id, msgId, text);
      } else {
        const reply = state.replyTo;
        state.replyTo = null;
        updateContextBar();
        await sendEncryptedMessage({
          conversation: conv,
          myProfile: state.myProfile,
          plainContent: text,
          messageType: "text",
          replyTo: reply,
          topicId: state.activeTopicId || ""
        });
      }
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  onEl("emoji-btn", "click", (e) => {
    e.stopPropagation();
    const slot = $("emoji-popover-slot");
    if (!slot) return;
    if (state.emojiOpen) {
      closeChatPopovers();
      return;
    }
    closeChatPopovers();
    state.emojiOpen = true;
    clear(slot);
    slot.appendChild(buildEmojiPickerPopover({
      isEn: state.lang === "en",
      onSelect: (emoji) => insertEmojiAtCursor(emoji),
      onClose: closeChatPopovers
    }));
    slot.classList.remove("hidden");
  });

  onEl("attach-btn", "click", (e) => {
    e.stopPropagation();
    const slot = $("attach-sheet-slot");
    if (!slot) return;
    if (state.attachOpen) {
      closeChatPopovers();
      return;
    }
    closeChatPopovers();
    state.attachOpen = true;
    const activeConv = state.conversations.find((c) => c.id === state.activeConvId);
    const isGrp = Boolean(activeConv && (activeConv.isGroup || activeConv.id.startsWith("group_")));
    const isEn = state.lang === "en";
    clear(slot);
    slot.appendChild(buildAttachmentSheet({
      isEn,
      isGroup: isGrp,
      onPickDocument: () => $("file-input")?.click(),
      onOpenCamera: () => openRealCameraModal({
        isEn,
        onCaptureBlob: (blob) => handleFileSelected(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }))
      }),
      onPickGallery: () => $("gallery-input")?.click(),
      onPickVideo: () => $("video-input")?.click(),
      onPickAudio: () => $("audio-input")?.click(),
      onSendLocation: sendLiveLocation,
      onOpenSchedule: () => activeConv && openScheduledMessagesModal({ isEn, conv: activeConv, myProfile: state.myProfile, lang: state.lang }),
      onOpenPoll: () => activeConv && openGroupPollsModal({ isEn, conv: activeConv, myProfile: state.myProfile }),
      onOpenEvent: () => activeConv && openGroupEventsModal({ isEn, conv: activeConv, myProfile: state.myProfile, lang: state.lang }),
      onOpenPhotoStudio: () => openPhotoStudioModal({ isEn, onSendFile: handleFileSelected }),
      onOpenAudioStudio: () => openAudioStudioModal({ isEn, onSendFile: handleFileSelected }),
      onOpenStickerMaker: () => openStickerMakerModal({ isEn, myProfile: state.myProfile, onSendSticker: sendStickerToActiveChat }),
      onOpenAnnotator: () => openImageAnnotatorModal({ isEn, onSendFile: handleFileSelected }),
      onOpenVideoNote: () => openVideoNoteRecorderModal({ isEn, onSendVideoNote: sendVideoNoteToActiveChat }),
      onClose: closeChatPopovers
    }));
    slot.classList.remove("hidden");
  });

  onEl("camera-btn", "click", () => {
    closeChatPopovers();
    openRealCameraModal({
      isEn: state.lang === "en",
      onCaptureBlob: (blob) => handleFileSelected(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }))
    });
  });

  const handleMultiFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    for (const file of files.slice(0, 20)) {
      await handleFileSelected(file);
    }
  };
  onEl("file-input", "change", handleMultiFileChange);
  onEl("gallery-input", "change", handleMultiFileChange);
  onEl("video-input", "change", handleMultiFileChange);
  onEl("audio-input", "change", handleMultiFileChange);

  $("voice-btn").addEventListener("click", toggleVoiceRecording);
  $("cancel-record-btn").addEventListener("click", () => {
    state.recordCancelled = true;
    state.mediaRecorder?.stop();
  });

  $("channel-sub-btn").addEventListener("click", async () => {
    const ch = getActiveChannel();
    if (!ch) return;
    const isSub = (ch.subscriberIds || []).includes(state.myProfile.userId);
    try {
      await toggleChannelSubscription(ch, state.myProfile, !isSub);
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  $("channel-mute-btn")?.addEventListener("click", async () => {
    const ch = getActiveChannel();
    if (!ch) return;
    const isMuted = (ch.mutedByIds || []).includes(state.myProfile.userId);
    try {
      await toggleChannelMute(ch, state.myProfile.userId, !isMuted);
      showToast(!isMuted ? (state.lang === "en" ? "Channel muted." : "تم كتم القناة.") : (state.lang === "en" ? "Channel unmuted." : "تم إلغاء كتم القناة."));
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  $("channel-poll-btn")?.addEventListener("click", () => {
    const ch = getActiveChannel();
    if (!ch) return;
    openChannelPollModal({ isEn: state.lang === "en", channel: ch, myProfile: state.myProfile });
  });

  $("channel-composer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ch = getActiveChannel();
    const text = $("channel-post-input").value.trim();
    if (!ch || !text) return;
    $("channel-post-input").value = "";
    try {
      await publishChannelPost(ch, state.myProfile, text);
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  $("modal-close-btn").addEventListener("click", closeModal);
  $("modal-overlay").addEventListener("click", (e) => {
    if (e.target.id === "modal-overlay") closeModal();
  });
  document.addEventListener("click", () => {
    document.querySelectorAll(".msg-bubble.is-selected").forEach((n) => n.classList.remove("is-selected"));
    closeChatPopovers();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.selectedMsgIds.size > 0) {
        clearMessageSelection();
        return;
      }
      closeModal();
      closeChatPopovers();
      document.getElementById("novachat-lightbox")?.remove();
      document.querySelectorAll(".msg-bubble.is-selected").forEach((n) => n.classList.remove("is-selected"));
    }
  });

  const updateOnline = () => $("offline-banner").classList.toggle("hidden", navigator.onLine);
  window.addEventListener("online", updateOnline);
  window.addEventListener("offline", updateOnline);
  updateOnline();

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && loadComfortPrefs().autoLockVault) {
      lockVaultAndHideActive();
    } else if (!document.hidden && state.myProfile) {
      runScheduledAutoSender();
    }
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }
}

setLanguage(state.lang);
setTheme(state.theme);
bindEvents();
registerServiceWorker();
checkGoogleRedirectResult().catch((err) => showAuthError(mapAuthError(err)));

subscribeAuth(async (user) => {
  state.user = user;
  if (!user) {
    clearSubscriptions();
    state.myProfile = null;
    state.activeConvId = null;
    state.activeChannelId = null;
    state.conversations = [];
    state.myCommunities = [];
    state.publicCommunities = [];
    state.messages = [];
    state.channelPosts = [];
    state.vaultUnlocked = false;
    state.savedFilter = "all";
    state.aiQuota = null;
    state.aiBalanceExpanded = false;
    state.chatAiBalanceExpanded = false;
    closeChatPopovers();
    renderLiveAiBalanceBars();
    applyActiveChatTheme(null);
    $("app-shell")?.classList.add("hidden");
    $("auth-screen")?.classList.remove("hidden");
    if (state.authMode === "qr") startQrPairing();
    return;
  }

  stopQrPairing();
  if (state.qrApproved?.sessionToken) {
    consumePairingSession(state.qrApproved.sessionToken);
    state.qrApproved = null;
  }

  // Instant optimistic profile so UI & chats render immediately (never blank while Firestore responds)
  state.myProfile = {
    userId: user.uid,
    displayName: user.displayName || (user.email ? user.email.split("@")[0] : "NovaChat User"),
    email: user.email || "",
    status: "Hey there! I am using NovaChat.",
    avatarColor: pickAvatarColor(user.uid),
    profilePhotoBase64: "",
    phoneNumber: "",
    privacySettings: {}
  };
  state.myInviteCode = "";
  $("auth-screen").classList.add("hidden");
  $("app-shell").classList.remove("hidden");

  renderAll();
  bindUserStreams(user.uid);

  computeInviteCode(user.uid)
    .then((code) => {
      state.myInviteCode = code;
      renderProfileHeader();
      if (!state.conversations.length) renderSidebarList();
    })
    .catch(() => {});

  ensureUserProfile(user)
    .then((fresh) => {
      if (!state.user || state.user.uid !== user.uid) return;
      state.myProfile = fresh;
      renderProfileHeader();
      return ensureSelfNotesConversation(fresh).catch((err) => {
        console.warn("ensureSelfNotesConversation failed:", err);
      });
    })
    .catch((err) => {
      console.warn("ensureUserProfile failed:", err);
      if (err?.code) showToast(`${t("errorGeneric")} (${err.code})`, 4000);
    });
});
