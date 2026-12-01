import React from 'react';
import { format } from 'date-fns';
import StampCard, { isRewardOwned } from '@/components/seasonbook/StampCard';
import { getSeasonEmoji } from '@/components/seasonbook/seasonIcons';
import { parseSeasonDate, getSeasonStatus } from '@/lib/seasonUtils';

const STATUS_TEXT = { current: 'Current season', upcoming: 'Upcoming season', ended: 'Ended season' };

export default function SeasonPanel({ season, now, profile, claimedKeys, collectedCount, petCache, themeCache, trackCache, playlistCache, onEquip, equipping, equippingKey }) {
  const rewards = season.rewards || [];
  const status = getSeasonStatus(season, now);

  return (
    <div className="rounded-2xl border border-white/20 bg-white/20 p-4 shadow-lg backdrop-blur-xl md:p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 text-4xl md:text-5xl" aria-hidden="true">{getSeasonEmoji(season.name)}</span>
          <div className="min-w-0">
            <h2 className="break-words text-xl font-bold text-slate-800 md:text-2xl">{season.name}</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {format(parseSeasonDate(season.startDate), 'MMMM')} • {STATUS_TEXT[status] || 'Ended season'}
            </p>
          </div>
        </div>
        <div className="shrink-0 self-start whitespace-nowrap rounded-xl border border-white/30 bg-white/40 px-4 py-2 text-sm text-slate-600">
          <span className="font-bold text-slate-800">{collectedCount} of {rewards.length}</span> collected
        </div>
      </div>

      {rewards.length === 0 ? (
        <p className="py-16 text-center text-sm text-slate-500">No rewards in this season yet.</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4 md:gap-5">
          {rewards.map((reward, index) => (
            <StampCard
              key={`${season.id}-${index}-${reward.type}-${reward.value || reward.name}`}
              reward={reward}
              rewardIndex={index}
              isOwned={isRewardOwned(reward, index, season.id, profile, claimedKeys)}
              petCache={petCache}
              themeCache={themeCache}
              trackCache={trackCache}
              playlistCache={playlistCache}
              profile={profile}
              onEquip={onEquip}
              equipping={equipping}
              equippingKey={equippingKey}
            />
          ))}
        </div>
      )}

      <p className="mt-5 text-center text-xs text-slate-500">
        Collected rewards stay yours after a season ends.
      </p>
    </div>
  );
}