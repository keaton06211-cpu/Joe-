// Google sign-in + Drive backup without a server.
//
// Uses Google's OAuth 2.0 redirect flow (response_type=token) instead of a popup,
// because popups are unreliable when the app is opened from the iPhone home screen
// (standalone PWA). The page goes to Google, then comes back to this app with the
// access token in the URL hash. The token lasts about an hour; after that the next
// backup sends the user through Google again (usually one tap).
//
// Scope drive.file only lets the app see files it created itself, so it cannot read
// anything else in the user's Drive.

// Joe's OAuth client ID (public, not a secret). VITE_GOOGLE_CLIENT_ID overrides it if set.
const DEFAULT_CLIENT_ID = "313302252691-9i8cp0thbir83qmkmt7idqkll0668pe8.apps.googleusercontent.com";
export const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID).trim();
const SCOPES = "https://www.googleapis.com/auth/drive.file email";
const BACKUP_NAME = "joe_tangocho_backup.json";

const TOKEN_KEY   = "joe-tangocho-google-token-v1";   // {token, expiresAt}
const EMAIL_KEY   = "joe-tangocho-google-email-v1";
const PENDING_KEY = "joe-tangocho-google-pending-v1"; // {state, action}

export const isConfigured = () => !!CLIENT_ID;

function redirectUri() {
  return `${window.location.origin}/`;
}

function readToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
    if (t && t.token && t.expiresAt > Date.now() + 60_000) return t.token;
  } catch {}
  return null;
}

export function signedInEmail() {
  if (!readToken()) return null;
  return localStorage.getItem(EMAIL_KEY) || "Google 帳號";
}

// Leaves the app for Google's sign-in page. `action` ("login" | "backup" | "restore")
// is remembered and returned by handleRedirect() when the user comes back.
export function startSignIn(action = "login") {
  if (!CLIENT_ID) throw new Error("not_configured");
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(PENDING_KEY, JSON.stringify({ state, action }));
  const p = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "token",
    scope: SCOPES,
    include_granted_scopes: "true",
    state,
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${p}`);
}

// Call once on app start. Returns null if this load is not a return from Google,
// otherwise {ok, action, error}.
export async function handleRedirect() {
  const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
  if (!hash) return null;
  const p = new URLSearchParams(hash);
  if (!p.has("access_token") && !p.has("error")) return null;

  // Clean the URL so the token is not left in history or bookmarks.
  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); } catch {}
  localStorage.removeItem(PENDING_KEY);
  const action = pending?.action || "login";

  if (!pending || pending.state !== p.get("state")) return { ok: false, action, error: "state" };
  if (p.has("error")) return { ok: false, action, error: p.get("error") };

  const token = p.get("access_token");
  const expiresIn = Number(p.get("expires_in") || 3600);
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt: Date.now() + expiresIn * 1000 }));

  try {
    const r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) { const u = await r.json(); if (u.email) localStorage.setItem(EMAIL_KEY, u.email); }
  } catch {}

  return { ok: true, action };
}

export function signOut() {
  const token = readToken();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMAIL_KEY);
  if (token) {
    fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    }).catch(() => {});
  }
}

class NeedSignIn extends Error {}
export const needsSignIn = (e) => e instanceof NeedSignIn;

async function api(url, opts = {}) {
  const token = readToken();
  if (!token) throw new NeedSignIn();
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
  if (r.status === 401) { localStorage.removeItem(TOKEN_KEY); throw new NeedSignIn(); }
  if (!r.ok) throw new Error(`drive_${r.status}`);
  return r;
}

async function findBackup() {
  const q = encodeURIComponent(`name='${BACKUP_NAME}' and trashed=false`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime desc&fields=files(id,modifiedTime)&pageSize=1`);
  const d = await r.json();
  return d.files && d.files[0] ? d.files[0] : null;
}

// Creates the backup file the first time, then overwrites the same file.
export async function backupToDrive(payload) {
  const body = JSON.stringify(payload, null, 2);
  const existing = await findBackup();
  if (existing) {
    await api(`https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=media`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body,
    });
    return;
  }
  const boundary = "joetangocho" + Date.now();
  const meta = JSON.stringify({ name: BACKUP_NAME, mimeType: "application/json" });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  await api("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
    method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body: multipart,
  });
}

// Returns the parsed backup, or null when there is none yet.
export async function restoreFromDrive() {
  const f = await findBackup();
  if (!f) return null;
  const r = await api(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`);
  return r.json();
}
