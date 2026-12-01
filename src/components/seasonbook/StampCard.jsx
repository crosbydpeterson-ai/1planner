import React, { useState, useEffect, useMemo } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PETS } from '@/components/quest/PetCatalog';
import { THEMES } from '@/components/quest/ThemeCatalog';
import StampArt from '@/components/seasonbook/StampArt';
import { isPetEquipped, isThemeEquipped, isTitleEquipped } from '@/lib/equipHelpers';
import { claimKeyForStorage, getRewardLane, isRewardClaimed } from '@/lib/seasonStudio';

const EQUIP_LABEL = { pet: 'Equip Pet', theme: 'Equip Theme', title: 'Equip Title' };
const isEquippableType = (t) => t === 'pet' || t === 'theme' || t === 'title';

// Claim identity comes from the shared Season Studio helper, so a reward keeps
// its identity even when tiers are reordered.
export function getRewardClaimKey(seasonId, reward, rewardIndex) {
  return claimKeyForStorage(seasonId, reward, rewardIndex);
}

// Ownership rules:
//   Permanent (pet/theme/title) → check current profile inventory
//   Consumable (coins/food/magic_egg) → check season claim record
export function isRewardOwned(reward, rewardIndex, seasonId, profile, claimedKeys) {
  if (!reward) return false;
  if (reward.type === 'pet') return (profile.unlockedPets || []).includes(reward.value);
  if (reward.type === 'theme') return (profile.unlockedThemes || []).includes(reward.value);
  if (reward.type === 'title') {
    const titleVal = (reward.value || reward.name || '').trim();
    return (profile.unlockedTitles || []).includes(titleVal);
  }
  // Song/playlist rewards grant permanent access — check the unlock inventory.
  if (reward.type === 'song') return (profile.unlockedTrackIds || []).includes(reward.value);
  if (reward.type === 'playlist') return (profile.unlockedPlaylistIds || []).includes(reward.value);
  return isRewardClaimed(claimedKeys, seasonId, reward, rewardIndex);
}

