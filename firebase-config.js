/**
 * NovaChat Web — Public Firebase client configuration.
 * Matches app/google-services.json and app/src/main/res/values/firebase_applet_config.xml.
 *
 * NOTE: These are public client-side Firebase identifiers protected by Firestore & Storage Security Rules.
 * NEVER add private API keys, webhook secrets, or service account keys to this file.
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCL051qoCkbuLqKekPI_6z7qD3RIUKuW4I",
  authDomain: "gen-lang-client-0840809948.firebaseapp.com",
  projectId: "gen-lang-client-0840809948",
  storageBucket: "gen-lang-client-0840809948.firebasestorage.app",
  messagingSenderId: "247773556460",
  appId: "1:247773556460:web:novachatweb"
};

/**
 * CRITICAL: Named Firestore database ID shared with the NovaChat Android app.
 * Must NOT be "(default)".
 */
export const FIRESTORE_DATABASE_ID =
  "ai-studio-android-novachat-3161ded7-83b8-447a-a3b0-faefbce6fc53";

export const APP_CONFIG = {
  appName: "NovaChat",
  appVersion: "1.5.0-web",
  privacyPolicyUrl: "https://eyad30945-cloud.github.io/novachat-privacy/",
  /**
   * Optional: set your deployed cloud-ai-proxy HTTPS URL (e.g., "https://your-service.run.app")
   * to enable Nova AI & Electronic Billing status inside the standalone web app.
   * Leave empty if you have not deployed the proxy yet.
   */
  aiProxyBaseUrl: "",
  deleteForEveryoneWindowMs: 3 * 24 * 60 * 60 * 1000,
  maxInlineImageChars: 420_000,
  maxInlineAudioChars: 500_000,
  maxStorageUploadBytes: 30 * 1024 * 1024
};
