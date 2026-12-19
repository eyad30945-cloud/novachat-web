/**
 * NovaChat Web — Real Firebase v10 modular service layer.
 * Connects directly to the same Firebase project, named Firestore database,
 * Storage bucket, security rules, and AES-256-GCM encryption as NovaChat Android.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithCustomToken,
  getRedirectResult,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  increment,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getBytes
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

import { FIREBASE_CONFIG, FIRESTORE_DATABASE_ID, APP_CONFIG } from "./firebase-config.js";
import {
  encryptText,
  decryptText,
  encryptBytes,
  decryptBytes,
  bytesToBase64,
  getDirectConversationId,
  getSelfNotesConversationId,
  createGroupConversationId,
  createInviteCodeForGroup,
  createRandomId,
  computeInviteCode,
  inviteCodeLookupDocId,
  emailLookupDocId,
  normalizePhoneVariants,
  phoneLookupDocId
} from "./crypto.js";

const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);

let db;
try {
  db = initializeFirestore(
    app,
    { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) },
    FIRESTORE_DATABASE_ID
  );
} catch {
  db = initializeFirestore(app, {}, FIRESTORE_DATABASE_ID);
}
export { db };

const storage = getStorage(app);

const AVATAR_COLORS = [
  "#00A884", "#027EB5", "#6B4EFF", "#D93025",
  "#E37400", "#1E8E3E", "#C2185B", "#00897B"
];

export function pickAvatarColor(seed = "") {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function loginWithEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(displayName, email, password, phone = "") {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = displayName.trim() || email.split("@")[0];
  await updateProfile(cred.user, { displayName: cleanName });
  await ensureUserProfile(cred.user, { displayName: cleanName, phoneNumber: phone.trim() });
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal if rate-limited
  }
  return cred.user;
}

export async function loginWithGoogle(loginHint = "") {
  const provider = new GoogleAuthProvider();
  const params = { prompt: "select_account" };
  if (loginHint && String(loginHint).trim()) {
    params.login_hint = String(loginHint).trim();
  }
  provider.setCustomParameters(params);
  try {
    const cred = await signInWithPopup(auth, provider);
    await ensureUserProfile(cred.user);
    return cred.user;
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function loginWithCustomToken(customToken) {
  const cred = await signInWithCustomToken(auth, String(customToken || "").trim());
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function claimInstantPairingToken(sessionToken) {
  const base = (APP_CONFIG.aiProxyBaseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return null;
  const cleanToken = String(sessionToken || "").trim();
  if (!/^[0-9a-f]{32}$/.test(cleanToken)) return null;
  try {
    const res = await fetch(`${base}/v1/pairing/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionToken: cleanToken })
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.status === "approved" && data?.customToken) {
      return data;
    }
    return { status: data?.status || "pending" };
  } catch {
    return null;
  }
}

export async function checkInstantPairingConfig() {
  const base = (APP_CONFIG.aiProxyBaseUrl || "").trim().replace(/\/+$/, "");
  if (!base) return { enabled: false };
  try {
    const res = await fetch(`${base}/v1/pairing/config`, { cache: "no-store" });
    if (!res.ok) return { enabled: false };
    const data = await res.json();
    return { enabled: Boolean(data?.enabled), mode: data?.mode || "" };
  } catch {
    return { enabled: false };
  }
}

export async function checkGoogleRedirectResult() {
  try {
    const cred = await getRedirectResult(auth);
    if (cred?.user) {
      await ensureUserProfile(cred.user);
      return cred.user;
    }
  } catch (err) {
    throw err;
  }
  return null;
}

/**
 * Real-time listener on single-doc device_pairing_sessions/{token} matching CloudDevicePairingManager.kt.
 * Zero auth secrets are transmitted; real auth finishes via Google Sign-In or Email/Password.
 */
export function observePairingSession(sessionToken, onApproved, onError) {
  const cleanToken = String(sessionToken || "").trim();
  if (!/^[0-9a-f]{32}$/.test(cleanToken)) {
    onError?.("Invalid pairing token");
    return () => {};
  }
  let delivered = false;
  return onSnapshot(
    doc(db, "device_pairing_sessions", cleanToken),
    (snap) => {
      if (delivered || !snap.exists()) return;
      const data = snap.data();
      const expiresAt = Number(data.expiresAtMillis) || 0;
      if (data.status !== "approved" || expiresAt <= Date.now() - 60_000) return;
      if (!data.ownerUid) return;
      delivered = true;
      onApproved?.({
        ownerUid: String(data.ownerUid),
        ownerEmail: String(data.ownerEmail || ""),
        ownerDisplayName: String(data.ownerDisplayName || ""),
        primaryDeviceName: String(data.primaryDeviceName || "NovaChat Phone"),
        pairingCode: String(data.pairingCode || ""),
        sessionToken: cleanToken
      });
    },
    (err) => onError?.(err?.message || "Pairing listener error")
  );
}

