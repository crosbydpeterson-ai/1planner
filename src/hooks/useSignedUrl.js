import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

/**
 * Signed URLs for this app's private files, shared by every consumer.
 *
 * One module-level cache (and one in-flight map) means a file is signed once
 * even when a cover is shown in a grid, in the player bar and in a Home widget
 * at the same time, and the music player reuses the same cached URL for audio.
 *
 * A signed URL expires, so the cache remembers WHEN it expires and signs the
 * file again before that happens. Handing out a dead URL is what made a song
 * play once and then fail until the page was reloaded: the player kept reusing
 * a link that had already lapsed.
 *
 * `invalidateSignedUrl` lets the player drop a URL it could not use and ask for
 * a fresh one — deliberately a bounded retry, never a loop.
 */
const TTL_SECONDS = 3600; // the longest lifetime the platform signs for
const STALE_MS = 120_000; // re-sign this long before it actually expires

const cache = new Map(); // file uri -> { url, expiresAt }
const inflight = new Map(); // file uri -> Promise<string>

const isFresh = (entry) => !!entry && entry.expiresAt - STALE_MS > Date.now();

export function getSignedUrl(fileUri) {
  if (!fileUri) return Promise.reject(new Error('No file uri'));
  const cached = cache.get(fileUri);
  if (isFresh(cached)) return Promise.resolve(cached.url);
  const existing = inflight.get(fileUri);
  if (existing) return existing;

  const request = base44.integrations.Core.CreateFileSignedUrl({
    file_uri: fileUri,
    expires_in: TTL_SECONDS,
  })
    .then(({ signed_url }) => {
      inflight.delete(fileUri);
      cache.set(fileUri, { url: signed_url, expiresAt: Date.now() + TTL_SECONDS * 1000 });
      return signed_url;
    })
    .catch((err) => {
      inflight.delete(fileUri);
      throw err;
    });

  inflight.set(fileUri, request);
  return request;
}

/** Drop a cached URL so the next request signs the file again. */
export function invalidateSignedUrl(fileUri) {
  if (!fileUri) return;
  cache.delete(fileUri);
  inflight.delete(fileUri);
}

export function useSignedUrl(uri) {
  const [url, setUrl] = useState(() => {
    const cached = uri ? cache.get(uri) : null;
    return isFresh(cached) ? cached.url : null;
  });

  useEffect(() => {
    if (!uri) { setUrl(null); return; }
    const cached = cache.get(uri);
    if (isFresh(cached)) { setUrl(cached.url); return; }
    let cancelled = false;
    getSignedUrl(uri)
      .then((signed) => { if (!cancelled) setUrl(signed); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [uri]);

  return url;
}