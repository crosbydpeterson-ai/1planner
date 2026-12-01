import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Check, Lock, Sparkles, Star, Gift } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { PETS } from '@/components/quest/PetCatalog';
import { getSeasonRewardLanes, isRewardClaimed } from '@/lib/seasonStudio';

const REWARD_TYPE_ICONS = {
  pet: '🐾',
  theme: '🎨',
  title: '🏆',
  coins: '🪙',
  magic_egg: '🥚',
  food: '🍽️',
  song: '🎵',
  playlist: '🎶'
};

function RewardCard({ reward, index, tier, userXp, claimedRewards, onClaim, petCache, hasPlus, previewOnly }) {
  const claimIndex = typeof reward.seasonRewardIndex === 'number' ? reward.seasonRewardIndex : index;
  const isUnlocked = userXp >= reward.xpRequired;
  // Identity comes from the shared helper: stable reward ids first, with the
  // legacy index-based keys still recognised.
  const isClaimed = isRewardClaimed(claimedRewards, reward.seasonId, reward, claimIndex);
  const isPlusCard = tier === 'plus';
  const canUse = !isPlusCard || hasPlus;

  const petDisplay = useMemo(() => {
    if (reward.type !== 'pet' || !reward.value) return null;
    const val = String(reward.value);
    if (val.startsWith('custom_')) {
      const pet = petCache[val.replace('custom_', '')];
      if (pet) return { name: pet.name, image: pet.imageUrl, emoji: pet.emoji };
    }
    const builtIn = PETS.find((p) => p.id === val);
    if (builtIn) return { name: builtIn.name, image: null, emoji: builtIn.emoji };
    return null;
  }, [reward, petCache]);

  const displayName = petDisplay?.name || reward.name || reward.value || 'Reward';

  return (
    <div className="min-w-[148px] md:min-w-[172px] snap-start">
      <div className={cn(
        'relative rounded-2xl border p-3 shadow-md backdrop-blur-xl transition-all',
        isPlusCard
          ? 'border-fuchsia-300/50 bg-gradient-to-b from-fuchsia-500/20 to-purple-500/15'
          : 'border-sky-300/50 bg-gradient-to-b from-sky-400/20 to-indigo-500/15',
        !canUse && 'opacity-70',
        isClaimed && 'ring-2 ring-emerald-400/60'
      )}>
        <div className="flex min-h-[176px] flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="rounded-full bg-white/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-700">
              {reward.xpRequired} XP
            </div>
            <div className="rounded-full bg-white/50 p-1.5 text-slate-600">
              {isClaimed ? <Check className="w-4 h-4" /> : !canUse ? <Lock className="w-4 h-4" /> : isUnlocked ? <Gift className="w-4 h-4" /> : <Star className="w-4 h-4" />}
            </div>
          </div>

          <div className="flex flex-col items-center justify-center text-center gap-3 py-3">
            {petDisplay?.image ? (
              <img src={petDisplay.image} alt={displayName} className="w-20 h-20 rounded-2xl object-cover border-2 border-white/70 shadow-lg" />
            ) : (
              <div className="text-6xl drop-shadow-md">{petDisplay?.emoji || REWARD_TYPE_ICONS[reward.type] || '🎁'}</div>
            )}
            <div>
              <div className="text-sm font-semibold leading-tight text-slate-800">{displayName}</div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">{isPlusCard ? '1Pass Plus' : 'Free Track'}</div>
            </div>
          </div>

          <div>
            {previewOnly ? (
              <div className="w-full rounded-xl border border-dashed border-slate-300 bg-white/30 px-3 py-2 text-center text-[11px] font-semibold uppercase text-slate-500">
                Preview only
              </div>
            ) : isClaimed ? (
              <div className="w-full rounded-xl bg-emerald-500 px-3 py-2 text-center text-xs font-semibold uppercase text-white shadow-sm">
                Claimed
              </div>
            ) : isUnlocked && canUse ? (
              <Button
                onClick={() => onClaim?.(reward, claimIndex)}
                className="w-full rounded-xl bg-indigo-600 font-semibold hover:bg-indigo-700"
              >
                Claim
              </Button>
            ) : (
              <div className="w-full rounded-xl bg-white/40 px-3 py-2 text-center text-[11px] font-semibold uppercase text-slate-500">
                {!canUse ? 'Admin Gift' : `${Math.max(reward.xpRequired - userXp, 0)} XP Left`}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-center">
        <div className="rounded-full border border-white/40 bg-white/40 px-3 py-1 text-sm font-bold text-slate-700">
          {index + 1}
        </div>
      </div>
    </div>
  );
}

function RewardLane({ title, subtitle, rewards, tier, userXp, claimedRewards, onClaim, petCache, hasPlus, previewOnly }) {
  return (
    <div className="rounded-2xl border border-white/20 bg-white/20 p-4 shadow-lg backdrop-blur-xl md:p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-800">{title}</h3>
            <span className={cn(
              'rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
              tier === 'plus' ? 'bg-fuchsia-500/20 text-fuchsia-700' : 'bg-indigo-500/15 text-indigo-700'
            )}>
              {tier === 'plus' ? 'Plus' : 'Free'}
            </span>
          </div>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {tier === 'plus' && (
          <div className={cn(
            'rounded-xl px-3 py-1.5 text-center',
            hasPlus ? 'bg-emerald-500/20 text-emerald-700' : 'bg-white/40 text-slate-500'
          )}>
            <div className="text-[10px] font-semibold uppercase tracking-wide">1Pass Plus</div>
            <div className="text-xs font-bold uppercase">{hasPlus ? 'Gifted' : 'Locked'}</div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex gap-4 min-w-max">
          {rewards.map((reward, index) => (
            <motion.div
              key={`${tier}-${index}-${reward.type}-${reward.value || reward.name}`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
            >
              <RewardCard
                reward={reward}
                index={index}
                tier={tier}
                userXp={userXp}
                claimedRewards={claimedRewards}
                onClaim={onClaim}
                petCache={petCache}
                hasPlus={hasPlus}
                previewOnly={previewOnly}
              />
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function SeasonRewards({ season, userXp, claimedRewards = [], onClaim, hasPlus = false, previewOnly = false }) {
  const [petCache, setPetCache] = useState({});

  useEffect(() => {
    if (!season?.rewards) return;
    const customIds = season.rewards
      .filter((reward) => reward.type === 'pet' && String(reward.value || '').startsWith('custom_'))
      .map((reward) => String(reward.value).replace('custom_', ''));

    if (customIds.length === 0) return;

    (async () => {
      const pets = await base44.entities.CustomPet.list();
      const map = {};
      pets.forEach((pet) => {
        map[pet.id] = pet;
      });
      setPetCache(map);
    })();
  }, [season]);

  if (!season) return null;

  const normalizedRewards = (season.rewards || []).map((reward, index) => ({
    ...reward,
    seasonId: season.id,
    seasonRewardIndex: index
  }));

  // Track membership comes from each reward's own lane; seasons written before
  // lanes existed still alternate Free (even index) and Plus (odd index).
  const lanes = getSeasonRewardLanes({ rewards: normalizedRewards });
  const freeRewards = lanes.free.map((entry) => entry.reward);
  const plusRewards = lanes.plus.map((entry) => entry.reward);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/20 bg-white/20 px-4 py-4 shadow-lg backdrop-blur-xl md:px-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-indigo-500 p-2.5 text-white shadow-md">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-800">1Pass Rewards</div>
            <div className="text-xs text-slate-500">Free lane plus the admin gifted 1Pass Plus lane</div>
          </div>
        </div>
        <div className="rounded-xl border border-white/30 bg-white/40 px-4 py-2 text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Current XP</div>
          <div className="text-base font-bold text-slate-800">{userXp}</div>
        </div>
      </div>

      {plusRewards.length > 0 && (
        <RewardLane
          title="1Pass Plus"
          subtitle="Admin gifted premium rewards"
          rewards={plusRewards}
          tier="plus"
          previewOnly={previewOnly}
          userXp={userXp}
          claimedRewards={claimedRewards}
          onClaim={onClaim}
          petCache={petCache}
          hasPlus={hasPlus}
        />
      )}

      <RewardLane
        title="1Pass"
        subtitle="Free rewards track"
        rewards={freeRewards}
        tier="free"
        previewOnly={previewOnly}
        userXp={userXp}
        claimedRewards={claimedRewards}
        onClaim={onClaim}
        petCache={petCache}
        hasPlus={hasPlus}
      />
    </div>
  );
}