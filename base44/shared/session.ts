// Session tokens for the app's own profile + PIN login.
//
// The app does not use Base44 user auth: a student signs in with a profile and a
// 4-digit PIN, so `base44.auth.me()` is null for everyone. Every sensitive
// backend function therefore checks a token minted by the `session` function:
// HMAC-SHA256 over { profileId, rank, issuedAt, expiresAt } with a server secret.
//
// A function calls requireProfile() (a signed-in student) or requireAdmin()
// (an admin, decided by the allowlist below — never by the request body and
// never by UserProfile.rank, which the app itself can write) and returns the
// response it hands back when the check fails.

const TOKEN_TTL_SECONDS = 12 * 60 * 60;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export { TOKEN_TTL_SECONDS };

// Who is an admin. UserProfile.rank is writable from the app, so a student could
// set it on their own record; this list, which only a deploy can change, is the
// one thing that grants admin work. Add a profile id here to make an admin.
const ADMIN_RANKS = new Map([
  ['69bcb9a8dd745a9f733f8c8a', 'admin'], // brayden woo
  ['69bc43e5cde5e53038376b3f', 'admin'], // iceman1024
  ['697772679d43fa9d85532e7f', 'admin'], // raphaela
  ['696e37288ff62b308c37e509', 'super_admin'], // crosby
]);

/** The rank this profile id holds on the server, or null for a student. */
export const adminRankFor = (profileId) =>
  profileId ? ADMIN_RANKS.get(String(profileId)) || null : null;

export const isAdminProfile = (profileId) => !!adminRankFor(profileId);

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromBase64Url = (value: string) =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

let keyPromise: Promise<CryptoKey> | null = null;

// The signing key comes from the SESSION_SIGNING_SECRET environment variable.
// The app's existing server key stands in until it is set, so a missing secret
// can never lock every student out of the app.
function signingKey() {
  if (!keyPromise) {
    const secret = Deno.env.get('SESSION_SIGNING_SECRET') || Deno.env.get('QUEST_PLANNER_API_KEY');
    if (!secret) throw new Error('No session signing secret is configured');
    keyPromise = crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );
  }
  return keyPromise;
}

// The login screen stores the PIN as btoa(pin); the server checks the same value.
export const passcodeHash = (pin) => btoa(String(pin ?? '').trim());

// A stored hash is single encoded (btoa(pin)). One account was saved double
// encoded (btoa(btoa(pin))), so both forms of the submitted PIN are accepted.
// Only a plain PIN gets that far — anything else (an encoded blob, which would
// collide with the double encoded form) is refused by the caller.
export function passcodeMatches(storedHash, pin) {
  const value = String(pin ?? '').trim();
  if (!storedHash || !/^\d+$/.test(value)) return false;
  const single = btoa(value);
  return storedHash === single || storedHash === btoa(single);
}

export async function signSessionToken({ profileId }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    profileId,
    // Never the caller's word: the allowlist decides.
    rank: adminRankFor(profileId) || 'user',
    issuedAt,
    expiresAt: issuedAt + TOKEN_TTL_SECONDS,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), encoder.encode(body)));
  return { token: `${body}.${toBase64Url(signature)}`, payload };
}

// Returns the payload only when the signature and the expiry check out.
export async function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, signature] = parts;

  const valid = await crypto.subtle
    .verify('HMAC', await signingKey(), fromBase64Url(signature), encoder.encode(body))
    .catch(() => false);
  if (!valid) return null;

  let payload;
  try {
    payload = JSON.parse(decoder.decode(fromBase64Url(body)));
  } catch {
    return null;
  }
  if (!payload?.profileId || !payload?.expiresAt) return null;
  if (Math.floor(Date.now() / 1000) > Number(payload.expiresAt)) return null;
  return payload;
}

const unauthorized = (message = 'Please log in again') =>
  Response.json({ error: message }, { status: 401, headers: { 'x-session-invalid': '1' } });

const isAdminRank = (rank) => rank === 'admin' || rank === 'super_admin';

/**
 * Resolves the caller: a valid x-session-token, or a real Base44 auth user.
 * Rank always comes from the profile loaded on the server.
 */
export async function authenticate(req, base44) {
  const token = req.headers.get('x-session-token');
  if (token) {
    const payload = await verifySessionToken(token);
    if (payload) {
      const rows = await base44.asServiceRole.entities.UserProfile.filter({ id: payload.profileId });
      const profile = rows?.[0];
      if (!profile) return { ok: false, response: unauthorized() };
      if (profile.isLocked) return { ok: false, response: unauthorized('Your account has been locked. Please contact an admin.') };
      const rank = adminRankFor(profile.id) || 'user';
      return {
        ok: true,
        session: { profileId: profile.id, username: profile.username || '', rank, isAdmin: isAdminRank(rank) },
      };
    }
  }

  // Fall back to a real Base44 user (dashboard/admin tooling), if one is signed in.
  const user = await base44.auth.me().catch((e) => (e?.status === 401 ? null : Promise.reject(e)));
  if (user) {
    const rank = user.role === 'admin' ? 'admin' : 'user';
    return {
      ok: true,
      session: { profileId: null, username: user.full_name || user.email || '', rank, isAdmin: isAdminRank(rank) },
    };
  }

  return { ok: false, response: unauthorized() };
}

/** A signed-in student (or admin) acting on their own profile. */
export async function requireProfile(req, base44) {
  const auth = await authenticate(req, base44);
  if (!auth.ok) return auth;
  if (!auth.session.profileId) return { ok: false, response: unauthorized() };
  return auth;
}

/** Admin-only work: mass email, exports, admin writes, reward/asset grants, AI generation. */
export async function requireAdmin(req, base44) {
  const auth = await authenticate(req, base44);
  if (!auth.ok) return auth;
  if (!auth.session.isAdmin) {
    return { ok: false, response: Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 }) };
  }
  return auth;
}