export default function StampCard({ reward, rewardIndex, isOwned, petCache, themeCache, trackCache, playlistCache, profile, onEquip, equipping, equippingKey }) {
  const [imgError, setImgError] = useState(false);
  // Track rule: the reward's own lane, falling back to the original alternating
  // Free (0,2,4…) / Plus (1,3,5…) positions for seasons written before lanes.
  const isPlus = getRewardLane(reward, rewardIndex) === 'plus';

  const myKey = `${reward.type}:${rewardIndex}`;
  const isThisEquipping = equippingKey === myKey;

  // Equipped status uses the shared helpers so it matches the Collection page,
  // including standalone-theme precedence over pet themes.
  const isEquipped =
    reward.type === 'pet' ? isPetEquipped(profile, reward.value)
    : reward.type === 'theme' ? isThemeEquipped(profile, reward.value)
    : reward.type === 'title' ? isTitleEquipped(profile, (reward.value || reward.name || '').trim())
    : false;

  const petDisplay = useMemo(() => {
    if (reward.type !== 'pet' || !reward.value) return null;
    const val = String(reward.value);
    if (val.startsWith('custom_')) {
      const pet = petCache[val.replace('custom_', '')];
      if (pet) return { name: pet.name, image: pet.imageUrl, emoji: pet.emoji, theme: pet.theme };
    }
    const builtIn = PETS.find((p) => p.id === val);
    return builtIn ? { name: builtIn.name, image: null, emoji: builtIn.emoji, theme: builtIn.theme } : null;
  }, [reward, petCache]);

  const themeDisplay = useMemo(() => {
    if (reward.type !== 'theme' || !reward.value) return null;
    const val = String(reward.value);
    if (val.startsWith('custom_')) {
      const t = themeCache[val.replace('custom_', '')];
      if (t) return { name: t.name, primary: t.primaryColor, secondary: t.secondaryColor, accent: t.accentColor, bg: t.bgColor };
    }
    const b = THEMES.find((t) => t.id === val);
    return b ? { name: b.name, ...b.colors } : null;
  }, [reward, themeCache]);

  const trackDisplay = useMemo(() => {
    if (reward.type !== 'song' || !reward.value) return null;
    const t = trackCache?.[reward.value];
    return t ? { name: t.title, coverUri: t.coverImageUri } : null;
  }, [reward, trackCache]);

  const playlistDisplay = useMemo(() => {
    if (reward.type !== 'playlist' || !reward.value) return null;
    const p = playlistCache?.[reward.value];
    return p ? { name: p.name, coverUri: p.coverImageUri } : null;
  }, [reward, playlistCache]);

  useEffect(() => { setImgError(false); }, [petDisplay?.image, trackDisplay?.coverUri, playlistDisplay?.coverUri]);

  // A custom pet/theme whose underlying record no longer exists can't be equipped.
  // A broken image URL alone does NOT block equipping — only a missing record.
  const assetMissing = isOwned && isEquippableType(reward.type) &&
    ((reward.type === 'pet' && !petDisplay) || (reward.type === 'theme' && !themeDisplay));
  // Show the equip area for any owned pet/theme/title; the area branches into
  // Asset-missing / Equipped / Equip button.
  const showEquipArea = isOwned && isEquippableType(reward.type);

  const displayName = isOwned ? (petDisplay?.name || themeDisplay?.name || trackDisplay?.name || playlistDisplay?.name || reward.name || reward.value || 'Reward') : '???';
  const ariaLabel = isOwned ? displayName : `Uncollected ${reward.type === 'magic_egg' ? 'egg' : reward.type} reward`;
  const lanePill = isPlus ? 'bg-fuchsia-500/20 text-fuchsia-700' : 'bg-sky-500/15 text-sky-700';

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn(
        'relative rounded-2xl border p-3 shadow-md backdrop-blur-xl transition-all',
        isPlus
          ? 'border-fuchsia-300/50 bg-gradient-to-b from-fuchsia-500/20 to-purple-500/15'
          : 'border-sky-300/50 bg-gradient-to-b from-sky-400/20 to-indigo-500/15',
        isEquipped && 'ring-2 ring-emerald-400/60'
      )}
    >
      {isOwned && (
        <div className="absolute -top-2 -right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-500 shadow">
          <Check className="h-4 w-4 text-white" strokeWidth={4} />
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-500">#{String(rewardIndex + 1).padStart(3, '0')}</span>
        <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide', isOwned ? lanePill : 'bg-white/40 text-slate-500')}>
          {isOwned ? (isPlus ? 'Plus' : 'Free') : 'Not collected'}
        </span>
      </div>

      <div className="mt-2 aspect-[16/10] w-full overflow-hidden rounded-xl bg-white/40">
        <StampArt reward={reward} isOwned={isOwned} petDisplay={petDisplay} themeDisplay={themeDisplay} trackDisplay={trackDisplay} playlistDisplay={playlistDisplay} imgError={imgError} onImgError={() => setImgError(true)} />
      </div>

      <div className="mt-2 text-center text-sm font-semibold leading-tight text-slate-800 line-clamp-1 min-h-[20px]" aria-hidden="true">
        {displayName}
      </div>

      {showEquipArea && (
        <div className="mt-2 flex justify-center">
          {assetMissing ? (
            <span className="rounded-xl bg-white/40 px-3 py-1 text-[11px] font-semibold text-slate-500">Asset missing</span>
          ) : isEquipped ? (
            <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-700">
              <Check className="w-3 h-3" strokeWidth={4} /> Equipped
            </span>
          ) : (
            <button
              type="button"
              disabled={equipping}
              onClick={() => onEquip?.(reward, rewardIndex)}
              className={cn(
                'inline-flex min-h-[32px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition-colors',
                isThisEquipping
                  ? 'bg-indigo-400 cursor-wait'
                  : 'bg-indigo-600 hover:bg-indigo-700',
                equipping && !isThisEquipping && 'opacity-50 cursor-not-allowed hover:bg-indigo-600'
              )}
            >
              {isThisEquipping ? (
                <>
                  <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Equipping…
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3" /> {EQUIP_LABEL[reward.type]}
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}