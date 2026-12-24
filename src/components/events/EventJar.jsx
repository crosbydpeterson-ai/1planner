import React from 'react';
import { motion } from 'framer-motion';

/**
 * The community event jar, drawn entirely in CSS: a glass vessel with a liquid
 * fill rising to the current percentage, a gold shimmer on the surface, small
 * rising bubbles and a highlight down the left side of the glass.
 */
export default function EventJar({ percent }) {
  const fill = Math.max(0, Math.min(percent, 100));

  return (
    <div className="relative mx-auto h-56 w-40">
      {/* lid */}
      <div className="absolute -top-1 left-1/2 z-20 h-5 w-24 -translate-x-1/2 rounded-full border border-white/30 bg-white/20 shadow-lg shadow-black/25 backdrop-blur-md" />
      {/* neck */}
      <div className="absolute left-1/2 top-3 z-10 h-5 w-16 -translate-x-1/2 rounded-b-xl border border-t-0 border-white/25 bg-white/10 backdrop-blur-sm" />

      {/* glass body */}
      <div className="absolute inset-x-0 bottom-0 top-6 overflow-hidden rounded-[2rem] border border-white/25 bg-white/10 shadow-[inset_0_0_35px_rgba(255,255,255,0.18)] backdrop-blur-md">
        {/* liquid */}
        <motion.div
          className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-amber-500/85 via-amber-400/70 to-yellow-200/60"
          initial={{ height: 0 }}
          animate={{ height: `${fill}%` }}
          transition={{ duration: 1.4, ease: 'easeOut' }}
        >
          {/* gold shimmer on the surface */}
          <motion.span
            className="absolute inset-x-0 top-0 h-1.5 rounded-full bg-gradient-to-r from-amber-100/20 via-white/80 to-amber-100/20 blur-[1px]"
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          />
          {/* rising bubbles */}
          {fill > 0 && [0, 1, 2, 3].map((i) => (
            <motion.span
              key={i}
              className="absolute rounded-full bg-white/50"
              style={{
                left: `${16 + i * 21}%`,
                bottom: `${10 + i * 7}%`,
                width: 4 + (i % 2) * 3,
                height: 4 + (i % 2) * 3,
              }}
              animate={{ y: [0, -40], opacity: [0, 0.85, 0] }}
              transition={{ duration: 3 + i * 0.6, repeat: Infinity, delay: i * 0.8, ease: 'easeOut' }}
            />
          ))}
        </motion.div>

        {/* highlight down the left side of the glass */}
        <div className="pointer-events-none absolute left-3 top-4 h-[70%] w-2.5 rounded-full bg-gradient-to-b from-white/70 via-white/25 to-transparent" />
        <div className="pointer-events-none absolute left-6 top-6 h-[35%] w-1 rounded-full bg-gradient-to-b from-white/50 to-transparent" />

        {/* percentage, centred in the jar */}
        <div className="absolute inset-0 z-10 flex items-center justify-center">
          <span className="text-2xl font-black text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
            {fill.toFixed(0)}%
          </span>
        </div>
      </div>
    </div>
  );
}