import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Check, Save } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const STYLE_KEY = 'admin_panel_style';

const OPTIONS = [
  { id: 'classic', name: 'Current UI', blurb: 'Solid slate panels — the admin panel as it looks today.' },
  { id: 'glass', name: 'Liquid Glass', blurb: "The app's own frosted white panels, on the themed background." },
];

// A tiny mock of the panel so the two looks can be compared at a glance.
function StylePreview({ id }) {
  const glass = id === 'glass';
  return (
    <div className={cn('h-20 rounded-xl p-2 flex flex-col gap-1.5 border', glass ? 'border-white/60 bg-gradient-to-br from-sky-200 via-indigo-200 to-pink-200' : 'border-slate-700 bg-slate-900')}>
      <div className={cn('h-3 rounded-full', glass ? 'bg-white/70' : 'bg-slate-700')} />
      <div className={cn('flex-1 rounded-lg border', glass ? 'bg-white/40 border-white/70' : 'bg-slate-800 border-slate-700')} />
      <div className={cn('h-3 w-2/3 rounded-full border', glass ? 'bg-white/40 border-white/70' : 'bg-slate-800 border-slate-700')} />
    </div>
  );
}

export default function AdminPanelStylePanel({ appSettings, setAppSettings }) {
  const existing = appSettings.find((s) => s.key === STYLE_KEY);
  const saved = existing?.value?.style === 'glass' ? 'glass' : 'classic';
  const [choice, setChoice] = useState(saved);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const value = { style: choice };
    if (existing) {
      await base44.entities.AppSetting.update(existing.id, { value });
      setAppSettings(appSettings.map((s) => (s.key === STYLE_KEY ? { ...s, value } : s)));
    } else {
      const created = await base44.entities.AppSetting.create({ key: STYLE_KEY, value });
      setAppSettings([...appSettings, created]);
    }
    setSaving(false);
    toast.success(choice === 'glass' ? 'Liquid Glass on — the admin panel just changed' : 'Admin panel is back to the current UI');
  };

  return (
    <div className="bg-gradient-to-br from-sky-500/20 via-indigo-500/20 to-fuchsia-500/20 rounded-2xl p-6 border border-white/10">
      <div className="flex items-center gap-3 mb-4">
        <span className="text-4xl">🫧</span>
        <div>
          <h3 className="text-xl font-bold text-white">Admin Panel Look</h3>
          <p className="text-slate-400 text-sm">Choose how the admin panel is styled</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setChoice(opt.id)}
            className={cn(
              'text-left rounded-xl p-3 transition border',
              choice === opt.id
                ? 'border-indigo-400/70 bg-white/10 ring-2 ring-indigo-400/40'
                : 'border-white/10 bg-slate-800/50 hover:bg-white/5'
            )}
          >
            <StylePreview id={opt.id} />
            <div className="flex items-center justify-between mt-2">
              <span className="text-white font-semibold">{opt.name}</span>
              {choice === opt.id && <Check className="w-4 h-4 text-indigo-300" />}
            </div>
            <p className="text-xs text-slate-400 mt-1">{opt.blurb}</p>
          </button>
        ))}
      </div>
      <Button
        onClick={save}
        disabled={saving || choice === saved}
        className="w-full mt-4 bg-gradient-to-r from-sky-500 to-indigo-500"
      >
        <Save className="w-4 h-4 mr-2" />
        {saving ? 'Saving...' : choice === saved ? 'Saved' : 'Save look'}
      </Button>
    </div>
  );
}