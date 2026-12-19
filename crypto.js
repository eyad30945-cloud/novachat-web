/**
 * NovaChat Web — Cross-platform cryptography & deterministic ID helpers.
 * Matches app/src/main/java/com/example/crypto/ChatCrypto.kt byte-for-byte.
 */

const CHAT_SALT = "NovaChat_EndToEndEncryption_Salt_v1";
const INVITE_SALT = "novachat_invite_v1:";
const IV_LENGTH_BYTES = 12;
const TAG_LENGTH_BITS = 128;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const keyCache = new Map();

function getSubtleCrypto() {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error("Web Crypto API is unavailable in this browser context. Use HTTPS or localhost.");
  }
  return cryptoObj.subtle;
}

function getRandomBytes(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64) {
  const clean = String(base64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Bytes(input) {
  const data = typeof input === "string" ? textEncoder.encode(input) : input;
  const hashBuffer = await getSubtleCrypto().digest("SHA-256", data);
  return new Uint8Array(hashBuffer);
}

export async function sha256Hex(input) {
  return bytesToHex(await sha256Bytes(input));
}

async function deriveConversationKey(conversationId) {
  if (!conversationId) throw new Error("conversationId is required for encryption");
  if (keyCache.has(conversationId)) return keyCache.get(conversationId);

  const keyBytes = await sha256Bytes(`${CHAT_SALT}:${conversationId}`);
  const cryptoKey = await getSubtleCrypto().importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  keyCache.set(conversationId, cryptoKey);
  return cryptoKey;
}

/**
 * Encrypts UTF-8 plaintext using AES-256-GCM matching ChatCrypto.kt.
 * Returns Base64 NO_WRAP strings for encryptedContent (ciphertext||tag) and 12-byte iv.
 */
export async function encryptText(plainText, conversationId) {
  const key = await deriveConversationKey(conversationId);
  const iv = getRandomBytes(IV_LENGTH_BYTES);
  const plainBytes = textEncoder.encode(String(plainText ?? ""));
  const cipherBuffer = await getSubtleCrypto().encrypt(
    { name: "AES-GCM", iv, tagLength: TAG_LENGTH_BITS },
    key,
    plainBytes
  );
  return {
    encryptedContent: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
    encryptionAlgorithm: "AES-GCM-256"
  };
}

/**
 * Decrypts AES-256-GCM ciphertext produced by Android ChatCrypto.kt or Web.
 * Falls back safely without throwing if payload is legacy plaintext.
 */
export async function decryptText(cipherTextBase64, ivBase64, conversationId) {
  if (!cipherTextBase64) return "";
  if (!ivBase64 || !conversationId) {
    return plainTextFallback(cipherTextBase64);
  }
  try {
    const key = await deriveConversationKey(conversationId);
    const iv = base64ToBytes(ivBase64);
    const cipherBytes = base64ToBytes(cipherTextBase64);
    const plainBuffer = await getSubtleCrypto().decrypt(
      { name: "AES-GCM", iv, tagLength: TAG_LENGTH_BITS },
      key,
      cipherBytes
    );
    return textDecoder.decode(plainBuffer);
  } catch {
    return plainTextFallback(cipherTextBase64);
  }
}

export async function encryptBytes(plainBytes, conversationId) {
  const key = await deriveConversationKey(conversationId);
  const iv = getRandomBytes(IV_LENGTH_BYTES);
  const cipherBuffer = await getSubtleCrypto().encrypt(
    { name: "AES-GCM", iv, tagLength: TAG_LENGTH_BITS },
    key,
    plainBytes
  );
  return {
    cipherBytes: new Uint8Array(cipherBuffer),
    iv: bytesToBase64(iv)
  };
}

export async function decryptBytes(cipherBytes, ivBase64, conversationId) {
  const key = await deriveConversationKey(conversationId);
  const iv = base64ToBytes(ivBase64);
  const plainBuffer = await getSubtleCrypto().decrypt(
    { name: "AES-GCM", iv, tagLength: TAG_LENGTH_BITS },
    key,
    cipherBytes
  );
  return new Uint8Array(plainBuffer);
}

function plainTextFallback(raw) {
  if (
    typeof raw === "string" &&
    !raw.startsWith("eyJ") &&
    !raw.startsWith("U2Fsd") &&
    raw.length < 500
  ) {
    return raw;
  }
  return "[رسالة مشفرة]";
}

/**
 * Matches ChatCrypto.getSafetyNumber(conversationId) byte-for-byte:
 * First 12 bytes of SHA-256(conversationId), 6 pairs as 5-digit zero-padded numbers.
 */
export async function getSafetyNumber(conversationId) {
  const hash = await sha256Bytes(String(conversationId || ""));
  const groups = [];
  for (let i = 0; i < 12; i += 2) {
    const num = ((hash[i] & 0xff) << 8) | (hash[i + 1] & 0xff);
    groups.push(String(num % 100000).padStart(5, "0"));
  }
  return groups.join(" ");
}

/**
 * Deterministic direct, self-notes, and group conversation IDs.
 */
export function getDirectConversationId(myUid, theirUid) {
  return myUid < theirUid ? `conv_${myUid}_${theirUid}` : `conv_${theirUid}_${myUid}`;
}

export function getSelfNotesConversationId(uid) {
  return `notes_${uid}`;
}

export function createGroupConversationId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const rand = getRandomBytes(6);
  const suffix = Array.from(rand, (b) => chars[b % chars.length]).join("");
  return `group_${Date.now()}_${suffix}`;
}

export function createRandomId(prefix = "id", length = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const rand = getRandomBytes(length);
  const suffix = Array.from(rand, (b) => chars[b % chars.length]).join("");
  return `${prefix}_${Date.now()}_${suffix}`;
}

export function createInviteCodeForGroup() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = getRandomBytes(8);
  return `NCG-${Array.from(rand, (b) => chars[b % chars.length]).join("")}`;
}

