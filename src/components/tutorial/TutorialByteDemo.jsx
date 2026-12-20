import React, { useState } from 'react';
import { BYTE_IMAGE } from './tutorialSteps';

/** Pre-written answers only — no agent, no model call, no credits. */
const CHIPS = [
  {
    q: 'What are quests?',
    a: 'Quests are the assignments your teachers add. Open the Quests tab, finish one, and you earn XP and Quest Coins.',
  },
  {
    q: 'How do I get coins?',
    a: 'Finish quests, claim your daily reward and win raffles. Quest Coins get spent in the Shop.',
  },
  {
    q: "Where's my pet?",
    a: 'Your pet lives on Home and in your Collection. Equip a different pet and your whole color theme changes with it.',
  },
];

export default function TutorialByteDemo() {
  const [picked, setPicked] = useState(null);

  return (
    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/80 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-sky-700">Try asking Byte</p>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-600 bg-white border border-sky-200 rounded-full px-2 py-0.5 whitespace-nowrap">
          Demo, no AI used
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {CHIPS.map((chip) => (
          <button
            key={chip.q}
            type="button"
            onClick={() => setPicked(chip)}
            className={`text-xs rounded-full px-2.5 py-1 border transition-colors ${
              picked?.q === chip.q
                ? 'bg-sky-500 border-sky-500 text-white'
                : 'bg-white border-sky-200 text-sky-700 hover:bg-sky-100'
            }`}
          >
            {chip.q}
          </button>
        ))}
      </div>

      {picked && (
        <div className="mt-2 flex items-start gap-2">
          <img src={BYTE_IMAGE} alt="Byte" className="w-6 h-6 rounded-full border border-sky-200 shrink-0" />
          <p className="text-xs text-slate-600 leading-relaxed bg-white rounded-lg px-2.5 py-2 border border-sky-100">
            {picked.a}
          </p>
        </div>
      )}

      <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
        These answers are canned for the tour. The real Byte button is in the corner whenever you want to chat for real.
      </p>
    </div>
  );
}