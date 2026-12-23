// Session tokens for the app's own profile + PIN login.
//
// The app does not use Base44 user auth: a student signs in with a profile and a
// 4-digit PIN, so `base44.auth.me()` is null for everyone. Every sensitive
// backend function therefore checks a token minted by the `session` function:
// HMAC-SHA256 over { profileId, rank, issuedAt, expiresAt } with a server secret.
//
// A function calls requireProfile() (a signed-in student) or requireAdmin()
// (rank admin / super_admin read from the profile on the server, never from the
// request body) and returns the response it hands back when the check fails.

const TOKEN_TTL_SECONDS = 12 * 60 * 60;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export { TOKEN_TTL_SECONDS };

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

export async function signSessionToken({ profileId, rank }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    profileId,
    rank: rank === 'admin' || rank === 'super_admin' ? rank : 'user',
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
      const rank = isAdminRank(profile.rank) ? profile.rank : 'user';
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