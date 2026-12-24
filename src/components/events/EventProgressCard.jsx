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
    <section className="rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
      <EventJar percent={percent} />

      <div className="mt-6 flex items-end justify-center gap-2">
        <span className="text-4xl font-black leading-none text-slate-900">{currentXP.toLocaleString()}</span>
        <span className="pb-1 text-sm font-medium text-slate-500">/ {goal.toLocaleString()} XP</span>
      </div>

      <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-200 shadow-lg shadow-amber-500/20"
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
            className="mt-4 min-h-11 rounded-xl border border-amber-300/30 bg-amber-400/20 px-5 text-sm font-semibold text-amber-200 backdrop-blur-md hover:bg-amber-400/30"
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