export async function consumePairingSession(sessionToken) {
  const cleanToken = String(sessionToken || "").trim();
  if (!/^[0-9a-f]{32}$/.test(cleanToken)) return;
  await deleteDoc(doc(db, "device_pairing_sessions", cleanToken)).catch(() => {});
}

export async function requestPasswordReset(email) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutUser() {
  await signOut(auth);
}

export async function getUserProfile(uid) {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? { ...snap.data(), userId: uid } : null;
}

export async function ensureUserProfile(user, overrides = {}) {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  const inviteCode = await computeInviteCode(user.uid);
  const existing = snap.exists() ? snap.data() : null;

  const displayName =
    overrides.displayName ||
    existing?.displayName ||
    user.displayName ||
    (user.email ? user.email.split("@")[0] : "NovaChat User");

  const email = user.email || existing?.email || "";
  const phoneNumber =
    overrides.phoneNumber !== undefined
      ? overrides.phoneNumber
      : existing?.phoneNumber || "";
  const avatarColor = existing?.avatarColor || pickAvatarColor(user.uid);

  const profileData = {
    userId: user.uid,
    displayName,
    email,
    status: existing?.status || "Hey there! I am using NovaChat.",
    avatarColor,
    profilePhotoBase64: existing?.profilePhotoBase64 || "",
    phoneNumber,
    countryCode: existing?.countryCode || "",
    contactCode: inviteCode,
    contactIds: Array.isArray(existing?.contactIds) ? existing.contactIds : [],
    blockedUserIds: Array.isArray(existing?.blockedUserIds) ? existing.blockedUserIds : [],
    privacySettings: existing?.privacySettings || {
      lastSeen: "everyone",
      profilePhoto: "everyone",
      about: "everyone",
      readReceipts: true,
      groupAdd: "everyone",
      whoCanReachMe: "everyone",
      allowEmailPhoneDiscovery: true
    },
    updatedAt: serverTimestamp()
  };

  if (!existing) {
    profileData.createdAt = serverTimestamp();
    await setDoc(userRef, profileData);
  } else {
    await setDoc(userRef, profileData, { merge: true });
  }

  await syncContactLookups(user.uid, profileData).catch(() => {
    // Non-fatal if offline temporarily
  });
  return { ...profileData, inviteCode };
}

export async function saveUserProfileUpdates(uid, updates) {
  const userRef = doc(db, "users", uid);
  const payload = {
    userId: uid,
    displayName: updates.displayName.trim(),
    status: updates.status.trim(),
    phoneNumber: updates.phoneNumber.trim(),
    updatedAt: serverTimestamp()
  };
  await setDoc(userRef, payload, { merge: true });
  const fresh = await getUserProfile(uid);
  if (fresh) {
    await syncContactLookups(uid, fresh);
  }
  return fresh;
}

async function syncContactLookups(uid, profile) {
  const basePayload = {
    userId: uid,
    displayName: profile.displayName || "NovaChat User",
    avatarColor: profile.avatarColor || pickAvatarColor(uid),
    updatedAt: serverTimestamp()
  };

  const inviteCode = await computeInviteCode(uid);
  await setDoc(doc(db, "contact_lookups", inviteCodeLookupDocId(inviteCode)), basePayload);

  if (profile.email && profile.privacySettings?.allowEmailPhoneDiscovery !== false) {
    const emailDocId = await emailLookupDocId(profile.email);
    await setDoc(doc(db, "contact_lookups", emailDocId), basePayload);
  }

  if (profile.phoneNumber && profile.privacySettings?.allowEmailPhoneDiscovery !== false) {
    const variants = normalizePhoneVariants(profile.phoneNumber);
    for (const v of variants.slice(0, 6)) {
      const phoneId = await phoneLookupDocId(v);
      await setDoc(doc(db, "contact_lookups", phoneId), basePayload);
    }
  }
}

export async function lookupUserByQuery(rawQuery) {
  const q = String(rawQuery || "").trim();
  if (!q) return null;

  const tryDocId = async (id) => {
    const snap = await getDoc(doc(db, "contact_lookups", id));
    if (snap.exists()) return snap.data();
    return null;
  };

  if (/^(NC-)?[A-Fa-f0-9]{6}$/.test(q)) {
    const found = await tryDocId(inviteCodeLookupDocId(q));
    if (found) return found;
  }

  if (q.includes("@")) {
    const found = await tryDocId(await emailLookupDocId(q));
    if (found) return found;
  }

  const variants = normalizePhoneVariants(q);
  for (const v of variants) {
    const found = await tryDocId(await phoneLookupDocId(v));
    if (found) return found;
  }

  // Also fallback to invite code match in case uppercase hex
  if (/^NC-/i.test(q)) {
    const found = await tryDocId(inviteCodeLookupDocId(q));
    if (found) return found;
  }

  return null;
}

/* ==================== CONTACT REQUESTS ==================== */

export function subscribeIncomingRequests(uid, onData) {
  const q = query(
    collection(db, "contact_requests"),
    where("toUserId", "==", uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((r) => r.status === "pending");
      list.sort((a, b) => (tsMillis(b.createdAt) - tsMillis(a.createdAt)));
      onData(list);
    },
    () => onData([])
  );
}

