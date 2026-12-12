import React from 'react';

// One glass panel per row of the music library, so the page reads like the
// Season Book: a light card holding its own heading and its cards.
export default function MusicSection({ icon: Icon, title, action, children }) {
  return (
    <section className="rounded-2xl border border-white/20 bg-white/20 p-4 shadow-lg backdrop-blur-xl md:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-5 w-5 text-indigo-500" />}
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}