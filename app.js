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
  deleteMessageForMe,
  deleteMessageForEveryone,
  uploadEncryptedMediaBlob,
  resolveStorageMediaUrl,
  subscribeIncomingRequests,
  subscribeMoments,
  subscribePublicChannels,
  subscribeMyChannels,
  toggleChannelSubscription,
  subscribeChannelPosts,
  publishChannelPost,
  reactToChannelPost,
  subscribeCallHistory,
  tsMillis,
  fileToBytes,
  blobToBase64NoPrefix,
  compressImageToBase64
} from "./firebase-service.js";
import {
  el,
  clear,
  renderAvatar,
  makeAvatarEl,
  safeImageSrc,
  safeAudioSrc,
  safeFileDataUrl,
  parseStoragePointer,
  formatTime,
  formatDateDivider,
  formatDuration,
  formatBytes,
  showToast,
  closeModal
} from "./ui-helpers.js";
import {
  openNewChatModal,
  openRequestsModal,
  openNewGroupModal,
  openNewChannelModal,
  openCreateMomentModal,
  openMomentViewerModal,
  openSafetyNumberModal,
  openGroupInfoModal,
  openPostCommentsModal,
  openSettingsModal,
  openNovaAiModal
} from "./modals.js";

const state = {
  lang: localStorage.getItem("novachat_lang") || "ar",
  theme: localStorage.getItem("novachat_theme") || "dark",
  authMode: "login",
  user: null,
  myProfile: null,
  myInviteCode: "",
  activeTab: "chats",
  activeFolder: "all",
  searchQuery: "",
  conversations: [],
  moments: [],
  requests: [],
  publicChannels: [],
  myChannels: [],
  calls: [],
  activeConvId: null,
  activeChannelId: null,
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
  qrApproved: null
};

let t = createTranslator(state.lang);
let unsubs = [];
let msgUnsub = null;
let channelPostsUnsub = null;
let qrUnsub = null;
let qrPollTimer = null;
const mediaBlobCache = new Map();

const $ = (id) => document.getElementById(id);

