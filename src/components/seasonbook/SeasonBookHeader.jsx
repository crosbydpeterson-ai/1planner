import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Stamp } from 'lucide-react';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import GlassIcon from '@/components/ui/GlassIcon';

export default function SeasonBookHeader() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Link to={createPageUrl('Season')}>
          <Button variant="ghost" size="icon" className="rounded-xl">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </Link>
        <GlassIcon icon={Stamp} color="purple" />
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Season Collection</h1>
          <p className="text-sm text-slate-500">Your seasons. Your collection.</p>
        </div>
      </div>
      <Link to={createPageUrl('Season')}>
        <Button variant="outline" className="rounded-xl bg-white/40">
          Back to 1Pass
        </Button>
      </Link>
    </div>
  );
}