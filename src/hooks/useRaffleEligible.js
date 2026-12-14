import { useEffect, useMemo, useState } from 'react';
import { getProfilesByIds } from '@/lib/raffleData';
import { buildEntries, resolveEligibleProfiles } from '@/lib/raffleLogic';

/**
 * Who is eligible for a raffle, without depending on the bulk profile list.
 *
 * The "specific students" scope names exact profile ids, so any id the loaded
 * list does not already contain is read from the database directly. A list that
 * is still loading, capped, or failed to load can therefore never make a raffle
 * with hand-picked students look as though nobody is eligible.
 */
export default function useRaffleEligible(profiles, eligibility) {
  const [fetched, setFetched] = useState([]);
  const [resolving, setResolving] = useState(false);

  const selectedIds = eligibility?.scope === 'profiles' ? eligibility.profileIds || [] : [];
  const selectedKey = selectedIds.join(',');

  useEffect(() => {
    const known = new Set((profiles || []).map((p) => p.id));
    const missing = selectedIds.filter((id) => !known.has(id));
    if (missing.length === 0) {
      setFetched([]);
      setResolving(false);
      return;
    }

    let alive = true;
    setResolving(true);
    getProfilesByIds(missing)
      .then((rows) => {
        if (alive) setFetched(rows);
      })
      .catch((e) => console.error('Could not read the selected students', e))
      .finally(() => {
        if (alive) setResolving(false);
      });

    return () => {
      alive = false;
    };
    // selectedKey covers the ids; profiles covers the list becoming available.
  }, [selectedKey, profiles]);

  const merged = useMemo(() => {
    const byId = new Map();
    [...(profiles || []), ...fetched].forEach((p) => {
      if (p?.id) byId.set(p.id, p);
    });
    return [...byId.values()];
  }, [profiles, fetched]);

  const eligible = useMemo(
    // resolveEligibleProfiles answers with the whole picture; the entry list is
    // built from its `eligible` array (passing the object gave an empty list).
    () => buildEntries(resolveEligibleProfiles(merged, eligibility || {}).eligible),
    [merged, eligibility]
  );

  return { eligible, resolving };
}