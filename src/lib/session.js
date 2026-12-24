// Session tokens for the app's own profile + PIN login.
//
// The app signs students in with a profile and a 4-digit PIN (no Base44 user
// auth), so sensitive backend functions need a token to know who is calling.
// `startSession` asks the `session` function for one and keeps it in
// localStorage; every function call then carries it as `x-session-token`.
import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';

export const SESSION_TOKEN_KEY = 'quest_session_token';
const LOGIN_NOTICE_KEY = 'quest_login_message';

export const getSessionToken = () => {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setSessionToken = (token) => {
  try {
    if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // storage unavailable — the next function call will simply ask to log in
  }
};

export const clearSession = () => {
  try {
    [SESSION_TOKEN_KEY, 'quest_profile_id', 'quest_username', 'quest_user_id'].forEach((key) =>
      localStorage.removeItem(key),
    );
  } catch {
    // storage unavailable
  }
};

const LAST_LOGIN_KEY = 'quest_last_login';
export { LAST_LOGIN_KEY };

/** Reads a stored token's payload. Checking the signature is the server's job. */
const readTokenPayload = (token) => {
  try {
    const [body] = String(token).split('.');
    if (!body) return null;
    const base64 = body.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
};

/**
 * True when this device holds a token that belongs to the profile and has not
 * expired. A missing, foreign or expired token is not a session, whatever
 * profile id happens to still be in storage.
 */
export const hasLiveSessionToken = (profileId) => {
  const payload = readTokenPayload(getSessionToken());
  if (!payload?.profileId || !payload?.expiresAt) return false;
  if (profileId && String(payload.profileId) !== String(profileId)) return false;
  return Math.floor(Date.now() / 1000) < Number(payload.expiresAt);
};

/**
 * Keeps just enough to prefill the login screen — the username and the PIN this
 * device already remembers — before a lost session is cleared. Never a session.
 */
export const rememberForPrefill = () => {
  try {
    const username = localStorage.getItem('quest_username');
    const userId = localStorage.getItem('quest_user_id');
    if (username && userId) localStorage.setItem(LAST_LOGIN_KEY, JSON.stringify({ username, userId }));
  } catch {
    // storage unavailable — the login screen simply starts empty
  }
};

/** Reads (and clears) that prefill for the login screen. */
export const takeLoginPrefill = () => {
  try {
    const raw = localStorage.getItem(LAST_LOGIN_KEY);
    if (!raw) return null;
    localStorage.removeItem(LAST_LOGIN_KEY);
    const entry = JSON.parse(raw);
    const cached = entry?.userId ? localStorage.getItem(`pin_${entry.userId}`) : null;
    return { username: entry?.username || '', pin: cached ? atob(cached) : '' };
  } catch {
    return null;
  }
};

// One SDK client per token: the SDK attaches its headers to every call it makes,
// so each protected function receives x-session-token.
let cachedToken = null;
let cachedClient = null;

const clientFor = (token) => {
  if (cachedClient && cachedToken === token) return cachedClient;
  cachedToken = token;
  cachedClient = createClient({
    ...appParams,
    serverUrl: '',
    requiresAuth: false,
    headers: token ? { 'x-session-token': token } : {},
  });
  return cachedClient;
};

/** Leaves a short note for the login screen (read once by takeLoginNotice). */
export const setLoginNotice = (message) => {
  try {
    sessionStorage.setItem(LOGIN_NOTICE_KEY, message);
  } catch {
    // storage unavailable
  }
};

// A lost or refused session clears everything this device remembers and leaves a
// note for the login screen. One tap of the student's PIN gets them back in.
export const endSessionAndNotify = (message = 'Please sign in again to continue') => {
  rememberForPrefill();
  clearSession();
  setLoginNotice(message);
};

const handleUnauthorized = () => {
  endSessionAndNotify();
  // Always land on the login screen. Reloading is what drops the in-memory state
  // of the page that just lost its session; leaving it mounted is what used to
  // leave a page shell with an empty content area behind.
  if (typeof window !== 'undefined') {
    window.location.href = '/Home';
  }
};

/** Reads (and clears) the message shown on the login screen after a lost session. */
export const takeLoginNotice = () => {
  try {
    const message = sessionStorage.getItem(LOGIN_NOTICE_KEY);
    if (message) sessionStorage.removeItem(LOGIN_NOTICE_KEY);
    return message || '';
  } catch {
    return '';
  }
};

/** Every backend function call the app makes goes through here. */
export async function callFunction(name, payload = {}) {
  try {
    return await clientFor(getSessionToken()).functions.invoke(name, payload);
  } catch (error) {
    if (error?.response?.status === 401) handleUnauthorized();
    throw error;
  }
}

/**
 * Invokes a function with the session token but without the global 401
 * handling, for callers that show the refusal themselves.
 */
export async function invokeSession(name, payload = {}) {
  return clientFor(getSessionToken()).functions.invoke(name, payload);
}

/** Starts (or refreshes) the 12-hour session and stores its token. */
export async function startSession(credentials) {
  // A login attempt (PIN or card) answers 401 when the credential is refused,
  // which is not a lost session: it must never clear this device or queue a
  // sign-in notice. An admin's card switch does use the current session, so it
  // keeps the usual handling.
  const loginAttempt = !credentials?.switchToProfileId;
  const response = loginAttempt
    ? await clientFor(getSessionToken()).functions.invoke('session', credentials)
    : await callFunction('session', credentials);
  const data = response?.data;
  if (!data?.token) throw new Error('Could not start a session');
  setSessionToken(data.token);
  return data;
}