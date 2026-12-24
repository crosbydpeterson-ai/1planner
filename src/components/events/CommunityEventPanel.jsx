import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { callFunction } from '@/lib/session';
import { logAction } from '@/lib/actionLog';
import { toast } from 'sonner';
import { CalendarRange, Clock, Loader2, Sparkles, Target } from 'lucide-react';
import EventProgressCard from './EventProgressCard';
import EventTierTrack from './EventTierTrack';

const CHIP = 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/10 px-3 py-1.5 text-sm text-slate-600 backdrop-blur-md';

const formatShortDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const daysUntil = (endDate) => {
  if (!endDate) return null;
  const end = new Date(endDate);
  if (Number.isNaN(end.getTime())) return null;
  return Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86400000));
};

/**
 * The community event page body: hero, jar progress and reward tiers, all read
 * from the active GlobalEvent record.
 */
export default function CommunityEventPanel({ profile }) {
  const [event, setEvent] = useState(null);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(null);

  useEffect(() => {
    loadEvent();
  }, [profile?.id]);

  useEffect(() => {
    if (!event?.id) return;
    const unsub = base44.entities.GlobalEvent.subscribe((evt) => {
      if (evt.type === 'update' && evt.id === event.id) {
        setEvent(prev => ({ ...prev, ...evt.data }));
      }
    });
    return unsub;
  }, [event?.id]);

  const loadEvent = async () => {
    try {
      const events = await base44.entities.GlobalEvent.filter({ isActive: true });
      if (events.length > 0) {
        setEvent(events[0]);
        if (profile?.id) {
          const userClaims = await base44.entities.GlobalEventClaim.filter({
            eventId: events[0].id,
            userProfileId: profile.id,
          });
          setClaims(userClaims);
        }
      }
    } catch (e) {
      console.error('Error loading global event:', e);
    }
    setLoading(false);
  };

  const handleClaim = async (tierIndex) => {
    if (!event || !profile) return;
    setClaiming(tierIndex);
    try {
      const { data } = await callFunction('claimGlobalEventReward', {
        eventId: event.id,
        tierIndex,
        userProfileId: profile.id,
      });
      if (data.success) {
        logAction({
          actionType: 'event_reward_claim',
          targetEntity: 'GlobalEvent',
          targetId: event.id,
          details: `Claimed tier ${tierIndex + 1}: ${data.rewardDescription || 'event reward'}`,
        });
        setClaims(prev => [...prev, { eventId: event.id, userProfileId: profile.id, tierIndex }]);
        toast.success(`🎉 Claimed: ${data.rewardDescription}!`);
      }
    } catch (e) {
      const msg = e?.response?.data?.error || 'Failed to claim';
      toast.error(msg);
    }
    setClaiming(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </div>
    );
  }
  if (!event) return null;

  const currentXP = event.currentGlobalXP || 0;
  const goal = event.totalXPGoal || 0;
  const percent = goal > 0 ? Math.min((currentXP / goal) * 100, 100) : 0;
  const claimedIndexes = claims.map(c => c.tierIndex);

  const start = formatShortDate(event.startDate);
  const end = formatShortDate(event.endDate);
  const dateRange = start && end ? `${start} - ${end}` : start || end;
  const days = daysUntil(event.endDate);
  const daysLabel = days === null ? null : days === 0 ? 'Event ended' : days === 1 ? '1 day left' : `${days} days left`;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
        <div className="flex items-center gap-2 text-slate-500">
          <Sparkles className="h-4 w-4 text-amber-300" />
          <span className="text-sm font-semibold uppercase tracking-[0.18em]">Community Event</span>
        </div>

        <h1 className="mt-2 text-3xl font-black leading-tight text-slate-900 sm:text-4xl">{event.name}</h1>

        {event.description && (
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-600 sm:text-base">{event.description}</p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {dateRange && (
            <span className={CHIP}>
              <CalendarRange className="h-4 w-4 text-slate-500" />
              {dateRange}
            </span>
          )}
          {daysLabel && (
            <span className={CHIP}>
              <Clock className="h-4 w-4 text-slate-500" />
              {daysLabel}
            </span>
          )}
          {goal > 0 && (
            <span className={CHIP}>
              <Target className="h-4 w-4 text-slate-500" />
              Team goal
              <span className="font-semibold text-slate-900">{goal.toLocaleString()} XP</span>
            </span>
          )}
        </div>
      </section>

      <EventProgressCard currentXP={currentXP} goal={goal} percent={percent} />

      <EventTierTrack
        tiers={event.tiers || []}
        currentXP={currentXP}
        claimedIndexes={claimedIndexes}
        claiming={claiming}
        onClaim={handleClaim}
        canClaim={!!profile}
      />
    </div>
  );
}