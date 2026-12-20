import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { invalidateProfile } from '@/lib/dataCache';
import { TUTORIAL_STEPS } from './tutorialSteps';

const TutorialContext = createContext(null);

const stepKey = (profileId) => `quest_tutorial_${profileId}`;
const coinsKey = (profileId) => `quest_tutorial_coins_${profileId}`;

function readSaved(profileId) {
  try {
    const raw = localStorage.getItem(stepKey(profileId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const index = Number.isInteger(parsed?.stepIndex) ? parsed.stepIndex : 0;
    return {
      stepIndex: Math.max(0, Math.min(index, TUTORIAL_STEPS.length - 1)),
      active: !!parsed?.active,
    };
  } catch {
    return null;
  }
}

function writeSaved(profileId, stepIndex, active) {
  if (!profileId) return;
  try {
    localStorage.setItem(stepKey(profileId), JSON.stringify({ stepIndex, active }));
  } catch {
    /* storage full or blocked: the tour still runs, it just won't resume */
  }
}

const FALLBACK = {
  active: false,
  stepIndex: 0,
  step: null,
  totalSteps: TUTORIAL_STEPS.length,
  start: () => {},
  next: () => {},
  prev: () => {},
  finish: () => {},
  skip: () => {},
};

/** Tour state, shared by the app shell and the pages that can restart it. */
export function useTutorial() {
  return useContext(TutorialContext) || FALLBACK;
}

export function TutorialProvider({ profile, onProfileChange, onActiveChange, children }) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  // Resume a tour that was left open, or start a new student at step 1. The
  // step index lives here (and in localStorage), so navigation never resets it.
  useEffect(() => {
    const id = profile?.id;
    if (!id) {
      setActive(false);
      return;
    }
    if (active || profile.tutorialCompleted) return;
    const saved = readSaved(id);
    setStepIndex(saved?.stepIndex ?? 0);
    setActive(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, profile?.tutorialCompleted]);

  useEffect(() => {
    writeSaved(profile?.id, stepIndex, active);
  }, [profile?.id, stepIndex, active]);

  const start = useCallback((fromStep = 0) => {
    const index = Math.max(0, Math.min(fromStep, TUTORIAL_STEPS.length - 1));
    setStepIndex(index);
    setActive(true);
    writeSaved(profileRef.current?.id, index, true);
  }, []);

  const next = useCallback(() => {
    setStepIndex((i) => Math.min(i + 1, TUTORIAL_STEPS.length - 1));
  }, []);

  const prev = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  // Finishing marks the tour done and pays the 100 coins; skipping only marks it
  // done. The coin grant is remembered per account, so replaying the tour never
  // pays twice.
  const complete = useCallback(
    async ({ skipped = false } = {}) => {
      const current = profileRef.current;
      setActive(false);
      if (!current?.id) return;
      try {
        if (skipped) {
          await base44.entities.UserProfile.update(current.id, { tutorialCompleted: true });
          invalidateProfile(current.id);
          onProfileChange?.({ ...current, tutorialCompleted: true });
          return;
        }

        // Re-read so coins earned during the tour are not overwritten.
        const rows = await base44.entities.UserProfile.filter({ id: current.id });
        const fresh = rows[0] || current;
        const patch = { tutorialCompleted: true };
        if (localStorage.getItem(coinsKey(current.id)) !== '1') {
          patch.questCoins = (fresh.questCoins || 0) + 100;
          localStorage.setItem(coinsKey(current.id), '1');
        }
        await base44.entities.UserProfile.update(current.id, patch);
        invalidateProfile(current.id);
        onProfileChange?.({ ...fresh, ...patch });
      } catch (e) {
        console.error('Could not save tutorial progress', e);
      }
    },
    [onProfileChange]
  );

  const value = {
    active,
    stepIndex,
    step: TUTORIAL_STEPS[stepIndex] || null,
    totalSteps: TUTORIAL_STEPS.length,
    start,
    next,
    prev,
    finish: complete,
    skip: () => complete({ skipped: true }),
  };

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}