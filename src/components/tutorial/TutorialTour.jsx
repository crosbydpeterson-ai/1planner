import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { useTutorial } from './TutorialContext';
import TutorialByteDemo from './TutorialByteDemo';
import { BYTE_IMAGE } from './tutorialSteps';

const PAD = 12;
const TARGET_WAIT_MS = 3000;

/**
 * The tour overlay. Mounted once in the app shell, so it survives navigation:
 * it moves the student to the step's page itself, waits briefly for the target
 * to render, and always shows the card (centered when there is nothing to point
 * at) rather than rendering nothing.
 */
export default function TutorialTour() {
  const { active, stepIndex, step, totalSteps, next, prev, finish, skip } = useTutorial();
  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const cardRef = useRef(null);

  const pagePath = step?.page ? createPageUrl(step.page) : null;
  const onStepPage =
    !pagePath ||
    location.pathname === pagePath ||
    (step?.page === 'Dashboard' && location.pathname === '/');

  // Go to the step's page, then wait up to 3s for its target to exist.
  useEffect(() => {
    if (!active || !step) return;
    setRect(null);

    if (pagePath && !onStepPage) navigate(pagePath);

    if (!step.target) {
      setWaiting(false);
      return;
    }

    let cancelled = false;
    let timer = null;
    const startedAt = Date.now();
    setWaiting(true);

    const look = () => {
      if (cancelled) return;
      const el = document.querySelector(step.target);
      if (el) {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
        timer = setTimeout(() => {
          if (cancelled) return;
          setRect(el.getBoundingClientRect());
          setWaiting(false);
        }, 320);
        return;
      }
      if (Date.now() - startedAt >= TARGET_WAIT_MS) {
        setWaiting(false);
        return;
      }
      timer = setTimeout(look, 120);
    };
    look();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stepIndex, location.pathname]);

  // Keep the spotlight on the target while the page scrolls or resizes.
  useEffect(() => {
    if (!active || !step?.target) return;
    const update = () => {
      const el = document.querySelector(step.target);
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [active, stepIndex]);

  // Measure the card so it can be placed above or below its target. The previous
  // card is still animating out when a step changes, so the node is re-checked
  // every frame until the new one has painted; after that a ResizeObserver keeps
  // up with content changes (a demo reply, a longer line of copy).
  useEffect(() => {
    if (!active) return;
    let raf = null;
    let frames = 0;
    let observer = null;
    let observed = null;

    const measure = () => {
      const h = cardRef.current?.offsetHeight;
      if (h > 0) setCardHeight(h);
    };

    const tick = () => {
      const el = cardRef.current;
      if (el && el !== observed) {
        observer?.disconnect();
        observed = el;
        observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        observer?.observe(el);
      }
      measure();
      frames += 1;
      if (frames < 40) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [stepIndex, active]);

  if (!active || !step) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 360;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 640;
  const cardWidth = Math.min(340, vw - 24);
  // The card is never taller than the window; its body scrolls inside this.
  const maxCardHeight = 'calc(100dvh - 24px)';
  // Height is unknown until the card has painted, so never place it before that.
  const placeable = !!rect && cardHeight > 0 && step.position !== 'center';

  let cardStyle = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  if (placeable) {
    const fitsBelow = vh - rect.bottom - PAD - 12 >= cardHeight;
    const fitsAbove = rect.top - PAD - 12 >= cardHeight;
    let top = null;
    if (step.position === 'top' && fitsAbove) top = rect.top - cardHeight - PAD;
    else if (fitsBelow) top = rect.bottom + PAD;
    else if (fitsAbove) top = rect.top - cardHeight - PAD;

    // No room on either side: centre it instead of pushing it off the bottom.
    if (top !== null) {
      top = Math.max(12, Math.min(vh - cardHeight - 12, top));
      const left = Math.max(12, Math.min(vw - cardWidth - 12, rect.left + rect.width / 2 - cardWidth / 2));
      cardStyle = { left, top };
    }
  }

  const handleNext = () => {
    if (step.final) finish();
    else next();
  };

  return (
    <div className="fixed inset-0 z-[9998] pointer-events-none">
      {rect ? (
        <svg className="absolute inset-0 w-full h-full" style={{ pointerEvents: 'none' }}>
          <defs>
            <mask id="tutorial-spotlight">
              <rect width="100%" height="100%" fill="white" />
              <rect
                x={rect.left - 6}
                y={rect.top - 6}
                width={rect.width + 12}
                height={rect.height + 12}
                rx="12"
                fill="black"
              />
            </mask>
          </defs>
          <rect width="100%" height="100%" fill="rgba(15,23,42,0.6)" mask="url(#tutorial-spotlight)" />
          <rect
            x={rect.left - 6}
            y={rect.top - 6}
            width={rect.width + 12}
            height={rect.height + 12}
            rx="12"
            fill="none"
            stroke="#6366f1"
            strokeWidth="2.5"
            opacity="0.95"
          />
        </svg>
      ) : (
        <div className="absolute inset-0 bg-slate-900/60" />
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={stepIndex}
          ref={cardRef}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.18 }}
          className="fixed pointer-events-auto"
          style={{ ...cardStyle, width: cardWidth, maxHeight: maxCardHeight }}
        >
          <div
            className="rounded-2xl bg-white shadow-2xl border border-indigo-200 overflow-hidden flex flex-col"
            style={{ maxHeight: maxCardHeight }}
          >
            <div className="p-4 overflow-y-auto min-h-0">
              <div className="flex items-start gap-2.5">
                {(step.id === 'welcome' || step.final) && (
                  <img
                    src={BYTE_IMAGE}
                    alt="Byte"
                    className="w-9 h-9 rounded-full border-2 border-sky-200 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">
                    Step {stepIndex + 1} of {totalSteps}
                  </p>
                  <h3 className="font-bold text-slate-800 text-base leading-snug">{step.title}</h3>
                </div>
                <button
                  onClick={skip}
                  aria-label="Close tour"
                  className="text-slate-300 hover:text-slate-500 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.description}</p>

              {waiting && (
                <p className="mt-2 text-xs text-slate-400 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Getting this page ready…
                </p>
              )}

              {step.final && <TutorialByteDemo />}
            </div>

            <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
              <button
                onClick={skip}
                className="text-xs text-slate-400 hover:text-slate-600 transition-colors min-h-[44px] px-1 flex items-center"
              >
                Skip tour
              </button>
              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <button
                    onClick={prev}
                    aria-label="Previous step"
                    className="h-11 w-11 flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 text-slate-600" />
                  </button>
                )}
                <button
                  onClick={handleNext}
                  className="min-h-[44px] px-4 flex items-center gap-1 rounded-lg bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  {step.final ? (
                    <>
                      <Sparkles className="w-3.5 h-3.5" /> Done
                    </>
                  ) : (
                    <>
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}