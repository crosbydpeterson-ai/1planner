import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Music2, Plus, ListMusic } from 'lucide-react';
import MusicTrackCard from '@/components/music/MusicTrackCard';
import PlaylistCard from '@/components/music/PlaylistCard';
import PlaylistDialog from '@/components/music/PlaylistDialog';
import NewPlaylistDialog from '@/components/music/NewPlaylistDialog';
import SharePlaylistDialog from '@/components/music/SharePlaylistDialog';
import { musicPlayer } from '@/lib/musicPlayerStore';
import { toast } from 'sonner';
import LockedOverlay from '@/components/common/LockedOverlay';
import SongRequestDialog from '@/components/music/SongRequestDialog';
import { isPlayableTrack, isPlaylistVisibleForUser, getPlaylistTracks, getUnlockedTrackIds } from '@/lib/musicAccess';
import { loadMusicCatalogs } from '@/lib/musicData';
import { checkFeatureLock } from '@/lib/featureLocks';
import { getAppSettings } from '@/lib/dataCache';
import { Button } from '@/components/ui/button';
import MusicHeader from '@/components/music/MusicHeader';
import MusicSection from '@/components/music/MusicSection';

export default function Music() {
  const [profile, setProfile] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [locks, setLocks] = useState(null);
  const [lockPageConfig, setLockPageConfig] = useState(null);
  const [showRequest, setShowRequest] = useState(false);
  const [openPlaylist, setOpenPlaylist] = useState(null);
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const loadAll = async () => {
    const profileId = localStorage.getItem('quest_profile_id');
    if (!profileId) { setLoading(false); return; }
    setLoading(true);
    setLoadError(false);
    try {
      let profiles = null;
      let music = null;
      let settings = null;
      // Retry the entire load up to 3 times — any of these calls can rate-limit
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          [profiles, music, settings] = await Promise.all([
            base44.entities.UserProfile.filter({ id: profileId }),
            // Shared cached read — the Home music widget uses the same one.
            loadMusicCatalogs(),
            getAppSettings(),
          ]);
          break;
        } catch (rateErr) {
          if (attempt === 2) throw rateErr;
          await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
        }
      }
      const p = profiles?.[0];
      if (!p) { setLoadError(true); setLoading(false); return; }
      setProfile(p);
      setTracks(music?.tracks || []);
      setPlaylists(music?.playlists || []);
      const locksSetting = settings?.find((s) => s.key === 'feature_locks');
      setLocks(locksSetting?.value || null);
      const pageSetting = settings?.find((s) => s.key === 'lock_page_config');
      setLockPageConfig(pageSetting?.value || null);
    } catch (e) {
      console.error('Music load error', e);
      setLoadError(true);
    }
    setLoading(false);
  };

  useEffect(() => { loadAll(); }, []);

  if (loading) {
    return (
      <div className="relative min-h-screen w-full px-4 pb-36 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="relative min-h-screen w-full px-4 pb-36">
        <div className="mx-auto max-w-lg pt-20">
          <div className="rounded-2xl border border-white/20 bg-white/20 p-10 text-center shadow-lg backdrop-blur-xl">
            <Music2 className="w-12 h-12 mx-auto mb-3 text-rose-400" />
            <h3 className="text-xl font-bold text-slate-800 mb-1">Couldn't load music</h3>
            <p className="text-sm text-slate-500 mb-5">Check your connection and try again.</p>
            <Button onClick={loadAll} className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white">
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Feature lock check
  const lockCheck = checkFeatureLock(locks, profile, 'music');
  if (lockCheck.locked) {
    return (
      <LockedOverlay
        featureLabel="Study Music"
        message={lockCheck.message || 'This feature has been locked by an admin.'}
        lockPageConfig={lockPageConfig}
        featureKey="music" />);
  }

  const unlockedTrackIds = getUnlockedTrackIds(profile, playlists);
  const visible = tracks.filter((t) => isPlayableTrack(t, profile, unlockedTrackIds));
  // A student's own playlists are theirs alone; the shared Playlists row stays
  // the library an admin curated.
  const myPlaylists = playlists.filter((p) => p.ownerProfileId === profile.id);
  const visiblePlaylists = playlists.filter((p) => !p.ownerProfileId && p.isActive !== false && isPlaylistVisibleForUser(p, profile));
  const openPlaylistTracks = openPlaylist
    ? getPlaylistTracks(openPlaylist, tracks).filter((t) => isPlayableTrack(t, profile, unlockedTrackIds))
    : [];

  return (
    <div className="relative min-h-screen w-full px-4 lg:px-8 pb-36">
      <div className="mx-auto max-w-5xl space-y-5">
        <MusicHeader onRequestSong={() => setShowRequest(true)} />

        {/* My Playlists — built only from songs in this student's own collection */}
        <MusicSection
          icon={ListMusic}
          title="My Playlists"
          action={
            <Button onClick={() => setShowNewPlaylist(true)} className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white">
              <Plus className="w-4 h-4 mr-2" /> New Playlist
            </Button>
          }
        >
          {myPlaylists.length === 0 ? (
            <p className="text-sm text-slate-500">Make a playlist from your songs, then share it with the community.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {myPlaylists.map((pl) => (
                <PlaylistCard
                  key={pl.id}
                  playlist={pl}
                  trackCount={getPlaylistTracks(pl, tracks).filter((t) => isPlayableTrack(t, profile, unlockedTrackIds)).length}
                  onClick={() => setOpenPlaylist(pl)}
                />
              ))}
            </div>
          )}
        </MusicSection>

        {visiblePlaylists.length > 0 && (
          <MusicSection icon={ListMusic} title="Playlists">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {visiblePlaylists.map((pl) => (
                <PlaylistCard
                  key={pl.id}
                  playlist={pl}
                  trackCount={getPlaylistTracks(pl, tracks).filter((t) => isPlayableTrack(t, profile, unlockedTrackIds)).length}
                  onClick={() => setOpenPlaylist(pl)}
                />
              ))}
            </div>
          </MusicSection>
        )}

        <MusicSection icon={Music2} title="All Songs">
          {visible.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <Music2 className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p>No music available yet. Check back soon!</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {visible.map((t) => <MusicTrackCard key={t.id} track={t} />)}
            </div>
          )}
        </MusicSection>
      </div>

      <PlaylistDialog
        playlist={openPlaylist}
        tracks={openPlaylistTracks}
        open={!!openPlaylist}
        onOpenChange={(o) => { if (!o) setOpenPlaylist(null); }}
        onPlayAll={() => musicPlayer.playQueue(openPlaylistTracks)}
        onShare={openPlaylist?.ownerProfileId === profile.id ? () => setShareTarget(openPlaylist) : null}
      />
      <NewPlaylistDialog
        open={showNewPlaylist}
        onOpenChange={setShowNewPlaylist}
        profile={profile}
        tracks={visible}
        onCreated={(created) => { setPlaylists([created, ...playlists]); toast.success('Playlist created!'); }}
      />
      <SharePlaylistDialog
        open={!!shareTarget}
        onOpenChange={(o) => { if (!o) setShareTarget(null); }}
        playlist={shareTarget}
        tracks={tracks}
        profile={profile}
        isAdmin={profile.rank === 'admin' || profile.rank === 'super_admin'}
        onShared={(channel) => { setShareTarget(null); toast.success(`Shared to ${channel.name}!`); }}
      />
      <SongRequestDialog open={showRequest} onOpenChange={setShowRequest} profile={profile} />
    </div>);

}