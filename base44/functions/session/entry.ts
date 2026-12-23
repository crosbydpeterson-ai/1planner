import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { signSessionToken, passcodeHash, passcodeMatches, requireAdmin, TOKEN_TTL_SECONDS } from '../../shared/session.ts';

// Mints the 12-hour session token the app sends as x-session-token on every
// sensitive function call. Three ways in, all of them credentials the app
// already had:
//   1. { profileId, passcode }  — the username + 4-digit PIN login screen
//   2. { cardId, cardPin }      — a magic login card (the card is the credential)
//   3. { switchToProfileId }    — an admin's helper card switching this device
// A wrong passcode answers 401 so the login screen can say so.

const MAX_FAILURES = 10;
const LOCKOUT_MS = 15 * 60 * 1000;
const failures = new Map();

const lockedOut = (key) => {
  const row = failures.get(key);
  if (!row?.until) return false;
  if (row.until > Date.now()) return true;
  failures.delete(key);
  return false;
};

const noteFailure = (key) => {
  const row = failures.get(key) || { count: 0, until: 0 };
  row.count += 1;
  if (row.count >= MAX_FAILURES) {
    row.until = Date.now() + LOCKOUT_MS;
    row.count = 0;
  }
  failures.set(key, row);
};

const deny = (message, status = 401) => Response.json({ error: message }, { status });

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    const issue = async (profile) => {
      const { token, payload } = await signSessionToken({ profileId: profile.id });
      return Response.json({
        token,
        profileId: profile.id,
        username: profile.username || '',
        rank: payload.rank,
        expiresAt: payload.expiresAt,
        ttlSeconds: TOKEN_TTL_SECONDS,
      });
    };

    const loadProfile = async (id) => {
      if (!id) return null;
      try {
        const rows = await base44.asServiceRole.entities.UserProfile.filter({ id });
        return rows?.[0] || null;
      } catch {
        // A malformed id is simply not a profile.
        return null;
      }
    };

    // 1. An admin's helper card switches this device to a student's account.
    if (body.switchToProfileId) {
      const auth = await requireAdmin(req, base44);
      if (!auth.ok) return auth.response;
      const target = await loadProfile(body.switchToProfileId);
      if (!target) return deny('That account no longer exists.', 404);
      if (target.isLocked) return deny('That account is locked.', 403);
      return await issue(target);
    }

    // 2. Magic login card: the card (and its PIN, when it has one) is the credential.
    if (body.cardId || body.cardNumber) {
      const card = body.cardId
        ? (await base44.asServiceRole.entities.MagicCard.filter({ id: body.cardId }))?.[0]
        : (await base44.asServiceRole.entities.MagicCard.filter({
            numberKey: String(body.cardNumber).toLowerCase().replace(/[\s\-_.]/g, ''),
          }))?.[0];
      if (!card) return deny('Unrecognized card.');
      if (card.enabled === false) return deny('This card is disabled.');
      if (card.pinHash && card.pinHash !== passcodeHash(body.cardPin)) return deny('Incorrect card PIN.');

      const profile = await loadProfile(card.profileId);
      if (!profile) return deny('The linked account no longer exists.', 404);
      if (profile.isLocked) return deny('The linked account is locked.', 403);
      return await issue(profile);
    }

    // 3. Username + 4-digit PIN. The stored passcode hash on the profile is the
    //    only thing that can approve this: no token leaves here unless it matched.
    const { profileId, passcode } = body;
    const submitted = String(passcode ?? '').trim();
    if (!profileId || !submitted) {
      return Response.json({ error: 'profileId and passcode are required' }, { status: 400 });
    }

    // A PIN is digits. Anything else — an encoded blob, for instance — can never
    // be a passcode, so it is refused before it can be compared.
    if (!/^\d+$/.test(submitted)) {
      noteFailure(profileId);
      return deny('Incorrect PIN');
    }

    if (lockedOut(profileId)) {
      return deny('Too many attempts. Try again in a few minutes.', 429);
    }

    const profile = await loadProfile(profileId);
    if (!profile) return deny('Username not found. Please sign up first.');
    if (profile.isLocked) return deny('Your account has been locked. Please contact an admin.', 403);

    if (profile.pinHash) {
      if (!passcodeMatches(profile.pinHash, submitted)) {
        noteFailure(profileId);
        return deny('Incorrect PIN');
      }
    } else {
      // Migration: the first sign-in on an account that has no passcode yet
      // enrols the PIN it used (single encoded), and from then on that account
      // needs the right PIN like every other.
      await base44.asServiceRole.entities.UserProfile.update(profile.id, { pinHash: passcodeHash(submitted) });
    }

    failures.delete(profileId);
    return await issue(profile);
  } catch (error) {
    return Response.json({ error: error.message || 'Could not start a session' }, { status: 500 });
  }
});