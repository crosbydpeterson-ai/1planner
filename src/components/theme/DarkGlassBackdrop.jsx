import React from 'react';

/**
 * The dark purple gradient with soft bokeh orbs used behind the dark screens.
 * Sits behind the page content and never takes taps.
 */
export default function DarkGlassBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-purple-950 to-slate-950" />
      <div className="absolute -left-24 -top-28 h-[26rem] w-[26rem] rounded-full bg-purple-500/25 blur-3xl" />
      <div className="absolute -right-24 top-1/3 h-[22rem] w-[22rem] rounded-full bg-fuchsia-500/20 blur-3xl" />
      <div className="absolute -bottom-28 left-1/4 h-[24rem] w-[24rem] rounded-full bg-indigo-500/25 blur-3xl" />
      <div className="absolute left-1/2 top-1/2 h-[18rem] w-[18rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-400/10 blur-3xl" />
    </div>
  );
}