function getModalCtx() {
  return {
    t,
    lang: state.lang,
    theme: state.theme,
    myProfile: state.myProfile,
    myInviteCode: state.myInviteCode,
    conversations: state.conversations,
    requests: state.requests,
    deferredInstallPrompt: state.deferredInstallPrompt,
    onSetLang: setLanguage,
    onSetTheme: setTheme,
    onProfileUpdated: (fresh) => {
      if (fresh) {
        state.myProfile = fresh;
        renderProfileHeader();
      }
    },
    onOpenConversation: (conv) => {
      if (conv) openConversation(conv.id);
    },
    onOpenChannel: (ch) => {
      state.activeTab = "channels";
      renderTabsAndFolders();
      openChannel(ch.id);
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
  if (btn) btn.textContent = state.theme === "dark" ? "☀️" : "🌙";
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

  setPlaceholder("sidebar-search-input", t("searchPlaceholder"));
  setText("tab-chats", t("tabChats"));
  setText("tab-channels", t("tabChannels"));
  setText("tab-calls", t("tabCalls"));
  setText("sidebar-new-group-btn", `👥 ${t("newGroup")}`);
  setText("sidebar-new-channel-btn", `📢 ${t("newChannel")}`);

  setText("empty-title", t("emptyStateTitle"));
  setText("empty-subtitle", t("emptyStateSubtitle"));
  setText("empty-e2ee", `🔒 ${t("encryptedFooter")}`);
  setPlaceholder("message-input", t("typeMessage"));
  setPlaceholder("channel-post-input", t("channelPostPlaceholder"));
  setText("channel-post-send", t("publishPost"));
  setText("cancel-record-btn", t("cancel"));
  setText("offline-banner", t("offlineNotice"));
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
  channelPostsUnsub?.();
  channelPostsUnsub = null;
}

function bindUserStreams(uid) {
  clearSubscriptions();

  unsubs.push(
    subscribeConversations(
      uid,
      (list) => {
        state.conversations = list;
        if (state.activeTab === "chats") renderSidebarList();
        if (state.activeConvId) updateChatHeader();
      },
      () => showToast(t("errorGeneric"))
    )
  );

  unsubs.push(
    subscribeIncomingRequests(uid, (reqs) => {
      state.requests = reqs;
      const badge = $("requests-badge");
      if (reqs.length > 0) {
        badge.textContent = String(reqs.length);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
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
      if (state.activeTab === "channels") renderSidebarList();
    })
  );

  unsubs.push(
    subscribeMyChannels(uid, (list) => {
      state.myChannels = list;
      if (state.activeTab === "channels") renderSidebarList();
      if (state.activeChannelId) updateChannelHeader();
    })
  );

  unsubs.push(
    subscribeCallHistory(uid, (list) => {
      state.calls = list;
      if (state.activeTab === "calls") renderSidebarList();
    })
  );
}

function renderProfileHeader() {
  if (!state.myProfile) return;
  renderAvatar($("me-avatar"), {
    name: state.myProfile.displayName,
    color: state.myProfile.avatarColor,
    photoBase64: state.myProfile.profilePhotoBase64,
    sizeClass: "sm"
  });
  $("me-name").textContent = state.myProfile.displayName || "NovaChat";
  $("me-code").textContent = state.myInviteCode;
}

function renderTabsAndFolders() {
  $("tab-chats").classList.toggle("active", state.activeTab === "chats");
  $("tab-channels").classList.toggle("active", state.activeTab === "channels");
  $("tab-calls").classList.toggle("active", state.activeTab === "calls");
  $("moments-strip").classList.toggle("hidden", state.activeTab !== "chats");
  $("folder-chips").classList.toggle("hidden", state.activeTab !== "chats");

  const chipsEl = $("folder-chips");
  clear(chipsEl);
  const folders = [
    ["all", t("folderAll")],
    ["unread", t("folderUnread")],
    ["groups", t("folderGroups")],
    ["archived", t("folderArchived")]
  ];
  for (const [id, label] of folders) {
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
}

function renderMomentsStrip() {
  const strip = $("moments-strip");
  clear(strip);

  // Add my moment button
  const addRing = el(
    "div",
    { class: "moment-ring add" },
    makeAvatarEl({
      name: "+",
      color: "transparent",
      sizeClass: "sm"
    })
  );
  addRing.firstChild.style.color = "var(--accent)";
  addRing.firstChild.style.fontSize = "22px";
  strip.appendChild(
    el("button", {
      class: "moment-bubble",
      type: "button",
      onclick: () => openCreateMomentModal(getModalCtx())
    }, addRing, el("span", { class: "moment-label", text: t("newMoment") }))
  );

  for (const m of state.moments) {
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

  if (state.activeTab === "chats") {
    let items = state.conversations.filter((c) => {
      const archived = (c.archivedByIds || []).includes(uid);
      if (state.activeFolder === "archived") return archived;
      if (archived) return false;
      if (state.activeFolder === "groups") return c.isGroup || c.id.startsWith("group_");
      if (state.activeFolder === "unread") return ((c.unreadCount || {})[uid] || 0) > 0;
      return true;
    });

    if (q) {
      items = items.filter((c) => {
        const { title } = getConversationDisplay(c);
        return title.toLowerCase().includes(q) || String(c.lastMessageText || "").toLowerCase().includes(q);
      });
    }

    if (!items.length) {
      listEl.appendChild(
        el("div", { class: "sidebar-empty" },
          el("div", { style: { fontWeight: "700", marginBottom: "6px" }, text: t("noChatsYet") }),
          el("div", { text: t("noChatsHint") })
        )
      );
      return;
    }

    for (const conv of items) {
      const disp = getConversationDisplay(conv);
      const unread = (conv.unreadCount || {})[uid] || 0;
      const pinned = (conv.pinnedByIds || []).includes(uid);
      const preview = conv.lastMessageText || (disp.isSelf ? t("myNotesSubtitle") : "");
      listEl.appendChild(
        el("button", {
          class: `list-item${state.activeConvId === conv.id ? " active" : ""}`,
          type: "button",
          onclick: () => openConversation(conv.id)
        },
        makeAvatarEl({ name: disp.isSelf ? "★" : disp.title, color: disp.color, sizeClass: "md" }),
        el("div", { class: "list-item-body" },
          el("div", { class: "list-item-top" },
            el("span", { class: "list-item-title", text: `${pinned ? "📌 " : ""}${disp.title}` }),
            el("span", { class: "list-item-time", text: formatTime(tsMillis(conv.lastMessageTimestamp || conv.updatedAt), state.lang) })
          ),
          el("div", { class: "list-item-bottom" },
            el("span", { class: "list-item-preview", text: preview }),
            unread > 0 ? el("span", { class: "unread-badge", text: String(unread) }) : null
          )
        ))
      );
    }
    return;
  }

  if (state.activeTab === "channels") {
    let items = getMergedChannels();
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
            el("span", { class: "list-item-title", text: `${ch.title || "Channel"}${ch.isVerified ? " ✓" : ""}` }),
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

  // Calls tab
  listEl.appendChild(
    el("div", { class: "info-box", style: { margin: "12px" }, text: t("callsHonestNotice") })
  );
  if (!state.calls.length) {
    listEl.appendChild(el("div", { class: "sidebar-empty", text: t("noCallsYet") }));
    return;
  }
  for (const call of state.calls) {
    const outgoing = call.callerId === uid;
    const label = outgoing ? t("outgoingCall") : t("incomingCall");
    const icon = call.callType === "video" ? "📹" : "📞";
    listEl.appendChild(
      el("div", { class: "list-item", style: { cursor: "default" } },
        makeAvatarEl({ name: icon, color: "#027eb5", sizeClass: "md" }),
        el("div", { class: "list-item-body" },
          el("div", { class: "list-item-top" },
            el("span", { class: "list-item-title", text: `${label} • ${call.status || ""}` }),
            el("span", { class: "list-item-time", text: formatTime(call.createdAtMillis || tsMillis(call.createdAt), state.lang) })
          ),
          el("div", { class: "list-item-preview", text: call.callerName || call.receiverName || "" })
        ))
    );
  }
}

function updateChatHeader() {
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  if (!conv) return;
  const uid = state.myProfile?.userId || "";
  const disp = getConversationDisplay(conv);
  renderAvatar($("chat-avatar"), {
    name: disp.isSelf ? "★" : disp.title,
    color: disp.color,
    sizeClass: "sm"
  });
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

  const pinned = (conv.pinnedByIds || []).includes(uid);
  const archived = (conv.archivedByIds || []).includes(uid);
  $("chat-pin-btn").textContent = pinned ? "📍" : "📌";
  $("chat-pin-btn").title = pinned ? t("unpin") : t("pin");
  $("chat-archive-btn").title = archived ? t("unarchive") : t("archive");
}

function openConversation(convId) {
  state.activeConvId = convId;
  state.activeChannelId = null;
  state.replyTo = null;
  state.editingMsg = null;
  updateContextBar();

  $("empty-state").classList.add("hidden");
  $("channel-view").classList.add("hidden");
  $("chat-view").classList.remove("hidden");
  $("app-shell").classList.add("showing-chat");

  updateChatHeader();
  renderSidebarList();
  markConversationRead(convId, state.myProfile.userId);

  msgUnsub?.();
  clear($("messages-container"));
  msgUnsub = subscribeMessages(
    convId,
    (items) => {
      state.messages = items;
      renderMessages();
      markConversationRead(convId, state.myProfile.userId);
    },
    () => showToast(t("errorGeneric"))
  );
}

function closeActivePane() {
  state.activeConvId = null;
  state.activeChannelId = null;
  msgUnsub?.();
  msgUnsub = null;
  channelPostsUnsub?.();
  channelPostsUnsub = null;
  $("chat-view").classList.add("hidden");
  $("channel-view").classList.add("hidden");
  $("empty-state").classList.remove("hidden");
  $("app-shell").classList.remove("showing-chat");
  renderSidebarList();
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
          placeholder.appendChild(el("img", { class: "msg-media-img", src: blobUrl, alt: msg.caption || t("photoMessage"), onclick: () => window.open(blobUrl, "_blank", "noopener,noreferrer") }));
        } else if (type === "audio" || type === "voice") {
          placeholder.appendChild(el("audio", { class: "msg-audio", controls: true, src: blobUrl }));
        } else {
          placeholder.appendChild(el("a", { class: "msg-file-link", href: blobUrl, download: msg.fileName || "file", text: `📄 ${msg.fileName || t("openFile")}` }));
        }
      } catch {
        placeholder.textContent = `📎 ${msg.fileName || t("fileMessage")}`;
      }
    })();
    return placeholder;
  }

  if (type === "image") {
    const src = safeImageSrc(raw);
    return src ? el("img", { class: "msg-media-img", src, alt: msg.caption || t("photoMessage"), onclick: () => window.open(src, "_blank", "noopener,noreferrer") }) : el("div", { text: `🖼️ ${t("photoMessage")}` });
  }
  if (type === "audio" || type === "voice") {
    const src = safeAudioSrc(raw);
    return src ? el("audio", { class: "msg-audio", controls: true, src }) : el("div", { text: `🎤 ${t("voiceMessage")}` });
  }
  if (type === "file") {
    const href = safeFileDataUrl(raw, msg.fileName);
    const label = `📄 ${msg.fileName || t("fileMessage")}${msg.fileSize ? ` (${msg.fileSize})` : ""}`;
    return href ? el("a", { class: "msg-file-link", href, download: msg.fileName || "file", text: label }) : el("div", { text: label });
  }
  if (type === "video") {
    return el("div", { class: "msg-text", text: `🎬 ${msg.caption || t("videoMessage")}` });
  }
  return null;
}

function renderMessages() {
  const container = $("messages-container");
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 140;
  clear(container);

  container.appendChild(el("div", { class: "e2ee-banner", text: `🔒 ${t("e2eeBanner")}` }));

  const uid = state.myProfile?.userId || "";
  const conv = state.conversations.find((c) => c.id === state.activeConvId);
  const isGroup = conv && (conv.isGroup || conv.id.startsWith("group_"));
  let lastDateKey = "";

  for (const msg of state.messages) {
    if ((msg.deletedByIds || []).includes(uid)) continue;
    const ms = tsMillis(msg.createdAt) || Date.now();
    const d = new Date(ms);
    const dateKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (dateKey !== lastDateKey) {
      lastDateKey = dateKey;
      container.appendChild(el("div", { class: "date-divider", text: formatDateDivider(ms, t, state.lang) }));
    }

    const isOut = msg.senderId === uid;
    const isDeleted = msg.isDeletedForEveryone || msg.messageType === "deleted";
    const bubble = el("div", { class: `msg-bubble${isDeleted ? " deleted" : ""}` });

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
      bubble.appendChild(el("div", { class: "msg-text", text: `🚫 ${t("deletedMessage")}` }));
    } else if (msg.isViewOnce) {
      bubble.appendChild(el("div", { class: "msg-text", text: `👁️ ${t("viewOnceMessage")}` }));
    } else if ((msg.messageType || "text") === "text") {
      bubble.appendChild(el("div", { class: "msg-text", text: msg.plainText || "" }));
    } else {
      resolveMediaElement(msg, state.activeConvId).then((node) => {
        if (!node) return;
        const metaNode = bubble.querySelector(".msg-meta");
        if (metaNode) bubble.insertBefore(node, metaNode);
        else bubble.appendChild(node);
      });
      if (msg.caption) {
        bubble.appendChild(el("div", { class: "msg-text", text: msg.caption }));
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
            onclick: () => toggleMessageReaction(state.activeConvId, msg, uid, emoji)
          })
        );
      }
      bubble.appendChild(reactRow);
    }

    // Meta line
    const meta = el("div", { class: "msg-meta" },
      msg.isPinned ? el("span", { text: "📌" }) : null,
      msg.isStarred ? el("span", { text: "⭐" }) : null,
      msg.isEdited && !isDeleted ? el("span", { text: t("edited") }) : null,
      el("span", { text: formatTime(ms, state.lang) }),
      isOut ? el("span", { text: msg.status === "read" ? "✓✓" : "✓" }) : null
    );
    bubble.appendChild(meta);

    // Quick actions
    if (!isDeleted) {
      const canDeleteAll = isOut && Date.now() - ms <= APP_CONFIG.deleteForEveryoneWindowMs;
      const actions = el("div", { class: "msg-quick-actions" },
        el("button", { class: "mini-action", type: "button", text: "❤️", onclick: () => toggleMessageReaction(state.activeConvId, msg, uid, "❤️") }),
        el("button", { class: "mini-action", type: "button", text: "👍", onclick: () => toggleMessageReaction(state.activeConvId, msg, uid, "👍") }),
        el("button", {
          class: "mini-action",
          type: "button",
          text: t("reply"),
          onclick: () => {
            state.editingMsg = null;
            state.replyTo = {
              id: msg.id,
              senderName: msg.senderName || "User",
              preview: (msg.plainText || msg.caption || msg.messageType || "").slice(0, 100)
            };
            updateContextBar();
          }
        }),
        (msg.messageType || "text") === "text" && isOut
          ? el("button", {
              class: "mini-action",
              type: "button",
              text: t("edit"),
              onclick: () => {
                state.replyTo = null;
                state.editingMsg = msg;
                updateContextBar();
              }
            })
          : null,
        el("button", {
          class: "mini-action",
          type: "button",
          text: msg.isStarred ? "★" : "☆",
          title: msg.isStarred ? t("unstar") : t("star"),
          onclick: () => toggleMessageStar(state.activeConvId, msg.id, !msg.isStarred)
        }),
        conv
          ? el("button", {
              class: "mini-action",
              type: "button",
              text: "📌",
              title: msg.isPinned ? t("unpin") : t("pin"),
              onclick: () => toggleMessagePin(conv, msg.id, !msg.isPinned)
            })
          : null,
        el("button", {
          class: "mini-action",
          type: "button",
          text: "🗑",
          title: t("deleteForMe"),
          onclick: () => deleteMessageForMe(state.activeConvId, msg.id, uid)
        }),
        canDeleteAll
          ? el("button", {
              class: "mini-action",
              type: "button",
              style: { color: "#ff8a80" },
              text: t("deleteForEveryone"),
              onclick: () => deleteMessageForEveryone(state.activeConvId, msg.id)
            })
          : null
      );
      bubble.appendChild(actions);
    }

    container.appendChild(el("div", { class: `msg-row ${isOut ? "out" : "in"}` }, bubble));
  }

  if (nearBottom || container.scrollTop === 0) {
    container.scrollTop = container.scrollHeight;
  }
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
  $("channel-composer").classList.toggle("hidden", !isAdmin);
  $("channel-sub-btn").classList.toggle("hidden", ch.ownerId === uid);
  $("channel-sub-btn").textContent = isSub ? t("subscribed") : t("subscribe");
  $("channel-sub-btn").className = `btn ${isSub ? "btn-secondary" : "btn-primary"}`;
}

