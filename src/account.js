// Local-first account and session management stored securely in browser localStorage.
// Supports creating personal accounts, signing in/out, deleting accounts, and guest mode.

const ACCOUNTS_KEY = "vitalsense.local.accounts.v1";
const SESSION_KEY = "vitalsense.local.session.v1";
const PREFS_PREFIX = "vitalsense.local.prefs.";
const RECORDS_PREFIX = "vitalsense.local.records.";

export const auth = { currentUser: null };
const listeners = new Set();
let bootstrapDone = false;
let revision = 0;

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("Unable to write local storage:", err);
  }
}

async function hashPassword(password, salt) {
  const input = `${salt}:${password}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic hash for non-secure contexts
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) - hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

function createId(prefix = "id") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toPublicUser(account) {
  if (!account) return null;
  return {
    uid: account.uid,
    displayName: account.displayName,
    email: account.email,
    photoURL: account.photoURL || null,
    authProvider: account.authProvider || "password",
    createdAt: account.createdAt,
  };
}

function loadSessionUser() {
  const session = readJson(SESSION_KEY, null);
  if (!session?.uid) return null;
  const accounts = readJson(ACCOUNTS_KEY, []);
  const found = accounts.find((acc) => acc.uid === session.uid);
  return toPublicUser(found);
}

function publishUser(user) {
  auth.currentUser = user;
  revision += 1;
  listeners.forEach((listener) => listener(user));
  window.dispatchEvent(new Event("vitalsense:data-changed"));
}

function normalizeServerTimestamps(value) {
  if (Array.isArray(value)) return value.map(normalizeServerTimestamps);
  if (value && typeof value === "object") {
    if (value.__serverTimestamp) return new Date().toISOString();
    const next = {};
    for (const [k, v] of Object.entries(value)) {
      next[k] = normalizeServerTimestamps(v);
    }
    return next;
  }
  return value;
}

export async function accountRequest(path, { method = "GET", body } = {}) {
  // Status check used by LoginScreen
  if (path === "/status" && method === "GET") {
    return { configured: true, googleClientId: "" };
  }

  if (path === "/me" && method === "GET") {
    return loadSessionUser();
  }

  const currentUser = auth.currentUser || loadSessionUser();
  if (!currentUser) {
    const err = new Error("Please sign in to continue.");
    err.status = 401;
    throw err;
  }

  // Preferences
  if (path === "/preferences") {
    const prefKey = `${PREFS_PREFIX}${currentUser.uid}`;
    if (method === "GET") {
      return readJson(prefKey, { id: currentUser.uid, theme: "dark" });
    }
    if (method === "PUT" || method === "PATCH") {
      const existing = readJson(prefKey, { id: currentUser.uid });
      const merged = {
        ...existing,
        ...normalizeServerTimestamps(body?.data ?? body ?? {}),
        id: currentUser.uid,
        updatedAt: new Date().toISOString(),
      };
      writeJson(prefKey, merged);
      return merged;
    }
  }

  // Records CRUD: /records/:kind or /records/:kind/:id
  const match = path.match(/^\/records\/([^/]+)(?:\/([^/]+))?$/);
  if (match) {
    const kind = decodeURIComponent(match[1]);
    const recordId = match[2] ? decodeURIComponent(match[2]) : null;
    const storageKey = `${RECORDS_PREFIX}${currentUser.uid}.${kind}`;
    const list = readJson(storageKey, []);

    if (method === "GET") {
      if (recordId) {
        const found = list.find((item) => item.id === recordId);
        if (!found) {
          const err = new Error("Record not found.");
          err.status = 404;
          throw err;
        }
        return found;
      }
      return list;
    }

    if (method === "POST") {
      const payload = normalizeServerTimestamps(body?.data ?? body ?? {});
      const now = new Date().toISOString();
      const entry = {
        ...payload,
        id: payload.id || createId(kind.slice(0, 4)),
        createdAt: payload.createdAt || now,
        updatedAt: payload.updatedAt || now,
      };
      writeJson(storageKey, [entry, ...list]);
      return entry;
    }

    if ((method === "PATCH" || method === "PUT") && recordId) {
      const payload = normalizeServerTimestamps(body?.data ?? body ?? {});
      const now = new Date().toISOString();
      let updatedEntry = null;
      const nextList = list.map((item) => {
        if (item.id !== recordId) return item;
        updatedEntry = { ...item, ...payload, id: recordId, updatedAt: now };
        return updatedEntry;
      });
      if (!updatedEntry) {
        updatedEntry = { ...payload, id: recordId, createdAt: now, updatedAt: now };
        nextList.unshift(updatedEntry);
      }
      writeJson(storageKey, nextList);
      return updatedEntry;
    }

    if (method === "DELETE" && recordId) {
      const nextList = list.filter((item) => item.id !== recordId);
      writeJson(storageKey, nextList);
      return null;
    }
  }

  const err = new Error("Unsupported account operation.");
  err.status = 400;
  throw err;
}

export function onAuthStateChanged(_auth, callback) {
  listeners.add(callback);
  if (!bootstrapDone) {
    bootstrapDone = true;
    const user = loadSessionUser();
    auth.currentUser = user;
    revision += 1;
    queueMicrotask(() => {
      if (listeners.has(callback)) callback(auth.currentUser);
    });
  } else {
    queueMicrotask(() => {
      if (listeners.has(callback)) callback(auth.currentUser);
    });
  }
  return () => listeners.delete(callback);
}

export async function signUp(displayName, email, password) {
  const cleanName = String(displayName || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPassword = String(password || "");

  if (!cleanName) throw new Error("Please enter your name.");
  if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Please enter a valid email address.");
  if (cleanPassword.length < 10) throw new Error("Password must be at least 10 characters.");

  const accounts = readJson(ACCOUNTS_KEY, []);
  if (accounts.some((acc) => acc.email === cleanEmail)) {
    throw new Error("An account with this email already exists. Please sign in instead.");
  }

  const salt = createId("salt");
  const passwordHash = await hashPassword(cleanPassword, salt);
  const newAccount = {
    uid: createId("usr"),
    displayName: cleanName.slice(0, 80),
    email: cleanEmail,
    salt,
    passwordHash,
    authProvider: "password",
    createdAt: new Date().toISOString(),
  };

  writeJson(ACCOUNTS_KEY, [...accounts, newAccount]);
  writeJson(SESSION_KEY, { uid: newAccount.uid, createdAt: new Date().toISOString() });
  localStorage.removeItem("isGuest");

  const publicUser = toPublicUser(newAccount);
  publishUser(publicUser);
  return publicUser;
}

export async function signIn(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPassword = String(password || "");

  const accounts = readJson(ACCOUNTS_KEY, []);
  const account = accounts.find((acc) => acc.email === cleanEmail);
  if (!account) {
    throw new Error("No account found for that email. Try signing up or continuing as guest.");
  }

  const candidateHash = await hashPassword(cleanPassword, account.salt);
  if (candidateHash !== account.passwordHash) {
    const err = new Error("Password is incorrect.");
    err.status = 401;
    throw err;
  }

  writeJson(SESSION_KEY, { uid: account.uid, createdAt: new Date().toISOString() });
  localStorage.removeItem("isGuest");

  const publicUser = toPublicUser(account);
  publishUser(publicUser);
  return publicUser;
}

export async function signInWithGoogle() {
  throw new Error("Google sign-in is not configured in local mode. Use email sign-in or continue as guest.");
}

export async function signOut() {
  window.localStorage.removeItem(SESSION_KEY);
  publishUser(null);
}

export async function deleteAccount(password) {
  const currentUser = auth.currentUser || loadSessionUser();
  if (!currentUser) throw new Error("No active session.");

  const accounts = readJson(ACCOUNTS_KEY, []);
  const account = accounts.find((acc) => acc.uid === currentUser.uid);
  if (!account) throw new Error("Account not found.");

  const candidateHash = await hashPassword(String(password || ""), account.salt);
  if (candidateHash !== account.passwordHash) {
    throw new Error("Password is incorrect.");
  }

  // Remove account and all associated local records
  writeJson(ACCOUNTS_KEY, accounts.filter((acc) => acc.uid !== currentUser.uid));
  window.localStorage.removeItem(SESSION_KEY);
  window.localStorage.removeItem(`${PREFS_PREFIX}${currentUser.uid}`);

  const prefix = `${RECORDS_PREFIX}${currentUser.uid}.`;
  for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(prefix)) {
      window.localStorage.removeItem(key);
    }
  }

  publishUser(null);
}

export const accountRevision = () => revision;
