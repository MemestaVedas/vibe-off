import { t } from '@lingui/core/macro';

import type { AppCacheEntryInput, Track } from '../generated/typings';
import DatabaseBridge from './bridge-database';
import { runAllCacheResets } from './cache-registry';
import { clearCoverCache, getCover, precacheCovers } from './cover';
import {
  applyDynamicPalette,
  clearDirtySeedEntries,
  extractSeedFromCoverUrl,
  getDirtySeedEntries,
  getLastAppliedSeed,
  hydrateSeedCache,
} from './m3-palette';
import player from './player';
import toastManager from './toast-manager';
import useUIStore from './ui-store';

let hydrated = false;
let lastFlushedQueueVersion = -1;
let lastFlushedTrackId: string | null = null;
let lastFlushedCursor: number | null = null;
let lastFlushedPositionSecs = -1;
let lastFlushedPaletteHex: string | null = null;

/**
 * Hydrates in-memory cover seed caches from SQLite app_cache_entries.
 */
export async function hydrateAppCache(): Promise<void> {
  if (hydrated) return;
  hydrated = true;

  try {
    const entries = await DatabaseBridge.getAppCache();
    const seedEntries: Record<string, string | null> = {};

    for (const entry of entries) {
      if (entry.kind === 'palette_seed') {
        try {
          const parsed = JSON.parse(entry.value_json) as {
            seed: string | null;
          };
          seedEntries[entry.cache_key] = parsed.seed ?? null;
        } catch {
          // Ignore malformed entry
        }
      }
    }

    hydrateSeedCache(seedEntries);
  } catch {
    // Non-fatal: cache starts cold if DB isn't ready
  }
}

/**
 * Restores the last playing track, queue, position, and cover palette when
 * "Remember where you left off" is enabled.
 */
export async function restorePlaybackSession(): Promise<void> {
  try {
    const session = await DatabaseBridge.getPlaybackSession();
    if (!session || session.queue_ids.length === 0) {
      return;
    }

    // Don't clobber if playback already started (e.g. from file associations)
    if (player.getTrack() != null) {
      return;
    }

    const tracks = await DatabaseBridge.getTracks(session.queue_ids);
    if (tracks.length === 0) {
      return;
    }

    let cursor = session.queue_cursor ?? 0;
    if (session.track_id != null) {
      const idx = tracks.findIndex((item) => item.id === session.track_id);
      if (idx >= 0) {
        cursor = idx;
      }
    }

    if (session.palette_hex) {
      const { themeMode } = useUIStore.getState();
      applyDynamicPalette(session.palette_hex, themeMode);
    }

    player.restoreSession(tracks, cursor, session.position_secs);
    lastFlushedQueueVersion = player.getQueueVersion();
    lastFlushedTrackId = tracks[cursor]?.id ?? null;
    lastFlushedCursor = cursor;
    lastFlushedPositionSecs = session.position_secs;
    lastFlushedPaletteHex = session.palette_hex;
  } catch {
    // Non-fatal on startup
  }
}

/**
 * Flushes dirty cover palette seeds and changed playback session fields
 * to SQLite, skipping queue serialization unless queueVersion changed.
 */
export async function flushAppCacheAndSession(): Promise<void> {
  const dirtySeeds = getDirtySeedEntries();
  const batch: AppCacheEntryInput[] = dirtySeeds.map(({ key, seed }) => ({
    cache_key: key,
    kind: 'palette_seed',
    value_json: JSON.stringify({ seed }),
  }));

  const currentTrack = player.getTrack();
  const trackId = currentTrack?.id ?? null;
  const state = player.getState();
  const queueVersion = player.getQueueVersion();
  const positionSecs = player.getCurrentTime();
  const paletteHex = getLastAppliedSeed();

  const queueDirty = queueVersion !== lastFlushedQueueVersion;
  const scalarDirty =
    trackId !== lastFlushedTrackId ||
    state.queueCursor !== lastFlushedCursor ||
    paletteHex !== lastFlushedPaletteHex ||
    Math.abs(positionSecs - lastFlushedPositionSecs) >= 1.0;

  try {
    if (batch.length > 0) {
      await DatabaseBridge.upsertAppCacheBatch(batch);
      clearDirtySeedEntries();
    }

    if (queueDirty || scalarDirty) {
      await DatabaseBridge.savePlaybackSession({
        track_id: trackId,
        queue_ids: queueDirty ? state.queue.map((item) => item.id) : null,
        queue_cursor: state.queueCursor,
        position_secs: positionSecs,
        palette_hex: paletteHex,
      });

      lastFlushedQueueVersion = queueVersion;
      lastFlushedTrackId = trackId;
      lastFlushedCursor = state.queueCursor;
      lastFlushedPositionSecs = positionSecs;
      lastFlushedPaletteHex = paletteHex;
    }
  } catch {
    // Ignore errors during shutdown flush
  }
}

/**
 * Precaches covers (into app cache dir) and cover palettes for all tracks of a
 * favourited artist without touching music folders.
 */
export async function precacheFavouriteArtist(
  artistName: string,
  tracks: Track[],
): Promise<void> {
  if (tracks.length === 0) return;

  const uniquePaths = Array.from(new Set(tracks.map((tr) => tr.path)));
  await precacheCovers(uniquePaths);

  const cacheEntries: AppCacheEntryInput[] = [];
  const sampleCovers = tracks.slice(0, 12);
  for (const track of sampleCovers) {
    const coverUrl = await getCover(track.path);
    if (coverUrl) {
      const seed = await extractSeedFromCoverUrl(coverUrl);
      cacheEntries.push({
        cache_key: coverUrl,
        kind: 'palette_seed',
        value_json: JSON.stringify({ seed }),
      });
    }
  }

  if (cacheEntries.length > 0) {
    await DatabaseBridge.upsertAppCacheBatch(cacheEntries);
  }
  await DatabaseBridge.markArtistCached(artistName);

  toastManager.add({
    title: t`Cached covers and palettes for ${artistName} in app cache`,
    type: 'success',
  });
}

export async function clearAllAppCaches(): Promise<void> {
  runAllCacheResets();
  hydrated = false;
  await Promise.all([clearCoverCache(), DatabaseBridge.clearAppCache()]);
}
