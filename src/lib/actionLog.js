import { base44 } from '@/api/base44Client';
import { fetchProfile } from '@/lib/dataCache';

const PROFILE_KEY = 'quest_profile_id';

/**
 * Record who did what, because every write in this app is stamped
 * created_by "anonymous" — students sign in with a profile and a PIN, not a
 * Base44 account, so the database cannot tell them apart on its own.
 *
 * Fire and forget: callers never await it, it never throws, and it can never
 * change the result of the action it describes. When no profile is on the
 * device the entry is still written, marked source "unknown" — that is the
 * case worth seeing, because it means something outside the app wrote data.
 */
export function logAction({ actionType, targetEntity = '', targetId = '', details = '' } = {}) {
  try {
    const entry = {
      actionType: actionType || 'unknown',
      targetEntity: targetEntity || '',
      targetId: targetId ? String(targetId) : '',
      details: String(details || '').slice(0, 200),
      createdAt: new Date().toISOString(),
    };

    const profileId = localStorage.getItem(PROFILE_KEY);

    if (!profileId) {
      base44.entities.ActionLog.create({
        ...entry,
        profileId: null,
        username: 'no profile',
        source: 'unknown',
      }).catch(() => {});
      return;
    }

    fetchProfile(profileId)
      .then((profiles) => profiles[0]?.username || 'unknown')
      .catch(() => 'unknown')
      .then((username) =>
        base44.entities.ActionLog.create({ ...entry, profileId, username, source: 'app' })
      )
      .catch(() => {});
  } catch (e) {
    // Logging must never interfere with the action it is describing.
  }
}