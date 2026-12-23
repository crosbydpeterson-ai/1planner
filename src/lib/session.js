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

// An expired or refused session drops the student on the normal login screen
// with a short message — never a blank screen.
const handleUnauthorized = () => {
  const hadProfile = (() => {
    try {
      return !!localStorage.getItem('quest_profile_id');
    } catch {
      return false;
    }
  })();
  clearSession();
  if (hadProfile) setLoginNotice('Please sign in again.');
  if (typeof window !== 'undefined' && window.location.pathname !== '/') {
    window.location.href = '/';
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

/** Starts (or refreshes) the 12-hour session and stores its token. */
export async function startSession(credentials) {
  const { data } = await callFunction('session', credentials);
  if (!data?.token) throw new Error('Could not start a session');
  setSessionToken(data.token);
  return data;
}