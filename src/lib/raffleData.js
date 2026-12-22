import { base44 } from '@/api/base44Client';
import { safeRead } from '@/lib/dataCache';
import { DELIVERY, RAFFLE_STATUS, resultRecordFor } from '@/lib/raffleLogic';
import { logAction } from '@/lib/actionLog';

/**
 * Database access for raffles. Reads that an admin needs to be *current* (pause
 * state, saved results) are never cached; the student card uses the shared
 * short-lived cache because it only reads.
 */

const STATUS_VISIBLE_TO_STUDENTS = [RAFFLE_STATUS.READY, RAFFLE_STATUS.DRAWING, RAFFLE_STATUS.COMPLETED];

/**
 * A read with options comes back as a page ({ items, has_more }); without
 * options it is already an array. Raffle reads are small and unpaginated by
 * design, so normalising here keeps every caller working with a plain list.
 */
const asArray = (result) => (Array.isArray(result) ? result : result?.items || []);

export async function listRaffles() {
  return asArray(await base44.entities.Raffle.list({ sort: '-created_date', limit: 50 }));
}

export async function getRaffle(id) {
  const rows = await base44.entities.Raffle.filter({ id });
  return rows[0] || null;
}

export async function listResults(raffleId) {
  return asArray(await base44.entities.RaffleResult.filter({ raffleId }, { sort: 'seq', limit: 500 }));
}

export async function listProfiles() {
  // Read the roster exactly the way the admin Users tab does — a positional
  // sort, not an options object — because that is the call that reliably
  // returns every profile. Retried once, like the Users tab, so a single
  // failed read cannot leave eligibility with no students at all.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return asArray(await base44.entities.UserProfile.list('-created_date'));
    } catch (e) {
      if (attempt === 1) {
        console.error('Could not load profiles for eligibility', e);
        return [];
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return [];
}

/**
 * Read specific profiles by id. Used to resolve a raffle's hand-picked
 * students even when the bulk roster is still loading or incomplete. Falls back
 * to one read per id, so an unsupported or empty $in lookup can never leave a
 * raffle's chosen students unresolved.
 */
export async function getProfilesByIds(ids) {
  const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
  if (list.length === 0) return [];

  try {
    const rows = asArray(await base44.entities.UserProfile.filter({ id: { $in: list } }));
    if (rows.length > 0) return rows;
  } catch (e) {
    console.warn('Profile $in lookup failed — reading each id directly', e);
  }

  const settled = await Promise.all(
    list.map((id) =>
      base44.entities.UserProfile.filter({ id })
        .then((rows) => asArray(rows)[0] || null)
        .catch((e) => {
          console.error('Could not read profile', id, e);
          return null;
        })
    )
  );
  return settled.filter(Boolean);
}

export async function createRaffle(payload) {
  const raffle = await base44.entities.Raffle.create(payload);
  logAction({
    actionType: 'raffle_entry',
    targetEntity: 'Raffle',
    targetId: raffle.id,
    details: `Created raffle "${raffle.title || payload?.title || ''}"`,
  });
  return raffle;
}

export async function updateRaffle(id, patch) {
  return base44.entities.Raffle.update(id, patch);
}

export async function deleteRaffle(id) {
  return base44.entities.Raffle.delete(id);
}

/**
 * Freeze the entry list and the draw order, and mark the raffle ready. Only
 * ever called while the raffle is a draft — later profile changes cannot alter
 * a locked raffle.
 */
export async function lockRaffle({ raffle, participants, plan, seed, actor }) {
  const updated = await base44.entities.Raffle.update(raffle.id, {
    participants,
    plan,
    seed,
    status: RAFFLE_STATUS.READY,
    frozenAt: new Date().toISOString(),
    frozenBy: actor || 'admin',
  });
  logAction({
    actionType: 'raffle_lock',
    targetEntity: 'Raffle',
    targetId: raffle.id,
    details: `Locked ${participants.length} entries and ${plan.length} draw positions for "${raffle.title}"`,
  });
  return updated;
}

/**
 * Save the winner/prize records for the given plan entries. The result and the
 * prize are stored first; delivery happens afterwards as its own step.
 */
export async function savePlannedResults(raffle, entries) {
  if (!entries.length) return [];
  const records = entries.map((entry) => resultRecordFor(raffle, entry));
  const saved = await base44.entities.RaffleResult.bulkCreate(records);
  logAction({
    actionType: 'raffle_draw',
    targetEntity: 'Raffle',
    targetId: raffle.id,
    details: `Drew ${entries.length} winner(s) for "${raffle.title}"`,
  });
  return saved;
}

export async function updateResult(id, patch) {
  return base44.entities.RaffleResult.update(id, patch);
}

export async function getResult(id) {
  const rows = await base44.entities.RaffleResult.filter({ id });
  return rows[0] || null;
}

export async function getRedeemCode(id) {
  const rows = await base44.entities.RedeemCode.filter({ id });
  return rows[0] || null;
}

/** Pause or resume. The reason is stored with the flag so a resume has context. */
export async function setRafflePaused(raffleId, { paused, reason = '', automatic = false, actor = 'admin' }) {
  return base44.entities.Raffle.update(raffleId, {
    paused,
    pauseReason: paused ? reason : '',
    pauseIsAutomatic: paused ? automatic : false,
    pausedAt: paused ? new Date().toISOString() : null,
    pausedBy: paused ? actor : '',
  });
}

export async function markRaffleStatus(raffleId, status, patch = {}) {
  return base44.entities.Raffle.update(raffleId, { status, ...patch });
}

/**
 * A fresh look at everything the draw console needs. Deliberately uncached:
 * two admins on two devices must both see what is actually saved.
 */
export async function loadRaffleState(raffleId) {
  const [raffle, results] = await Promise.all([getRaffle(raffleId), listResults(raffleId)]);
  return { raffle, results };
}

/**
 * Student-facing read: published raffles plus this student's saved results.
 * Cached briefly and deduplicated, since every student opening the Rewards page
 * would otherwise trigger the same pair of reads.
 */
export async function loadStudentRaffles(profileId) {
  const raffles = await safeRead(
    'raffles:published',
    () =>
      base44.entities
        .Raffle.filter({ status: { $in: STATUS_VISIBLE_TO_STUDENTS } }, { sort: '-created_date', limit: 20 })
        .then(asArray),
    { ttl: 15000 }
  );
  const results = profileId
    ? await safeRead(
        `raffleResults:${profileId}`,
        () =>
          base44.entities.RaffleResult.filter(
            { profileId },
            { sort: '-created_date', limit: 100 }
          ).then(asArray),
        { ttl: 15000 }
      )
    : [];
  return { raffles, results };
}

export { DELIVERY };