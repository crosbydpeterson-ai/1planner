import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import CyrusPanel from '@/components/assistant/CyrusPanel';

// Crosby's profile id — the only account the assistant answers for. The server
// checks the same id against the session token; this only decides what to show.
export const CYRUS_PROFILE_ID = '696e37288ff62b308c37e509';
const OPEN_KEY = 'cyrus_panel_open';

const readOpen = () => {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
};

export default function CyrusAssistant() {
  const [open, setOpen] = useState(readOpen);
  const [denied, setDenied] = useState(false);

  const setPanelOpen = (next) => {
    setOpen(next);
    try {
      localStorage.setItem(OPEN_KEY, next ? '1' : '0');
    } catch {
      // storage unavailable — the panel simply starts closed next time
    }
  };

  if (denied) {
    return (
      <div className="fixed bottom-24 right-4 z-[55] flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-lg">
        Not available on this account
        <button type="button" onClick={() => setDenied(false)} aria-label="Dismiss" className="text-slate-400 hover:text-slate-600">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <>
      {open && <CyrusPanel onClose={() => setPanelOpen(false)} onDenied={() => { setPanelOpen(false); setDenied(true); }} />}
      <button
        type="button"
        onClick={() => setPanelOpen(!open)}
        aria-label="Open Cyrus"
        className="fixed bottom-24 right-[5.5rem] z-[55] w-14 h-14 rounded-full bg-indigo-600 text-white shadow-lg flex flex-col items-center justify-center hover:bg-indigo-700"
      >
        <Sparkles className="w-5 h-5" />
        <span className="text-[11px] font-semibold leading-tight">Cyrus</span>
      </button>
    </>
  );
}