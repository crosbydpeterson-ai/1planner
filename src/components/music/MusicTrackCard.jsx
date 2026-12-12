import React from 'react';
import { Lock, Youtube, Music2 } from 'lucide-react';
import { musicPlayer } from '@/lib/musicPlayerStore';
import { useMusicPlayer } from '@/hooks/useMusicPlayer';
import { useSignedUrl } from '@/hooks/useSignedUrl';

export default function MusicTrackCard({ track }) {
  const { track: current, isPlaying } = useMusicPlayer();
  const isCurrent = current?.id === track.id;
  const coverSrc = useSignedUrl(track.coverImageUri);

  const handlePlay = () => {
    if (isCurrent) {
      isPlaying ? musicPlayer.pause() : musicPlayer.resume();
    } else {
      musicPlayer.play(track);
    }
  };

  return (
    <div className="rounded-2xl border border-white/30 bg-white/40 overflow-hidden shadow-md backdrop-blur-xl hover:shadow-lg transition-shadow">
      <div className="relative aspect-square bg-white/40">
        {coverSrc ? (
          <img src={coverSrc} alt={track.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-400 to-purple-500 text-white">
            <Music2 className="w-12 h-12" />
          </div>
        )}
        {/* The whole cover is the play/pause target — no icon sits on the art. */}
        <button
          onClick={handlePlay}
          type="button"
          className="absolute inset-0 bg-black/0 hover:bg-black/10 transition-colors touch-manipulation"
          aria-label={isCurrent && isPlaying ? 'Pause' : 'Play'}
        />
        <div className="absolute top-2 right-2 flex gap-1">
          {track.sourceType === 'youtube' && (
            <span className="bg-red-500/90 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1">
              <Youtube className="w-3 h-3" />YT
            </span>
          )}
        </div>
      </div>
      <div className="p-3">
        <h3 className="font-semibold text-slate-800 text-sm truncate">{track.title}</h3>
        {track.description && <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{track.description}</p>}
        {track.assignedProfileIds?.length > 0 && (
          <p className="text-[10px] text-amber-500 mt-1 flex items-center gap-1"><Lock className="w-3 h-3" />Assigned</p>
        )}
      </div>
    </div>
  );
}