/**
 * Matches Android contact lookup IDs:
 * - Invite code: NC-XXXXXX -> doc id `code_NC-XXXXXX`
 * - Email: doc id `email_<sha256(email.trim().toLowerCase())>`
 * - Phone: doc id `phone_<sha256(normalizedPhone)>`
 */
export async function computeInviteCode(uid) {
  const hex = await sha256Hex(`${INVITE_SALT}${uid}`);
  return `NC-${hex.slice(0, 6).toUpperCase()}`;
}

export function inviteCodeLookupDocId(code) {
  const clean = String(code || "").trim().toUpperCase();
  const normalized = clean.startsWith("NC-") ? clean : `NC-${clean}`;
  return `code_${normalized}`;
}

export async function emailLookupDocId(email) {
  const normalized = String(email || "").trim().toLowerCase();
  const hex = await sha256Hex(normalized);
  return `email_${hex}`;
}

export function normalizePhoneVariants(rawPhone) {
  const raw = String(rawPhone || "").trim();
  const digitsOnly = raw.replace(/\D/g, "");
  if (!digitsOnly) return [];
  const variants = new Set();
  variants.add(digitsOnly);
  variants.add(`+${digitsOnly}`);
  if (digitsOnly.startsWith("00") && digitsOnly.length > 4) {
    variants.add(digitsOnly.slice(2));
    variants.add(`+${digitsOnly.slice(2)}`);
  }
  if (digitsOnly.startsWith("0") && digitsOnly.length === 11) {
    // Common Egypt local format (e.g. 010...)
    variants.add(`20${digitsOnly.slice(1)}`);
    variants.add(`+20${digitsOnly.slice(1)}`);
  }
  if (digitsOnly.startsWith("0") && digitsOnly.length === 10) {
    // Common Saudi/Gulf local format (e.g. 05...)
    variants.add(`966${digitsOnly.slice(1)}`);
    variants.add(`+966${digitsOnly.slice(1)}`);
  }
  return Array.from(variants);
}

export async function phoneLookupDocId(phoneVariant) {
  const clean = String(phoneVariant || "").trim();
  const hex = await sha256Hex(clean);
  return `phone_${hex}`;
}

/**
 * Generates an unguessable 128-bit lowercase hex session token matching CloudDevicePairingManager.kt.
 */
export function generatePairingToken() {
  return bytesToHex(getRandomBytes(16));
}

export function getOrCreateWebDeviceId() {
  try {
    const existing = localStorage.getItem("novachat_web_device_id");
    if (existing && /^web_[a-z0-9]{10}$/.test(existing)) return existing;
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    const rand = getRandomBytes(10);
    const created = `web_${Array.from(rand, (b) => chars[b % chars.length]).join("")}`;
    localStorage.setItem("novachat_web_device_id", created);
    return created;
  } catch {
    return "web_companion";
  }
}

/**
 * Matches FirstLaunchDeviceLinkDialog.kt + ContactPrivacyHelper.buildDeviceLinkUri() byte-for-byte.
 * Result fits safely inside QR Version 6 (<= 106 UTF-8 bytes).
 */
export async function buildDeviceLinkQrPayload(deviceId, sessionToken) {
  const cleanId = String(deviceId || "web_companion").trim().slice(0, 16);
  const cleanToken = String(sessionToken || "").trim().slice(0, 32);
  const hex = await sha256Hex(`preauth:${cleanId}`);
  const pairingCode = `NCL-${hex.slice(0, 6).toUpperCase()}`;
  const qrUri = `novachat://link-device?d=${encodeURIComponent(cleanId)}&c=${encodeURIComponent(pairingCode)}&t=${encodeURIComponent(cleanToken)}`;
  return { qrUri, pairingCode, deviceId: cleanId, sessionToken: cleanToken };
}

