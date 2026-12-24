import React from 'react';
import { Check, Coins, Gift, Loader2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const REWARD_ICONS = { coins: Coins, xp: Zap };

/**
 * The event's reward tiers as milestone cards: a stacked column with a
 * connecting line on phones, a row on wider screens.
 */
export default function EventTierTrack({ tiers, currentXP, claimedIndexes, claiming, onClaim, canClaim }) {
  if (!tiers.length) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
      <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Reward Tiers</h2>

      <div className="mt-4 flex flex-col sm:flex-row sm:gap-3">
        {tiers.map((tier, i) => {
          const unlocked = currentXP >= tier.xpThreshold;
          const claimed = claimedIndexes.includes(i);
          const toGo = Math.max(0, tier.xpThreshold - currentXP);
          const RewardIcon = REWARD_ICONS[tier.rewardType] || Gift;

          return (
            <React.Fragment key={i}>
              {i > 0 && <span className="ml-[38px] h-4 w-px bg-white/20 sm:hidden" />}
              <div
                className={cn(
                  'flex-1 rounded-2xl border p-4 backdrop-blur-md transition-colors',
                  unlocked
                    ? 'border-amber-200 bg-amber-100 shadow-lg shadow-amber-500/10'
                    : 'border-slate-200 bg-white/40 opacity-60'
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-sm font-bold',
                      unlocked
                        ? 'border-amber-200 bg-amber-100 text-amber-700'
                        : 'border-slate-200 bg-white/70 text-slate-600'
                    )}
                  >
                    {tier.xpThreshold.toLocaleString()}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <RewardIcon className={cn('h-4 w-4 shrink-0', unlocked ? 'text-amber-700' : 'text-slate-500')} />
                      <span className="truncate">{tier.rewardName}</span>
                    </p>
                    <span
                      className={cn(
                        'mt-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm font-medium',
                        unlocked
                          ? 'border-amber-200 bg-amber-100 text-amber-700'
                          : 'border-slate-200 bg-white/70 text-slate-600'
                      )}
                    >
                      {unlocked ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          {claimed ? 'Claimed' : 'Unlocked'}
                        </>
                      ) : (
                        `${toGo.toLocaleString()} XP to go`
                      )}
                    </span>
                  </div>
                </div>

                {unlocked && !claimed && canClaim && (
                  <Button
                    size="sm"
                    onClick={() => onClaim(i)}
                    disabled={claiming === i}
                    className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 bg-white/70 text-sm font-semibold text-slate-900 backdrop-blur-md hover:bg-white/70"
                  >
                    {claiming === i ? <Loader2 className="h-4 w-4 animate-spin" /> : (<><Gift className="h-4 w-4" /> Claim</>)}
                  </Button>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
}