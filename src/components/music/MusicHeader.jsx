import React from 'react';
import { Music2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import GlassIcon from '@/components/ui/GlassIcon';

export default function MusicHeader({ onRequestSong }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <GlassIcon icon={Music2} color="primary" />
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Study Music</h1>
          <p className="text-sm text-slate-500">Focus tracks curated by your Admin</p>
        </div>
      </div>
      <Button variant="outline" onClick={onRequestSong} className="rounded-xl bg-white/40">
        <Plus className="w-4 h-4 mr-2" /> Request a song
      </Button>
    </div>
  );
}