import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import EventJar from './EventJar';

/**
 * The jar, the team XP total and the gradient progress bar for the community event.
 */
export default function EventProgressCard({ currentXP, goal, percent }) {
  const remaining = Math.max(0, goal - currentXP);
  const isEmpty = currentXP === 0;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-7">
      <EventJar percent={percent} />

      <div className="mt-6 flex items-end justify-center gap-2">
        <span className="text-4xl font-black leading-none text-slate-900">{currentXP.toLocaleString()}</span>
        <span className="pb-1 text-sm font-medium text-slate-500">/ {goal.toLocaleString()} XP</span>
      </div>

      <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-purple-400 via-fuchsia-400 to-amber-300 shadow-lg shadow-fuchsia-500/20"
          initial={{ width: 0 }}
          animate={{ width: `${percent}%` }}
          transition={{ duration: 1.4, ease: 'easeOut' }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-sm">
        <span className="text-slate-500">Filled {percent.toFixed(1)}%</span>
        <span className="text-slate-500">{remaining.toLocaleString()} XP remaining</span>
      </div>

      <div className="mt-6 text-center">
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-slate-600">
          {isEmpty
            ? 'Nobody has filled the jar yet. Finish a quest to drop in the first XP.'
            : 'Every tier that unlocks pays everyone who helped.'}
        </p>
        {isEmpty && (
          <Button
            asChild
            className="mt-4 min-h-11 rounded-xl border border-slate-200 bg-white/70 px-5 text-sm font-semibold text-slate-900 shadow-lg shadow-black/20 backdrop-blur-md hover:bg-white/70"
          >
            <Link to={createPageUrl('Assignments')}>
              Go to Quests
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}