function openChannel(channelId) {
  state.activeChannelId = channelId;
  state.activeConvId = null;
  msgUnsub?.();
  msgUnsub = null;

  $("empty-state").classList.add("hidden");
  $("chat-view").classList.add("hidden");
  $("channel-view").classList.remove("hidden");
  $("app-shell").classList.add("showing-chat");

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

  for (const post of state.channelPosts) {
    const card = el("div", { class: "channel-post-card" },
      el("div", { class: "channel-post-header" },
        el("span", { text: post.showAuthorSignature !== false ? (post.authorName || ch.title) : ch.title }),
        el("span", { text: formatTime(post.createdAtMillis, state.lang) })
      )
    );
    const imgSrc = safeImageSrc(post.imageBase64);
    if (imgSrc) card.appendChild(el("img", { class: "msg-media-img", src: imgSrc, alt: ch.title }));
    if (post.text) card.appendChild(el("div", { class: "channel-post-text", text: post.text }));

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
      $("voice-btn").textContent = "🎤";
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
    $("voice-btn").textContent = "⏹";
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
  renderTabsAndFolders();
  renderMomentsStrip();
  renderSidebarList();
  if (state.activeConvId) {
    updateChatHeader();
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

  $("open-settings-btn").addEventListener("click", () => openSettingsModal(getModalCtx()));
  $("open-requests-btn").addEventListener("click", () => openRequestsModal(getModalCtx()));
  $("open-ai-btn").addEventListener("click", () => openNovaAiModal(getModalCtx()));
  $("open-new-chat-btn").addEventListener("click", () => openNewChatModal(getModalCtx()));
  $("sidebar-new-group-btn").addEventListener("click", () => openNewGroupModal(getModalCtx()));
  $("sidebar-new-channel-btn").addEventListener("click", () => openNewChannelModal(getModalCtx()));

  $("sidebar-search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderSidebarList();
  });

  $("tab-chats").addEventListener("click", () => {
    state.activeTab = "chats";
    renderTabsAndFolders();
    renderSidebarList();
  });
  $("tab-channels").addEventListener("click", () => {
    state.activeTab = "channels";
    renderTabsAndFolders();
    renderSidebarList();
  });
  $("tab-calls").addEventListener("click", () => {
    state.activeTab = "calls";
    renderTabsAndFolders();
    renderSidebarList();
  });

  $("chat-back-btn").addEventListener("click", closeActivePane);
  $("channel-back-btn").addEventListener("click", closeActivePane);

  $("chat-safety-btn").addEventListener("click", () => {
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    if (!conv) return;
    openSafetyNumberModal(getModalCtx(), conv.id, getConversationDisplay(conv).title);
  });

  $("chat-header-info").addEventListener("click", () => {
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    if (!conv) return;
    if (conv.isGroup || conv.id.startsWith("group_")) {
      openGroupInfoModal(getModalCtx(), conv);
    } else {
      openSafetyNumberModal(getModalCtx(), conv.id, getConversationDisplay(conv).title);
    }
  });

  $("chat-pin-btn").addEventListener("click", () => {
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    if (!conv) return;
    const pinned = (conv.pinnedByIds || []).includes(state.myProfile.userId);
    toggleConversationFlag(conv.id, "pinnedByIds", state.myProfile.userId, !pinned);
  });

  $("chat-archive-btn").addEventListener("click", () => {
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    if (!conv) return;
    const archived = (conv.archivedByIds || []).includes(state.myProfile.userId);
    toggleConversationFlag(conv.id, "archivedByIds", state.myProfile.userId, !archived);
  });

  $("context-bar-close").addEventListener("click", () => {
    state.replyTo = null;
    state.editingMsg = null;
    updateContextBar();
  });

  $("composer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const conv = state.conversations.find((c) => c.id === state.activeConvId);
    const input = $("message-input");
    const text = input.value.trim();
    if (!conv || !text) return;
    input.value = "";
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
          replyTo: reply
        });
      }
    } catch {
      showToast(t("errorGeneric"));
    }
  });

  $("attach-btn").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleFileSelected(file);
  });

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
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  const updateOnline = () => $("offline-banner").classList.toggle("hidden", navigator.onLine);
  window.addEventListener("online", updateOnline);
  window.addEventListener("offline", updateOnline);
  updateOnline();

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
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
    $("app-shell").classList.add("hidden");
    $("auth-screen").classList.remove("hidden");
    if (state.authMode === "qr") startQrPairing();
    return;
  }

  stopQrPairing();
  if (state.qrApproved?.sessionToken) {
    consumePairingSession(state.qrApproved.sessionToken);
    state.qrApproved = null;
  }
  $("auth-screen").classList.add("hidden");
  $("app-shell").classList.remove("hidden");

  try {
    state.myProfile = await ensureUserProfile(user);
    state.myInviteCode = await computeInviteCode(user.uid);
    renderAll();
    ensureSelfNotesConversation(state.myProfile).catch(() => {});
    bindUserStreams(user.uid);
  } catch {
    showToast(t("errorGeneric"));
  }
});
