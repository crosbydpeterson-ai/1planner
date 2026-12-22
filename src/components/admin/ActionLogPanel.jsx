import React, { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { RefreshCw, Search, AlertTriangle } from 'lucide-react';

const timeLabel = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString();
};

/**
 * Newest activity first. The search narrows by username; the source filter
 * surfaces the entries with no profile behind them, which are the writes that
 * did not come from the app.
 */
export default function ActionLogPanel({ entries = [], loading = false, onRefresh }) {
  const [userQuery, setUserQuery] = useState('');
  const [unknownOnly, setUnknownOnly] = useState(false);

  const rows = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return (entries || []).filter((entry) => {
      if (unknownOnly && entry.source !== 'unknown') return false;
      if (q && !String(entry.username || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, userQuery, unknownOnly]);

  const unknownCount = (entries || []).filter((e) => e.source === 'unknown').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-white font-semibold">Activity Log ({entries.length})</h3>
          <p className="text-sm text-slate-400">
            Who did what, newest first. {unknownCount > 0 ? `${unknownCount} with no profile behind them.` : 'Every entry came from the app.'}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRefresh} disabled={loading} className="border-slate-600 text-slate-300">
          <RefreshCw className={`w-4 h-4 mr-1 ${loading ? 'animate-spin' : ''}`} />Refresh
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            placeholder="Search by username..."
            className="pl-9 bg-slate-800 border-slate-700 text-white"
          />
        </div>
        <Button
          size="sm"
          variant={unknownOnly ? 'default' : 'outline'}
          onClick={() => setUnknownOnly((v) => !v)}
          className={unknownOnly ? 'bg-red-600' : 'border-slate-600 text-slate-300'}
        >
          <AlertTriangle className="w-4 h-4 mr-1" />
          No profile only
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-8 text-slate-400">Loading...</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-8 text-slate-400">No activity found</div>
      ) : (
        <div className="space-y-2">
          {rows.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-xl p-3 border ${
                entry.source === 'unknown'
                  ? 'bg-red-500/10 border-red-500/30'
                  : 'bg-slate-800 border-slate-700'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`font-semibold ${entry.source === 'unknown' ? 'text-red-300' : 'text-white'}`}>
                    {entry.username || 'unknown'}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-700/70 text-slate-200">
                    {entry.actionType || 'unknown'}
                  </span>
                  {entry.source === 'unknown' && (
                    <span className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300">no profile</span>
                  )}
                </div>
                <span className="text-xs text-slate-400">{timeLabel(entry.createdAt || entry.created_date)}</span>
              </div>
              <p className="text-sm text-slate-300 mt-1 break-words">{entry.details || '—'}</p>
              {(entry.targetEntity || entry.targetId) && (
                <p className="text-xs text-slate-500 mt-1 break-all">
                  {entry.targetEntity || 'record'}
                  {entry.targetId ? ` · ${entry.targetId}` : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}