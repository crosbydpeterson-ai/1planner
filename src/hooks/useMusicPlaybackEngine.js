import { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { musicPlayer, parseYouTubeId } from '@/lib/musicPlayerStore';
import { useMusicPlayer } from '@/hooks/useMusicPlayer';
import { getSignedUrl, invalidateSignedUrl } from '@/hooks/useSignedUrl';
import { loadYouTubeIframeApi } from '@/lib/youtubeIframe';
import { getPlaybackStart, clampToPlayable } from '@/lib/musicTrim';

/**
 * The playback engine behind the persistent music bar.
 *
 * It owns the single <audio> element and the single YouTube player for the
 * whole app, drives them from the shared player store, and reports what really
 * happened back into that store. The bar it belongs to only renders controls.
 *
 * Two rules make the whole thing reliable:
 *   1. The media elements are always mounted. The caller attaches the returned
 *      refs unconditionally — even when the bar itself is hidden — so the
 *      YouTube player is never created before its container exists, and a first
 *      play after a page load works without re-selecting a song. API readiness
 *      simply re-runs the load once it flips.
 *   2. Every asynchronous step is generation-guarded. A slow signed-URL
 *      response, a late YouTube callback, a stale play() rejection or a stale
 *      timeout can only ever touch the track that is still selected.
 */
const YOUTUBE_START_TIMEOUT = 8000; // no PLAYING by then → tell the student
const UPLOAD_START_TIMEOUT = 12000;
const YOUTUBE_SETTLE_MS = 1200; // ignore the previous video's pause/ended
// A few silent samples. Playing this on the first real tap unlocks sound output
// for the page on headset and tablet browsers, which otherwise refuse a play()
// that happens after the signed-URL request instead of straight inside the tap.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';
const YOUTUBE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

// What each YouTube player error code actually means, so a failure names its
// real cause instead of one vague "not available".
const YOUTUBE_ERRORS = {
  2: 'its video link is not valid',
  5: 'the video player stopped before the song started',
  100: 'the video was removed or made private',
  101: 'the video owner does not allow it to play on other sites',
  150: 'the video owner does not allow it to play on other sites',
  153: 'YouTube could not verify this page address',
};

function describeYouTubeError(code) {
  return YOUTUBE_ERRORS[code] || 'YouTube could not play this video';
}

export function useMusicPlaybackEngine(profile) {
  const state = useMusicPlayer();
  const { track, isPlaying, pendingSeek, status, error, retryToken } = state;

  const audioRef = useRef(null);
  const hostRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytPollRef = useRef(null);
  const watchdogRef = useRef(null);

  // Generation guard + "what is actually loaded" bookkeeping.
  const generationRef = useRef(0);
  const uploadRef = useRef({ trackId: null, uri: null, url: null });
  const loadedUriRef = useRef(null);
  const ytRef = useRef({ trackId: null, loadedAt: 0 });
  const mediaKindRef = useRef(null); // 'upload' | 'youtube' | null
  const refreshRef = useRef(0); // bounded signed-URL refreshes for this track
  const loggedRef = useRef(null); // track id already logged as a real play
  const trackIdRef = useRef(null);
  const lastRetryRef = useRef(retryToken);
  const profileIdRef = useRef(profile?.id);
  const mutedRef = useRef(false);
  const seekingRef = useRef(false);

  const [ytReady, setYtReady] = useState(false);
  const [ytFailed, setYtFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seeking, setSeeking] = useState(null);

  // ── logging ───────────────────────────────────────────────
  // Only a real playback event logs a play, and only once per track until the
  // song ends — a click that fails, or a retry, never counts as a play.
  const writeLog = async (action, t = musicPlayer.getState().track) => {
    if (!profile?.id || !t) return;
    try {
      await base44.entities.MusicPlayLog.create({
        profileId: profile.id,
        username: profile.username,
        trackId: t.id,
        trackTitle: t.title,
        action,
        timestamp: new Date().toISOString(),
      });
    } catch (e) { /* logging is best-effort */ }
  };

  const logRealPlay = (t) => {
    if (!t || loggedRef.current === t.id) return;
    loggedRef.current = t.id;
    writeLog('play', t);
  };

  // ── timers ────────────────────────────────────────────────
  function clearPoll() {
    if (ytPollRef.current) { clearInterval(ytPollRef.current); ytPollRef.current = null; }
  }

  function clearWatchdog() {
    if (watchdogRef.current) { clearTimeout(watchdogRef.current); watchdogRef.current = null; }
  }

  function startYtPoll() {
    clearPoll();
    ytPollRef.current = setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !player.getCurrentTime || mediaKindRef.current !== 'youtube') return;
      try {
        const time = player.getCurrentTime() || 0;
        // A cut part is never heard: the timer skips over it, and the song can
        // never be dragged back before its start.
        const at = clampToPlayable(musicPlayer.getState().track, time);
        if (Math.abs(at - time) > 0.05) {
          try { player.seekTo(at, true); } catch (err) { /* ignore */ }
          musicPlayer.setTime(at);
        } else {
          musicPlayer.setTime(time);
        }
        const d = player.getDuration ? player.getDuration() : 0;
        if (d) musicPlayer.setDuration(d);
      } catch (e) { /* player torn down mid-poll */ }
    }, 500);
  }

  // One bounded timer per attempt: if nothing is playing by the time it fires,
  // say so instead of spinning forever. Cleared on any real state change.
  function armWatchdog(gen, kind) {
    clearWatchdog();
    if (!musicPlayer.getState().isPlaying) return;
    watchdogRef.current = setTimeout(() => {
      watchdogRef.current = null;
      if (gen !== generationRef.current) return;
      const s = musicPlayer.getState();
      if (!s.isPlaying || s.status === 'playing' || s.status === 'error') return;
      if (kind === 'youtube') {
        // Say what the player was really doing, so a start that never happens
        // can be diagnosed instead of guessed at.
        let playerState = null;
        try { playerState = ytPlayerRef.current?.getPlayerState?.(); } catch (e) { /* player gone */ }
        const retries = ytRef.current.errorRetries || 0;
        console.error('[music] YouTube did not start', {
          playerState,
          retries,
          playerAttached: playerIsAttached(ytPlayerRef.current),
          apiReady: ytReady,
          videoId: parseYouTubeId(s.track?.youtubeUrl),
          trackId: s.track?.id,
        });
        musicPlayer.setStatus('error', {
          kind: 'blocked',
          message: `Playback didn't start: the video player never began (YouTube state ${playerState ?? 'none'}, retries ${retries}). Tap Play to start it.`,
        });
        return;
      }
      musicPlayer.setStatus('error', { kind: 'media', message: 'This song is taking too long to start. Tap Play to try again.' });
    }, kind === 'youtube' ? YOUTUBE_START_TIMEOUT : UPLOAD_START_TIMEOUT);
  }

  // ── media control ─────────────────────────────────────────
  function applyMute(player = ytPlayerRef.current) {
    const audio = audioRef.current;
    if (audio) audio.muted = mutedRef.current;
    try {
      if (!player || typeof player.mute !== 'function') return;
      if (mutedRef.current) player.mute();
      else if (typeof player.unMute === 'function') player.unMute();
    } catch (e) { /* player not ready */ }
  }

  function pauseAudio() {
    const audio = audioRef.current;
    if (audio) { try { audio.pause(); } catch (e) { /* ignore */ } }
  }

  function stopYouTube() {
    const player = ytPlayerRef.current;
    try { if (player && typeof player.stopVideo === 'function') player.stopVideo(); } catch (e) { /* ignore */ }
    clearPoll();
    clearWatchdog();
  }

  // True only while the audio element holds the file of the track that is
  // selected right now — so a still-loaded previous song can never report its
  // position, pause or error into the new selection.
  const uploadIsCurrent = () => {
    const s = musicPlayer.getState();
    const t = s.track;
    if (mediaKindRef.current !== 'upload' || !t || t.sourceType !== 'upload') return false;
    if (t.id !== uploadRef.current.trackId) return false;
    return !t.audioFileUri || loadedUriRef.current === t.audioFileUri;
  };

  const youTubeIsCurrent = () => {
    const s = musicPlayer.getState();
    return mediaKindRef.current === 'youtube' && !!s.track && s.track.id === ytRef.current.trackId;
  };

  // Start (or stop) the audio element according to the *latest* intent, read
  // from the store — never from a possibly stale render closure.
  function applyUploadIntent(audio) {
    const s = musicPlayer.getState();
    if (!s.track || s.track.sourceType !== 'upload') return;
    const forTrackId = s.track.id;
    // Replay after a finished song starts again at its chosen start time.
    if ((s.status === 'ended' || audio.ended) && audio.currentTime > 0) {
      try { audio.currentTime = getPlaybackStart(s.track); } catch (e) { /* ignore */ }
    }
    // A cut part is never heard, not even for a moment after a seek or a resume.
    const allowed = clampToPlayable(s.track, audio.currentTime);
    if (Math.abs(allowed - audio.currentTime) > 0.05) {
      try { audio.currentTime = allowed; } catch (e) { /* metadata not ready */ }
      musicPlayer.setTime(allowed);
    }
    if (!s.isPlaying) {
      try { audio.pause(); } catch (e) { /* ignore */ }
      return;
    }
    const attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch((err) => {
        const name = (err && err.name) || '';
        if (name === 'AbortError') return; // superseded by a newer load — stale
        // A failure that lands after the student moved on belongs to the old track.
        const current = musicPlayer.getState().track;
        if (!current || current.id !== forTrackId) return;
        if (name === 'NotAllowedError') {
          musicPlayer.setStatus('error', { kind: 'blocked', message: 'Your browser blocked playback. Tap Play to start.' });
          return;
        }
        musicPlayer.setStatus('error', { kind: 'media', message: "This song couldn't start. Tap Play to try again." });
      });
    }
    // play() on an element that is already running resolves without firing a
    // new 'playing' event, so confirm the honest state here.
    if (!audio.paused && musicPlayer.getState().status === 'loading') musicPlayer.setStatus('playing');
  }

  function applyYouTubeIntent(player) {
    if (!player) return;
    const s = musicPlayer.getState();
    if (!s.track || s.track.sourceType !== 'youtube') return;
    try {
      const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : null;
      // Replay after a finished video starts again at its chosen start time.
      if ((s.status === 'ended' || playerState === YOUTUBE.ENDED) && typeof player.seekTo === 'function') {
        player.seekTo(getPlaybackStart(s.track), true);
      }
      if (s.isPlaying) {
        player.playVideo();
        if (typeof player.getPlayerState === 'function' && player.getPlayerState() === YOUTUBE.PLAYING) {
          musicPlayer.setStatus('playing');
          startYtPoll();
        } else {
          armWatchdog(generationRef.current, 'youtube');
        }
      } else {
        player.pauseVideo();
        clearWatchdog();
      }
    } catch (e) { /* player not ready yet */ }
  }

  function applyPendingSeek() {
    const s = musicPlayer.getState();
    if (s.pendingSeek === null || !s.track) {
      if (s.pendingSeek !== null) musicPlayer.clearPendingSeek();
      return;
    }
    if (s.track.sourceType === 'upload') {
      const audio = audioRef.current;
      if (!audio || loadedUriRef.current !== s.track.audioFileUri) return; // applied once loaded
      try { audio.currentTime = s.pendingSeek; } catch (e) { return; }
    } else {
      const player = ytPlayerRef.current;
      if (!player || typeof player.seekTo !== 'function' || !youTubeIsCurrent()) return;
      try { player.seekTo(s.pendingSeek, true); } catch (e) { return; }
    }
    musicPlayer.clearPendingSeek();
  }

  // A song that has just loaded begins at its chosen start time (or right after
  // a skipped part covering it) instead of at 0. A resume or an explicit seek
  // keeps the position the student already has.
  function applyStartTime(audio) {
    const s = musicPlayer.getState();
    if (!s.track || s.track.sourceType !== 'upload') return;
    if (s.pendingSeek !== null || s.currentTime > 0.25) return;
    const start = getPlaybackStart(s.track);
    if (start <= 0) return;
    try { audio.currentTime = start; } catch (e) { /* metadata not ready yet */ }
  }

  // ── loading ───────────────────────────────────────────────
  // A cached signed URL is reused, so reopening the same song costs no request
  // and does not reload the media element — it just starts it again.
  async function loadUploadSource(t, gen, { forceFresh = false, resume = false } = {}) {
    const audio = audioRef.current;
    if (!audio) return;

    const cached = uploadRef.current;
    // An element that already failed on a file can never be handed the same
    // link again — it would fail the same way. Such a link counts as unusable,
    // which is what stops "plays once, then errors until the page is reloaded".
    const broken = !!audio.error;
    let url = !forceFresh && !broken && cached.uri === t.audioFileUri ? cached.url : null;

    if (url && !broken && loadedUriRef.current === t.audioFileUri) {
      audio.muted = mutedRef.current;
      const s0 = musicPlayer.getState();
      // A fresh selection starts at its chosen start time; a resume keeps its position.
      if (s0.currentTime === 0 && audio.currentTime > 0.25) {
        try { audio.currentTime = getPlaybackStart(t); } catch (e) { /* ignore */ }
      }
      applyUploadIntent(audio);
      armWatchdog(gen, 'upload');
      return;
    }

    if (!url) {
      musicPlayer.setStatus('loading');
      try {
        if (forceFresh || broken) invalidateSignedUrl(t.audioFileUri);
        url = await getSignedUrl(t.audioFileUri);
      } catch (e) {
        if (gen !== generationRef.current) return; // a newer track is loading
        musicPlayer.setStatus('error', { kind: 'request', message: "Couldn't load this song — the server didn't answer. Tap Play to try again." });
        return;
      }
      if (gen !== generationRef.current) return; // a newer track won the race
      const current = musicPlayer.getState().track;
      if (!current || current.id !== t.id) return; // the student moved on
      uploadRef.current = { trackId: t.id, uri: t.audioFileUri, url };
    }

    audio.src = url;
    loadedUriRef.current = t.audioFileUri;
    audio.muted = mutedRef.current;
    // A reload that only exists to replace a lapsed link carries on playing —
    // the student never asked for a pause.
    if (resume && !musicPlayer.getState().isPlaying) musicPlayer.setPlaying(true);
    applyUploadIntent(audio);
    applyPendingSeek();
    armWatchdog(gen, 'upload');
  }

  // The YouTube API replaces whatever element it is handed with its own iframe,
  // so it is given a fresh inner div and never the element React owns. Rebuilding
  // the player then always works, instead of dropping a new one inside a node
  // that was detached the first time round.
  function createPlayerHost() {
    const wrap = hostRef.current;
    if (!wrap) return null;
    wrap.innerHTML = '';
    const inner = document.createElement('div');
    wrap.appendChild(inner);
    return inner;
  }

  // A wedged player never heals: the only cure is a brand-new one. Destroying
  // also removes the iframe the API put in our wrapper, so the next build starts
  // from an empty node.
  function destroyPlayer() {
    const player = ytPlayerRef.current;
    ytPlayerRef.current = null;
    try { player?.destroy?.(); } catch (e) { /* already gone */ }
    if (hostRef.current) hostRef.current.innerHTML = '';
  }

  // A player whose frame has left the page can never play again, and asking it
  // to load a song would fail silently for the rest of the session.
  function playerIsAttached(player) {
    try {
      const frame = typeof player.getIframe === 'function' ? player.getIframe() : null;
      return !!frame && frame.isConnected;
    } catch (e) {
      return false;
    }
  }

  function loadYouTube(t, ytId, gen, { forceRebuild = false } = {}) {
    if (!ytReady || !hostRef.current) return; // the effect re-runs when readiness flips
    musicPlayer.setStatus('loading');
    mediaKindRef.current = 'youtube';
    ytRef.current = { trackId: t.id, loadedAt: Date.now(), startApplied: false, errorRetries: 0 };

    if (forceRebuild) destroyPlayer();

    let player = ytPlayerRef.current;
    if (player && typeof player.loadVideoById === 'function' && playerIsAttached(player)) {
      try {
        player.loadVideoById(ytId);
      } catch (e) {
        player = null;
      }
    } else {
      player = null; // gone from the page — build a fresh one below
    }
    if (!player) {
      const host = createPlayerHost();
      if (!host) return;
      // Only a real http(s) address is handed over as the origin. Inside a
      // sandboxed preview the page has an opaque one ("null"), and YouTube
      // rejects a mismatched origin with error 153 instead of playing.
      const pageOrigin = /^https?:/.test(window.location.origin) ? window.location.origin : null;
      try {
        player = new window.YT.Player(host, {
          videoId: ytId,
          playerVars: {
            autoplay: 0,
            controls: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            enablejsapi: 1,
            ...(pageOrigin ? { origin: pageOrigin } : {}),
          },
          events: {
            onReady: (e) => {
              if (!youTubeIsCurrent()) return;
              applyMute(e.target);
              applyYouTubeIntent(e.target);
              applyPendingSeek();
            },
            onStateChange: (e) => handleYouTubeState(e.data),
            onError: (e) => handleYouTubeError(e.data),
          },
        });
        ytPlayerRef.current = player;
      } catch (e) {
        ytPlayerRef.current = null;
        musicPlayer.setStatus('error', { kind: 'unavailable', message: "Couldn't start the video player. Reload the page and try again." });
        return;
      }
    }
    applyMute();
    applyYouTubeIntent(ytPlayerRef.current);
    applyPendingSeek();
    armWatchdog(gen, 'youtube');
  }

  // ── media events ──────────────────────────────────────────
  function handleYouTubeState(ytState) {
    if (!youTubeIsCurrent()) return; // an event from a video we no longer show
    const settling = Date.now() - ytRef.current.loadedAt < YOUTUBE_SETTLE_MS;
    if (settling && (ytState === YOUTUBE.ENDED || ytState === YOUTUBE.PAUSED)) return;

    const t = musicPlayer.getState().track;
    switch (ytState) {
      case YOUTUBE.PLAYING:
        // Never overrule a pause the student asked for.
        if (!musicPlayer.getState().isPlaying) {
          try { ytPlayerRef.current?.pauseVideo?.(); } catch (e) { /* ignore */ }
          return;
        }
        // A freshly loaded video begins at the song's chosen start time.
        if (!ytRef.current.startApplied) {
          ytRef.current.startApplied = true;
          const start = getPlaybackStart(t);
          if (start > 0) {
            try { ytPlayerRef.current?.seekTo?.(start, true); } catch (e) { /* ignore */ }
            musicPlayer.setTime(start);
          }
        }
        clearWatchdog();
        ytRef.current.errorRetries = 0; // a later cut-off can heal again
        musicPlayer.setStatus('playing');
        startYtPoll();
        logRealPlay(t);
        break;
      case YOUTUBE.PAUSED:
        if (musicPlayer.getState().status === 'error') return;
        // While the next video is still starting, a pause belongs to the one we
        // just replaced. Acting on it cancels the play the student asked for and
        // leaves the bar stuck, so it is ignored until the new video reports.
        if (musicPlayer.getState().isPlaying && musicPlayer.getState().status === 'loading') return;
        clearWatchdog();
        clearPoll();
        musicPlayer.setStatus('paused');
        break;
      case YOUTUBE.BUFFERING:
        if (musicPlayer.getState().status === 'error') return;
        musicPlayer.setStatus('loading');
        break;
      case YOUTUBE.CUED:
        musicPlayer.setStatus(musicPlayer.getState().isPlaying ? 'loading' : 'paused');
        break;
      case YOUTUBE.ENDED:
        clearWatchdog();
        clearPoll();
        loggedRef.current = null; // a replay counts as a new play
        musicPlayer.setStatus('ended');
        writeLog('complete', t);
        musicPlayer.advance(); // Repeat loops here; otherwise the next song starts
        break;
      default:
        break;
    }
  }

  function handleYouTubeError(code) {
    if (!youTubeIsCurrent()) return;
    clearWatchdog();
    clearPoll();

    const t = musicPlayer.getState().track;
    const ytId = parseYouTubeId(t?.youtubeUrl);
    const attempts = ytRef.current.errorRetries || 0;
    const reason = describeYouTubeError(code);

    // Everything needed to diagnose a failure in one place: which video, which
    // error code, and what state the player was in when it reported it.
    console.error('[music] YouTube playback error', {
      code,
      reason,
      videoId: ytId,
      trackId: t?.id,
      trackTitle: t?.title,
      youtubeUrl: t?.youtubeUrl,
      retries: attempts,
      playerAttached: playerIsAttached(ytPlayerRef.current),
      apiReady: ytReady,
      isPlaying: musicPlayer.getState().isPlaying,
      status: musicPlayer.getState().status,
    });

    // Starting a song cuts off the video before it, and the player reports that
    // cut-off as an error of its own — which is why a song that plays perfectly
    // well on its own can still be blamed here. So recover first, with a brand
    // new player (a wedged iframe never heals), and only blame a video that
    // fails twice. The budget is per load, so this can never become a loop.
    // A video YouTube refuses to embed at all — and any refusal that arrives
    // from inside an embedded preview — will fail the same way every time, so
    // retrying it only delays the explanation.
    const refusal = code === 101 || code === 150 || code === 153;
    const inFrame = (() => {
      try { return window.top !== window.self; } catch (e) { return true; }
    })();

    if (ytId && attempts < 2 && !(refusal && inFrame)) {
      const next = attempts + 1;
      musicPlayer.setStatus('loading');
      // Let the interrupted load settle before asking again, otherwise the retry
      // lands on the same busy player and fails too.
      window.setTimeout(() => {
        if (!youTubeIsCurrent()) return;
        const current = musicPlayer.getState().track;
        if (!current || current.id !== t.id) return;
        loadYouTube(current, ytId, generationRef.current, { forceRebuild: true });
        ytRef.current.errorRetries = next;
      }, 600);
      return;
    }

    musicPlayer.setStatus('error', {
      kind: 'unavailable',
      message: refusal && inFrame
        ? `YouTube won't play inside this embedded preview (YouTube error ${code}). Open the app in its own browser tab and the song will play there.`
        : `This song won't play: ${reason} (YouTube error ${code}${ytId ? `, video ${ytId}` : ''}). Tap Play to try again, or ask an admin to upload the song as a file.`,
    });
  }

  function handleAudioError() {
    const audio = audioRef.current;
    const s = musicPlayer.getState();
    const t = s.track;
    if (!t || t.sourceType !== 'upload' || loadedUriRef.current !== t.audioFileUri) return;
    const code = audio?.error?.code;

    // A signed URL can lapse while the bar stays open: re-sign it and retry. The
    // budget is refilled by every real play, so it is bounded per failure and
    // can never turn into a retry loop.
    if (refreshRef.current < 2) {
      refreshRef.current += 1;
      clearWatchdog();
      const gen = ++generationRef.current;
      if (uploadRef.current.url) uploadRef.current = { ...uploadRef.current, url: null };
      // A lapsed link must not cost the student their song: re-sign it and keep
      // playing. A pause they asked for stays a pause.
      const resume = s.isPlaying || s.status === 'playing' || s.status === 'loading';
      loadUploadSource(t, gen, { forceFresh: true, resume });
      return;
    }

    // The numeric code says exactly what went wrong, so a report can be acted on.
    const reasons = {
      1: 'playback was stopped',
      2: 'the network dropped',
      3: 'the audio file is damaged',
      4: 'the audio file is missing, or this browser cannot play its format',
    };
    const reason = reasons[code] || 'the audio could not be loaded';
    console.error('[music] Audio playback error', {
      code,
      reason,
      trackId: t.id,
      trackTitle: t.title,
      networkState: audio?.networkState,
      readyState: audio?.readyState,
    });
    musicPlayer.setStatus('error', {
      kind: 'unavailable',
      message: `This song won't play: ${reason} (audio error ${code ?? 'unknown'}). Ask an admin to re-upload it, or tap Play to try again.`,
    });
  }

  function stopEverything() {
    generationRef.current += 1;
    clearWatchdog();
    clearPoll();
    pauseAudio();
    stopYouTube();
    mediaKindRef.current = null;
    refreshRef.current = 0;
    loggedRef.current = null;
    musicPlayer.stop();
  }

  // ── lifecycle ─────────────────────────────────────────────
  // Load the YouTube IFrame API once through the shared readiness helper.
  useEffect(() => {
    let alive = true;
    loadYouTubeIframeApi()
      .then(() => { if (alive) setYtReady(true); })
      .catch(() => { if (alive) setYtFailed(true); });
    return () => { alive = false; };
  }, []);

  // React to the selected track. Runs again when the API becomes ready, which
  // is how a first-ever YouTube play is retried instead of being lost.
  useEffect(() => {
    const t = track;
    const gen = ++generationRef.current;
    clearWatchdog();

    const changedTrack = trackIdRef.current !== t?.id;
    const retrying = !changedTrack && lastRetryRef.current !== retryToken;
    trackIdRef.current = t?.id ?? null;
    lastRetryRef.current = retryToken;

    if (!t) return;

    if (t.sourceType === 'upload') {
      mediaKindRef.current = 'upload';
      uploadRef.current = { ...uploadRef.current, trackId: t.id };
      refreshRef.current = 0;
      pauseAudio(); // the previously loaded song stops immediately, not after the fetch
      stopYouTube(); // only one source may ever be playing
      loadUploadSource(t, gen, { forceFresh: retrying });
      return;
    }

    const ytId = parseYouTubeId(t.youtubeUrl);
    mediaKindRef.current = 'youtube';
    pauseAudio(); // never let uploaded audio and YouTube play together
    if (!ytId) {
      mediaKindRef.current = null;
      musicPlayer.setStatus('error', {
        kind: 'unavailable',
        message: `This song's video link can't be read${t.youtubeUrl ? ` (${t.youtubeUrl})` : ' — it is empty'}. Ask an admin to fix the link.`,
      });
      return;
    }
    if (!ytReady) {
      // The API can also land after the first check (or after a slow load).
      if (window.YT && window.YT.Player) {
        setYtReady(true);
        return;
      }
      if (ytFailed) {
        musicPlayer.setStatus('error', { kind: 'unavailable', message: "Couldn't start the video player. Reload the page and try again." });
      }
      return; // readiness flips → this effect runs again
    }
    // A Play tap on a player that is still there only starts it again: a reload
    // would throw away the tap the browser just granted playback for.
    if (retrying && youTubeIsCurrent() && playerIsAttached(ytPlayerRef.current)) {
      // A tap earns the song its full retry budget back.
      ytRef.current = { ...ytRef.current, loadedAt: Date.now(), errorRetries: 0 };
      applyYouTubeIntent(ytPlayerRef.current);
      armWatchdog(gen, 'youtube');
      return;
    }
    loadYouTube(t, ytId, gen);
  }, [track?.id, track?.sourceType, track?.audioFileUri, track?.youtubeUrl, ytReady, ytFailed, retryToken]);

  // React to play / pause intent.
  useEffect(() => {
    if (!track) return;
    if (track.sourceType === 'upload') {
      const audio = audioRef.current;
      if (!audio || loadedUriRef.current !== track.audioFileUri) return; // the load owns starting it
      if (!isPlaying) clearWatchdog();
      applyUploadIntent(audio);
      return;
    }
    if (!youTubeIsCurrent()) return;
    if (!isPlaying) clearWatchdog();
    applyYouTubeIntent(ytPlayerRef.current);
  }, [isPlaying, status, track?.id, retryToken]);

  // Apply a pending seek.
  useEffect(() => {
    applyPendingSeek();
  }, [pendingSeek, track?.id, status]);

  // Apply mute with each player's own API.
  useEffect(() => {
    mutedRef.current = muted;
    applyMute();
  }, [muted, ytReady, track?.id]);

  // Unlock sound on the first tap anywhere in the app. Headset and tablet
  // browsers only allow audio that begins inside a gesture; the player instead
  // starts it after the signed-URL request, so without this the Play button can
  // look like it does nothing. Harmless once a real source has been loaded.
  useEffect(() => {
    const unlock = () => {
      const audio = audioRef.current;
      if (!audio || audio.src) return;
      try {
        audio.src = SILENT_WAV;
        const attempt = audio.play();
        if (attempt && typeof attempt.then === 'function') {
          attempt.then(() => audio.pause()).catch(() => {});
        }
      } catch (e) { /* nothing to unlock */ }
    };
    const events = ['pointerdown', 'touchstart', 'click'];
    events.forEach((ev) => document.addEventListener(ev, unlock, { capture: true, once: true }));
    return () => events.forEach((ev) => document.removeEventListener(ev, unlock, true));
  }, []);

  // A different student on the same device must never inherit playback.
  useEffect(() => {
    if (profileIdRef.current === profile?.id) return;
    profileIdRef.current = profile?.id;
    stopEverything();
  }, [profile?.id]);

  // Tear the player down with the app: timers, player and pending work.
  useEffect(() => () => {
    generationRef.current += 1;
    clearWatchdog();
    clearPoll();
    pauseAudio();
    try { ytPlayerRef.current?.destroy?.(); } catch (e) { /* already gone */ }
    ytPlayerRef.current = null;
    musicPlayer.stop();
  }, []);

  // ── controls ──────────────────────────────────────────────
  // A phone or tablet only starts a video inside a real tap. The play intent
  // reaches the player through a state update, which is no longer part of that
  // tap — which is why the browser reports it as blocked. So the tap starts the
  // media here too, synchronously, inside the handler.
  function startFromGesture() {
    const t = musicPlayer.getState().track;
    if (!t) return;
    if (t.sourceType === 'upload') {
      const audio = audioRef.current;
      if (!audio || loadedUriRef.current !== t.audioFileUri) return;
      const attempt = audio.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
      return;
    }
    if (!youTubeIsCurrent()) return;
    try { ytPlayerRef.current?.playVideo?.(); } catch (e) { /* player not ready yet */ }
  }

  const toggle = () => {
    // From an error or a finished song, Play is the retry / replay affordance.
    if (status === 'error' || status === 'ended') {
      startFromGesture();
      musicPlayer.resume();
      return;
    }
    if (isPlaying) musicPlayer.pause();
    else {
      startFromGesture();
      musicPlayer.resume();
    }
  };

  const beginSeek = (value) => {
    // The thumb can't be dragged into a cut part either — it lands at its end.
    seekingRef.current = true;
    setSeeking(clampToPlayable(musicPlayer.getState().track, value));
  };

  const commitSeek = (value) => {
    seekingRef.current = false;
    setSeeking(null);
    musicPlayer.seek(value);
  };

  const isLoading = status === 'loading';
  const hasError = status === 'error' && !!error;

  // Everything the two media elements need, so the bar only has to place them.
  const audioProps = {
    ref: audioRef,
    onPlaying: () => {
      if (!uploadIsCurrent()) return;
      clearWatchdog();
      refreshRef.current = 0; // a later lapsed link can heal again
      musicPlayer.setStatus('playing');
    },
    onWaiting: () => {
      if (uploadIsCurrent() && musicPlayer.getState().status !== 'error') musicPlayer.setStatus('loading');
    },
    onPause: () => {
      if (uploadIsCurrent() && musicPlayer.getState().status !== 'error') musicPlayer.setStatus('paused');
    },
    onEnded: () => {
      if (!uploadIsCurrent()) return;
      clearWatchdog();
      loggedRef.current = null; // a replay counts as a new play
      musicPlayer.setStatus('ended');
      writeLog('complete');
      musicPlayer.advance(); // Repeat loops here; otherwise the next song starts
    },
    onTimeUpdate: (e) => {
      if (!uploadIsCurrent() || seekingRef.current) return;
      // A cut part is never heard: the timer skips over it, and the song can
      // never be dragged back before its start.
      const time = e.target.currentTime;
      const at = clampToPlayable(musicPlayer.getState().track, time);
      if (Math.abs(at - time) > 0.05) {
        try { e.target.currentTime = at; } catch (err) { /* ignore */ }
        musicPlayer.setTime(at);
        return;
      }
      musicPlayer.setTime(time);
    },
    onSeeked: (e) => {
      // Enforce the trim even on a paused song, where no timeupdate arrives.
      if (!uploadIsCurrent()) return;
      const at = clampToPlayable(musicPlayer.getState().track, e.target.currentTime);
      if (Math.abs(at - e.target.currentTime) > 0.05) {
        try { e.target.currentTime = at; } catch (err) { /* ignore */ }
        musicPlayer.setTime(at);
      }
    },
    onLoadedMetadata: (e) => {
      if (!uploadIsCurrent()) return;
      if (isFinite(e.target.duration)) musicPlayer.setDuration(e.target.duration);
      applyStartTime(e.target);
      applyPendingSeek();
    },
    onError: () => { if (uploadIsCurrent()) handleAudioError(); },
  };

  return {
    track,
    isPlaying,
    currentTime: state.currentTime,
    duration: state.duration,
    status,
    error,
    isLoading,
    hasError,
    muted,
    setMuted,
    repeat: state.repeat,
    toggleRepeat: () => musicPlayer.setRepeat(!musicPlayer.getState().repeat),
    seeking,
    beginSeek,
    commitSeek,
    toggle,
    stopEverything,
    media: { audioProps, hostProps: { ref: hostRef } },
  };
}