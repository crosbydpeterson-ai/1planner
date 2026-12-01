import React from 'react';
import { cn } from '@/lib/utils';
import { getSeasonEmoji } from '@/components/seasonbook/seasonIcons';

export default function SeasonSelector({ seasons, selectedId, onSelect }) {
  return (
    <div className="w-full overflow-x-auto scrollbar-hide rounded-2xl border border-white/20 bg-white/20 p-1.5 backdrop-blur-xl">
      <div className="flex gap-1.5 min-w-max md:min-w-0">
        {seasons.map((s) => {
          const selected = s.id === selectedId;
          return (
            <button
              key={s.id}
              onClick={() => onSelect(s.id)}
              aria-pressed={selected}
              className={cn(
                'flex-1 min-w-[170px] flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors',
                selected
                  ? 'bg-white/60 text-slate-800 shadow-sm'
                  : 'text-slate-500 hover:bg-white/30 hover:text-slate-700'
              )}
            >
              <span className="text-base" aria-hidden="true">{getSeasonEmoji(s.name)}</span>
              <span className="max-w-[260px] truncate">{s.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}