export async function sendContactRequest(fromProfile, targetLookup) {
  const inviteCode = await computeInviteCode(fromProfile.userId);
  const reqId = `req_${fromProfile.userId}_${targetLookup.userId}`;
  await setDoc(doc(db, "contact_requests", reqId), {
    id: reqId,
    fromUserId: fromProfile.userId,
    fromUserName: fromProfile.displayName || "NovaChat User",
    fromUserPhotoBase64: fromProfile.profilePhotoBase64 || "",
    fromUserCode: inviteCode,
    toUserId: targetLookup.userId,
    toUserName: targetLookup.displayName || "NovaChat User",
    message: "",
    status: "pending",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function respondToContactRequest(request, myProfile, accept) {
  await updateDoc(doc(db, "contact_requests", request.id), {
    status: accept ? "accepted" : "declined",
    updatedAt: serverTimestamp()
  });
  if (accept) {
    await setDoc(
      doc(db, "users", myProfile.userId),
      { contactIds: arrayUnion(request.fromUserId), updatedAt: serverTimestamp() },
      { merge: true }
    );
    await ensureDirectConversation(myProfile, {
      userId: request.fromUserId,
      displayName: request.fromUserName || "NovaChat User"
    });
  }
}

/* ==================== CONVERSATIONS ==================== */

export function subscribeConversations(uid, onData, onError) {
  const q = query(
    collection(db, "conversations"),
    where("participantIds", "array-contains", uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => {
        const aPinned = (a.pinnedByIds || []).includes(uid) ? 1 : 0;
        const bPinned = (b.pinnedByIds || []).includes(uid) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return tsMillis(b.lastMessageTimestamp || b.updatedAt) -
               tsMillis(a.lastMessageTimestamp || a.updatedAt);
      });
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export async function ensureSelfNotesConversation(myProfile) {
  const convId = getSelfNotesConversationId(myProfile.userId);
  const convRef = doc(db, "conversations", convId);
  const snap = await getDoc(convRef);
  if (!snap.exists()) {
    const data = {
      id: convId,
      participantIds: [myProfile.userId],
      participantNames: { [myProfile.userId]: myProfile.displayName || "Me" },
      isGroup: false,
      isSelfChat: true,
      groupTitle: "",
      lastMessageText: "",
      lastMessageSenderId: "",
      unreadCount: { [myProfile.userId]: 0 },
      pinnedByIds: [myProfile.userId],
      mutedByIds: [],
      archivedByIds: [],
      pinnedMessageIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastMessageTimestamp: serverTimestamp()
    };
    await setDoc(convRef, data);
    return data;
  }
  return { id: convId, ...snap.data() };
}

export async function ensureDirectConversation(myProfile, otherUser) {
  const convId = getDirectConversationId(myProfile.userId, otherUser.userId);
  const convRef = doc(db, "conversations", convId);
  const snap = await getDoc(convRef);
  if (!snap.exists()) {
    const data = {
      id: convId,
      participantIds: [myProfile.userId, otherUser.userId].sort(),
      participantNames: {
        [myProfile.userId]: myProfile.displayName || "NovaChat User",
        [otherUser.userId]: otherUser.displayName || "NovaChat User"
      },
      isGroup: false,
      isSelfChat: false,
      lastMessageText: "",
      lastMessageSenderId: "",
      unreadCount: { [myProfile.userId]: 0, [otherUser.userId]: 0 },
      pinnedByIds: [],
      mutedByIds: [],
      archivedByIds: [],
      pinnedMessageIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastMessageTimestamp: serverTimestamp()
    };
    await setDoc(convRef, data);
    return data;
  }
  return { id: convId, ...snap.data() };
}

export async function createGroupConversation(myProfile, title, description, memberPairs) {
  const convId = createGroupConversationId();
  const inviteCode = createInviteCodeForGroup();
  const participantIds = [myProfile.userId];
  const participantNames = { [myProfile.userId]: myProfile.displayName || "NovaChat User" };
  const unreadCount = { [myProfile.userId]: 0 };

  for (const m of memberPairs) {
    if (!m.userId || m.userId === myProfile.userId || participantIds.includes(m.userId)) continue;
    participantIds.push(m.userId);
    participantNames[m.userId] = m.displayName || "Member";
    unreadCount[m.userId] = 0;
  }

  const data = {
    id: convId,
    participantIds,
    participantNames,
    isGroup: true,
    isSelfChat: false,
    groupTitle: title.trim(),
    groupDescription: description.trim(),
    groupPhotoUrl: "",
    adminIds: [myProfile.userId],
    createdBy: myProfile.userId,
    onlyAdminsCanSend: false,
    onlyAdminsCanEditInfo: true,
    onlyAdminsCanAddMembers: true,
    requireAdminApprovalToJoin: false,
    pendingJoinRequests: {},
    inviteLinkCode: inviteCode,
    isInviteLinkEnabled: true,
    disappearingDurationHours: 0,
    pinnedMessageIds: [],
    pinnedByIds: [],
    mutedByIds: [],
    archivedByIds: [],
    lastMessageText: title.trim(),
    lastMessageSenderId: myProfile.userId,
    unreadCount,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMessageTimestamp: serverTimestamp()
  };

  await setDoc(doc(db, "conversations", convId), data);

  await setDoc(doc(db, "group_invites", inviteCode), {
    code: inviteCode,
    conversationId: convId,
    groupTitle: title.trim(),
    groupDescription: description.trim(),
    groupPhotoUrl: "",
    memberCount: participantIds.length,
    requireAdminApprovalToJoin: false,
    isEnabled: true,
    createdBy: myProfile.userId,
    inviterName: myProfile.displayName || "NovaChat User",
    createdAtMillis: Date.now(),
    expiresAtMillis: 0
  }).catch(() => {});

  return data;
}

export async function joinGroupByInviteCode(myProfile, rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  const invSnap = await getDoc(doc(db, "group_invites", code));
  if (!invSnap.exists()) throw new Error("NOT_FOUND");
  const inv = invSnap.data();
  if (inv.isEnabled === false) throw new Error("DISABLED");
  if (inv.expiresAtMillis > 0 && Date.now() > inv.expiresAtMillis) throw new Error("EXPIRED");

  const convRef = doc(db, "conversations", inv.conversationId);
  const convSnap = await getDoc(convRef);
  if (!convSnap.exists()) throw new Error("NOT_FOUND");
  const conv = convSnap.data();
  if ((conv.participantIds || []).includes(myProfile.userId)) {
    return { id: convSnap.id, ...conv };
  }

  if (conv.requireAdminApprovalToJoin) {
    await updateDoc(convRef, {
      [`pendingJoinRequests.${myProfile.userId}`]: myProfile.displayName || "Member",
      updatedAt: serverTimestamp()
    });
    return { id: convSnap.id, ...conv, requestedApproval: true };
  }

  const nextIds = [...(conv.participantIds || []), myProfile.userId];
  const nextNames = {
    ...(conv.participantNames || {}),
    [myProfile.userId]: myProfile.displayName || "Member"
  };
  await updateDoc(convRef, {
    participantIds: nextIds,
    participantNames: nextNames,
    updatedAt: serverTimestamp()
  });
  return { id: convSnap.id, ...conv, participantIds: nextIds, participantNames: nextNames };
}

export async function toggleConversationFlag(convId, field, uid, enable) {
  await updateDoc(doc(db, "conversations", convId), {
    [field]: enable ? arrayUnion(uid) : arrayRemove(uid),
    updatedAt: serverTimestamp()
  });
}

export async function markConversationRead(convId, uid) {
  await updateDoc(doc(db, "conversations", convId), {
    [`unreadCount.${uid}`]: 0
  }).catch(() => {});
}

export async function leaveGroupConversation(conv, uid) {
  const nextParticipants = (conv.participantIds || []).filter((id) => id !== uid);
  const nextAdmins = (conv.adminIds || []).filter((id) => id !== uid);
  await updateDoc(doc(db, "conversations", conv.id), {
    participantIds: nextParticipants,
    adminIds: nextAdmins,
    updatedAt: serverTimestamp()
  });
}

/* ==================== MESSAGES (AES-256-GCM E2EE) ==================== */

export function subscribeMessages(convId, onData, onError) {
  const q = query(
    collection(db, "conversations", convId, "messages"),
    orderBy("createdAt", "asc"),
    limit(200)
  );
  return onSnapshot(
    q,
    async (snap) => {
      const items = await Promise.all(
        snap.docs.map(async (d) => {
          const raw = { id: d.id, ...d.data() };
          let plain = "";
          if (raw.isDeletedForEveryone || raw.messageType === "deleted") {
            plain = "";
          } else {
            plain = await decryptText(raw.encryptedContent, raw.iv, convId);
          }
          return { ...raw, plainText: plain };
        })
      );
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function resolveStorageMediaUrl(storagePath, fallbackIv, convId, mimeHint = "application/octet-stream") {
  const ref = storageRef(storage, storagePath);
  const buffer = await getBytes(ref);
  let bytes = new Uint8Array(buffer);
  if (fallbackIv && convId) {
    try {
      bytes = await decryptBytes(bytes, fallbackIv, convId);
    } catch {
      // File may have been uploaded raw; use original bytes
    }
  }
  const blob = new Blob([bytes], { type: mimeHint });
  return URL.createObjectURL(blob);
}

export async function sendEncryptedMessage({
  conversation,
  myProfile,
  plainContent,
  messageType = "text",
  mediaDuration = 0,
  fileName = null,
  fileSize = null,
  caption = null,
  replyTo = null
}) {
  const convId = conversation.id;
  const msgId = createRandomId("msg", 10);
  const encrypted = await encryptText(plainContent, convId);

  const msgDoc = {
    id: msgId,
    conversationId: convId,
    senderId: myProfile.userId,
    senderName: myProfile.displayName || "NovaChat User",
    encryptedContent: encrypted.encryptedContent,
    iv: encrypted.iv,
    encryptionAlgorithm: "AES-GCM-256",
    status: "sent",
    messageType,
    mediaDuration,
    fileName,
    fileSize,
    caption,
    replyToText: replyTo ? String(replyTo.preview || "").slice(0, 140) : null,
    replyToSender: replyTo ? String(replyTo.senderName || "") : null,
    replyToMessageId: replyTo ? replyTo.id : null,
    reactions: {},
    isStarred: false,
    isEdited: false,
    isPinned: false,
    isImportant: false,
    isDeletedForEveryone: false,
    deletedByIds: [],
    participantIds: conversation.participantIds || [myProfile.userId],
    createdAt: serverTimestamp()
  };

  if (conversation.disappearingDurationHours > 0) {
    msgDoc.expiresAt = Timestamp.fromMillis(
      Date.now() + conversation.disappearingDurationHours * 3600 * 1000
    );
  }

  await setDoc(doc(db, "conversations", convId, "messages", msgId), msgDoc);

  const previewMap = {
    text: plainContent,
    image: caption || "Photo",
    audio: "Voice note",
    voice: "Voice note",
    video: caption || "Video",
    file: fileName || "Attachment"
  };
  const preview = String(previewMap[messageType] || plainContent).slice(0, 140);

  const unreadUpdates = {};
  for (const pid of conversation.participantIds || []) {
    if (pid !== myProfile.userId) {
      unreadUpdates[`unreadCount.${pid}`] = increment(1);
    }
  }

  await updateDoc(doc(db, "conversations", convId), {
    lastMessageText: preview,
    lastMessageSenderId: myProfile.userId,
    lastMessageTimestamp: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...unreadUpdates
  }).catch(() => {});

  return msgDoc;
}

export async function uploadEncryptedMediaBlob(convId, fileBytes, ext = "bin") {
  const safeExt = String(ext || "bin").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "bin";
  const path = `chat_media/${convId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${safeExt}.enc`;
  const { cipherBytes, iv } = await encryptBytes(fileBytes, convId);
  await uploadBytes(storageRef(storage, path), cipherBytes, {
    contentType: "application/octet-stream",
    customMetadata: { iv }
  });
  return `STORAGE:${path}|IV:${iv}`;
}

export async function editEncryptedMessage(convId, msgId, newPlainText) {
  const encrypted = await encryptText(newPlainText, convId);
  await updateDoc(doc(db, "conversations", convId, "messages", msgId), {
    encryptedContent: encrypted.encryptedContent,
    iv: encrypted.iv,
    isEdited: true,
    editedAt: serverTimestamp()
  });
}

export async function toggleMessageReaction(convId, msg, uid, emoji) {
  const current = (msg.reactions || {})[uid] || "";
  const nextReactions = { ...(msg.reactions || {}) };
  if (current === emoji) {
    delete nextReactions[uid];
  } else {
    nextReactions[uid] = emoji;
  }
  await updateDoc(doc(db, "conversations", convId, "messages", msg.id), {
    reactions: nextReactions
  });
}

export async function toggleMessageStar(convId, msgId, nextStarred) {
  await updateDoc(doc(db, "conversations", convId, "messages", msgId), {
    isStarred: nextStarred
  });
}

export async function toggleMessagePin(conversation, msgId, nextPinned) {
  await updateDoc(doc(db, "conversations", conversation.id, "messages", msgId), {
    isPinned: nextPinned,
    pinnedAt: nextPinned ? serverTimestamp() : null
  });
  await updateDoc(doc(db, "conversations", conversation.id), {
    pinnedMessageIds: nextPinned ? arrayUnion(msgId) : arrayRemove(msgId),
    updatedAt: serverTimestamp()
  }).catch(() => {});
}

export async function deleteMessageForMe(convId, msgId, uid) {
  await updateDoc(doc(db, "conversations", convId, "messages", msgId), {
    deletedByIds: arrayUnion(uid)
  });
}

export async function deleteMessageForEveryone(convId, msgId) {
  const encrypted = await encryptText("", convId);
  await updateDoc(doc(db, "conversations", convId, "messages", msgId), {
    encryptedContent: encrypted.encryptedContent,
    iv: encrypted.iv,
    messageType: "deleted",
    isDeletedForEveryone: true,
    reactions: {},
    caption: null,
    fileName: null
  });
}

/* ==================== NOVA MOMENTS ==================== */

export function subscribeMoments(uid, onData) {
  const q = query(
    collection(db, "moments"),
    where("visibleToUserIds", "array-contains", uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((m) => (m.expiresAtMillis || 0) > now);
      list.sort((a, b) => (b.expiresAtMillis || 0) - (a.expiresAtMillis || 0));
      onData(list);
    },
    () => onData([])
  );
}

export async function publishMoment(myProfile, {
  text = "",
  imageBase64 = "",
  activityBadge = "",
  durationHours = 24,
  gradientIndex = 0,
  pollQuestion = "",
  pollOptions = [],
  audienceIds = []
}) {
  const momentId = createRandomId("mom", 10);
  const visible = Array.from(new Set([myProfile.userId, ...audienceIds])).slice(0, 200);
  const validDuration = [6, 12, 24, 48].includes(Number(durationHours)) ? Number(durationHours) : 24;
  const expiresAtMillis = Date.now() + validDuration * 3600 * 1000;

  await setDoc(doc(db, "moments", momentId), {
    authorId: myProfile.userId,
    authorName: String(myProfile.displayName || "NovaChat User").slice(0, 120),
    authorAvatarColor: String(myProfile.avatarColor || "#00A884").slice(0, 24),
    authorPhotoBase64: String(myProfile.profilePhotoBase64 || "").slice(0, 190000),
    text: String(text || "").slice(0, 700),
    imageBase64: String(imageBase64 || "").slice(0, 590000),
    mediaType: imageBase64 ? "image" : "none",
    activityBadge: String(activityBadge || "").slice(0, 60),
    gradientIndex: Math.max(0, Math.min(10, Number(gradientIndex) || 0)),
    audienceType: audienceIds.length > 0 ? "selected" : "all_contacts",
    audienceLabel: "Contacts",
    durationHours: validDuration,
    expiresAtMillis,
    pollQuestion: String(pollQuestion || "").slice(0, 160),
    pollOptions: pollOptions.slice(0, 4).map((s) => String(s).trim()).filter(Boolean),
    pollVotes: {},
    reactions: {},
    viewedByIds: [myProfile.userId],
    visibleToUserIds: visible,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

export async function markMomentViewed(moment, uid) {
  if ((moment.viewedByIds || []).includes(uid)) return;
  await updateDoc(doc(db, "moments", moment.id), {
    viewedByIds: arrayUnion(uid),
    updatedAt: serverTimestamp()
  }).catch(() => {});
}

export async function reactToMoment(moment, uid, emoji) {
  const next = { ...(moment.reactions || {}) };
  if (next[uid] === emoji) delete next[uid];
  else next[uid] = emoji;
  await updateDoc(doc(db, "moments", moment.id), {
    reactions: next,
    updatedAt: serverTimestamp()
  });
}

export async function voteMomentPoll(moment, uid, optionIndex) {
  await updateDoc(doc(db, "moments", moment.id), {
    [`pollVotes.${uid}`]: String(optionIndex),
    updatedAt: serverTimestamp()
  });
}

export async function deleteMoment(momentId) {
  await deleteDoc(doc(db, "moments", momentId));
}

/* ==================== BROADCAST CHANNELS ==================== */

export function subscribePublicChannels(onData) {
  const q = query(collection(db, "channels"), where("isPublic", "==", true));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([])
  );
}

export function subscribeMyChannels(uid, onData) {
  const q = query(collection(db, "channels"), where("subscriberIds", "array-contains", uid));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([])
  );
}

export async function createChannel(myProfile, { title, handle, description, isPublic }) {
  const channelId = createRandomId("ch", 10);
  const cleanHandle = String(handle || title)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32) || `ch_${Date.now().toString(36)}`;

  const docData = {
    id: channelId,
    title: String(title || "").trim().slice(0, 120),
    handle: cleanHandle.length >= 2 ? cleanHandle : `ch_${cleanHandle}`,
    description: String(description || "").trim().slice(0, 500),
    avatarColor: pickAvatarColor(channelId),
    photoBase64: "",
    ownerId: myProfile.userId,
    adminIds: [myProfile.userId],
    subscriberIds: [myProfile.userId],
    subscriberCount: 1,
    isPublic: Boolean(isPublic),
    lastPostText: "",
    lastPostTimestampMillis: Date.now(),
    createdAtMillis: Date.now(),
    category: "general",
    inviteCode: "",
    pinnedPostId: "",
    pinnedPostPreview: "",
    adminPermissions: {},
    subscriberNames: { [myProfile.userId]: myProfile.displayName || "Owner" },
    pendingJoinRequests: {},
    mutedByIds: [],
    bannedUserIds: [],
    allowedReactionEmojis: ["👍", "❤️", "🔥", "🎉", "👏"],
    isInviteLinkEnabled: true,
    isVerified: false,
    requireJoinApproval: false,
    signAdminPosts: true,
    allowReactions: true,
    allowComments: true,
    restrictForwarding: false
  };
  await setDoc(doc(db, "channels", channelId), docData);
  return docData;
}

export async function toggleChannelSubscription(channel, myProfile, subscribe) {
  const currentIds = Array.isArray(channel.subscriberIds) ? channel.subscriberIds : [];
  const nextIds = subscribe
    ? Array.from(new Set([...currentIds, myProfile.userId]))
    : currentIds.filter((id) => id !== myProfile.userId);
  const nextNames = { ...(channel.subscriberNames || {}) };
  if (subscribe) {
    nextNames[myProfile.userId] = myProfile.displayName || "Subscriber";
  } else {
    delete nextNames[myProfile.userId];
  }
  await updateDoc(doc(db, "channels", channel.id), {
    subscriberIds: nextIds,
    subscriberCount: Math.max(0, nextIds.length),
    subscriberNames: nextNames
  });
}

export function subscribeChannelPosts(channelId, onData) {
  const q = query(
    collection(db, "channels", channelId, "posts"),
    orderBy("createdAtMillis", "desc"),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([])
  );
}

export async function publishChannelPost(channel, myProfile, text) {
  const postId = createRandomId("post", 10);
  const cleanText = String(text || "").trim().slice(0, 4000);
  const now = Date.now();
  await setDoc(doc(db, "channels", channel.id, "posts", postId), {
    id: postId,
    channelId: channel.id,
    authorId: myProfile.userId,
    authorName: String(myProfile.displayName || "Admin").slice(0, 120),
    text: cleanText,
    imageBase64: "",
    mediaItems: [],
    videoBase64: "",
    videoDurationSec: 0,
    mediaType: "text",
    postType: "standard",
    fileName: "",
    fileMimeType: "",
    fileSizeBytes: 0,
    fileDataBase64: "",
    mediaUrl: "",
    pollQuestion: "",
    pollOptions: [],
    pollVotes: {},
    isAnonymousPoll: true,
    isSilent: false,
    isPinned: false,
    isEdited: false,
    editedAtMillis: 0,
    showAuthorSignature: Boolean(channel.signAdminPosts !== false),
    reactions: {},
    viewedByIds: [myProfile.userId],
    viewCount: 1,
    forwardCount: 0,
    commentCount: 0,
    createdAtMillis: now
  });
  await updateDoc(doc(db, "channels", channel.id), {
    lastPostText: cleanText.slice(0, 380),
    lastPostTimestampMillis: now
  }).catch(() => {});
}

export async function reactToChannelPost(channelId, post, uid, emoji) {
  const next = { ...(post.reactions || {}) };
  if (next[uid] === emoji) delete next[uid];
  else next[uid] = emoji;
  await updateDoc(doc(db, "channels", channelId, "posts", post.id), {
    reactions: next
  });
}

export function subscribePostComments(channelId, postId, onData) {
  const q = query(
    collection(db, "channels", channelId, "posts", postId, "comments"),
    orderBy("createdAtMillis", "asc"),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onData([])
  );
}

export async function addPostComment(channelId, postId, myProfile, text) {
  const commentId = createRandomId("cmt", 8);
  await setDoc(doc(db, "channels", channelId, "posts", postId, "comments", commentId), {
    id: commentId,
    channelId,
    postId,
    authorId: myProfile.userId,
    authorName: String(myProfile.displayName || "User").slice(0, 120),
    text: String(text || "").trim().slice(0, 1000),
    createdAtMillis: Date.now()
  });
  await updateDoc(doc(db, "channels", channelId, "posts", postId), {
    commentCount: increment(1)
  }).catch(() => {});
}

/* ==================== CALLS HISTORY ==================== */

export function subscribeCallHistory(uid, onData) {
  const q = query(
    collection(db, "calls"),
    where("participantIds", "array-contains", uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAtMillis || tsMillis(b.createdAt)) - (a.createdAtMillis || tsMillis(a.createdAt)));
      onData(list);
    },
    () => onData([])
  );
}

/* ==================== COMMUNITIES (REAL FIRESTORE) ==================== */

export function subscribePublicCommunities(onData) {
  const q = query(
    collection(db, "communities"),
    where("isPublic", "==", true),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => ((b.memberIds || []).length) - ((a.memberIds || []).length));
      onData(list);
    },
    () => onData([])
  );
}

export function subscribeMyCommunities(uid, onData) {
  const q = query(
    collection(db, "communities"),
    where("memberIds", "array-contains", uid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAtMillis || 0) - (a.createdAtMillis || 0));
      onData(list);
    },
    () => onData([])
  );
}

export async function createCommunity(myProfile, { title, description = "", isPublic = true }) {
  const uid = myProfile.userId;
  const now = Date.now();
  const randSuffix = createRandomId("c", 6).split("_").pop();
  const commId = `comm_${now}_${randSuffix}`;
  const inviteCode = `NCC-${createRandomId("i", 6).split("_").pop().toUpperCase()}`;
  const docData = {
    id: commId,
    title: String(title || "").trim().slice(0, 100),
    description: String(description || "").trim().slice(0, 400),
    avatarColor: "#00A884",
    ownerId: uid,
    adminIds: [uid],
    memberIds: [uid],
    announcementChannelId: "",
    linkedGroupIds: [],
    inviteCode,
    isPublic: Boolean(isPublic),
    createdAtMillis: now
  };
  await setDoc(doc(db, "communities", commId), docData);
  return docData;
}

export async function joinOrLeaveCommunity(community, uid, join) {
  if (!join && uid === community.ownerId) return;
  const current = Array.isArray(community.memberIds) ? community.memberIds : [];
  const next = join
    ? Array.from(new Set([...current, uid]))
    : current.filter((id) => id !== uid);
  await updateDoc(doc(db, "communities", community.id), { memberIds: next });
}

export async function setConversationFolder(convId, folderCategory) {
  await updateDoc(doc(db, "conversations", convId), {
    folderCategory: String(folderCategory || "الكل").trim().slice(0, 40)
  });
}

export async function setDisappearingDuration(convId, durationHours) {
  const allowed = [0, 24, 168, 2160];
  const hours = allowed.includes(Number(durationHours)) ? Number(durationHours) : 0;
  await updateDoc(doc(db, "conversations", convId), {
    disappearingDurationHours: hours
  });
}

export async function toggleMessageImportant(convId, msgId, nextImportant) {
  await updateDoc(doc(db, "conversations", convId, "messages", msgId), {
    isImportant: Boolean(nextImportant)
  });
}

export function getUtcDateKey() {
  return new Date().toISOString().slice(0, 10);
}

export function subscribeAiUsage(uid, onData) {
  const dateKey = getUtcDateKey();
  const baseFree = {
    dailyRequestLimit: 10,
    dailyMediaLimit: 2,
    dailyVoiceExtractLimit: 3,
    dailySummaryLimit: 3,
    dailyTranslationLimit: 7
  };
  const basePro = {
    dailyRequestLimit: 100,
    dailyMediaLimit: 25,
    dailyVoiceExtractLimit: 30,
    dailySummaryLimit: 30,
    dailyTranslationLimit: 60
  };
  let rawUsage = {
    requestCount: 0,
    mediaCount: 0,
    voiceExtractCount: 0,
    summaryCount: 0,
    translationCount: 0
  };
  let isPremium = false;

  const emit = () => {
    const limits = isPremium ? basePro : baseFree;
    const req = Math.max(0, Math.min(Number(rawUsage.requestCount) || 0, limits.dailyRequestLimit));
    const media = Math.max(0, Math.min(Number(rawUsage.mediaCount) || 0, limits.dailyMediaLimit));
    const voice = Math.max(0, Math.min(Number(rawUsage.voiceExtractCount) || 0, limits.dailyVoiceExtractLimit));
    const summary = Math.max(0, Math.min(Number(rawUsage.summaryCount) || 0, limits.dailySummaryLimit));
    const trans = Math.max(0, Math.min(Number(rawUsage.translationCount) || 0, limits.dailyTranslationLimit));
    const combinedLimit = limits.dailyRequestLimit + limits.dailyVoiceExtractLimit + limits.dailySummaryLimit + limits.dailyTranslationLimit;
    const combinedUsed = req + voice + summary + trans;
    onData({
      dateKey,
      isPremium,
      requestCount: req,
      mediaCount: media,
      voiceExtractCount: voice,
      summaryCount: summary,
      translationCount: trans,
      dailyRequestLimit: limits.dailyRequestLimit,
      dailyMediaLimit: limits.dailyMediaLimit,
      dailyVoiceExtractLimit: limits.dailyVoiceExtractLimit,
      dailySummaryLimit: limits.dailySummaryLimit,
      dailyTranslationLimit: limits.dailyTranslationLimit,
      remainingRequests: Math.max(0, limits.dailyRequestLimit - req),
      remainingMedia: Math.max(0, limits.dailyMediaLimit - media),
      remainingVoiceExtract: Math.max(0, limits.dailyVoiceExtractLimit - voice),
      remainingSummaries: Math.max(0, limits.dailySummaryLimit - summary),
      remainingTranslations: Math.max(0, limits.dailyTranslationLimit - trans),
      combinedLimit,
      combinedUsed,
      combinedRemaining: Math.max(0, combinedLimit - combinedUsed)
    });
  };

  emit();

  const usageRef = doc(db, "users", uid, "ai_usage", dateKey);
  const subRef = doc(db, "users", uid, "subscription", "current");
  const u1 = onSnapshot(
    usageRef,
    (snap) => {
      if (snap.exists()) {
        rawUsage = snap.data() || rawUsage;
      }
      emit();
    },
    () => emit()
  );
  const u2 = onSnapshot(
    subRef,
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() || {};
        const expMs = tsMillis(d.expiresAt);
        isPremium = Boolean(d.isActive) && (!expMs || expMs > Date.now());
      } else {
        isPremium = false;
      }
      emit();
    },
    () => emit()
  );

  return () => {
    u1();
    u2();
  };
}

/* ==================== NOVA AI (Optional Proxy) ==================== */

export async function askNovaAiProxy(promptText) {
  const base = (APP_CONFIG.aiProxyBaseUrl || "").trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error("PROXY_NOT_CONFIGURED");
  }
  const user = auth.currentUser;
  if (!user) throw new Error("UNAUTHENTICATED");
  const token = await user.getIdToken();
  const res = await fetch(`${base}/v1/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ prompt: promptText, mode: "general" })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export function tsMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === "number") return ts;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  return 0;
}

export function fileToBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

export function blobToBase64NoPrefix(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function compressImageToBase64(file, maxDim = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const idx = dataUrl.indexOf(",");
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export { bytesToBase64, APP_CONFIG };
