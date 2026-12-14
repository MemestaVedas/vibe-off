import { t } from '@lingui/core/macro';

import type { AppCacheEntryInput, Track } from '../generated/typings';
import DatabaseBridge from './bridge-database';
import { clearCoverCache, getCover, precacheCovers } from './cover';
import { clearUpscaledCoverCache } from './cover-upscaler';
import { resolveFontExpression } from './font-expression';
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
      const { themeMode, amoled } = useUIStore.getState();
      const effectiveMode =
        themeMode === 'dark' && amoled ? 'amoled' : themeMode;
      applyDynamicPalette(session.palette_hex, effectiveMode);
    }

    player.restoreSession(tracks, cursor, session.position_secs);
  } catch {
    // Non-fatal on startup
  }
}

/**
 * Flushes dirty cover palette seeds, active track font profile, and playback
 * session (song, queue, position, palette hex) to the app-local SQLite cache.
 */
export async function flushAppCacheAndSession(): Promise<void> {
  const dirtySeeds = getDirtySeedEntries();
  const batch: AppCacheEntryInput[] = dirtySeeds.map(({ key, seed }) => ({
    cache_key: key,
    kind: 'palette_seed',
    value_json: JSON.stringify({ seed }),
  }));

  const currentTrack = player.getTrack();
  if (currentTrack != null) {
    const expr = resolveFontExpression({
      title: currentTrack.title,
      artist: currentTrack.artists.join(', '),
      album: currentTrack.album,
      genres: currentTrack.genres,
    });
    batch.push({
      cache_key: `font:track:${currentTrack.id}`,
      kind: 'font_profile',
      value_json: JSON.stringify({
        profileId: expr.profileId,
        axes: expr.axes,
      }),
    });
  }

  try {
    if (batch.length > 0) {
      await DatabaseBridge.upsertAppCacheBatch(batch);
      clearDirtySeedEntries();
    }

    const state = player.getState();
    await DatabaseBridge.savePlaybackSession({
      track_id: currentTrack?.id ?? null,
      queue_ids: state.queue.map((item) => item.id),
      queue_cursor: state.queueCursor,
      position_secs: player.getCurrentTime(),
      palette_hex: getLastAppliedSeed(),
    });
  } catch {
    // Ignore errors during shutdown flush
  }
}

/**
 * Precaches covers (into app cache dir), cover palettes, font profiles, and
 * lyrics metadata for all tracks of a favourited artist without touching music folders.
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
    const expr = resolveFontExpression({
      title: track.title,
      artist: track.artists.join(', '),
      album: track.album,
      genres: track.genres,
    });
    cacheEntries.push({
      cache_key: `font:artist:${artistName}:${track.id}`,
      kind: 'font_profile',
      value_json: JSON.stringify({
        profileId: expr.profileId,
        axes: expr.axes,
      }),
    });
  }

  if (cacheEntries.length > 0) {
    await DatabaseBridge.upsertAppCacheBatch(cacheEntries);
  }
  await DatabaseBridge.markArtistCached(artistName);

  toastManager.add({
    title: t`Cached covers, palettes, and fonts for ${artistName} in app cache`,
    type: 'success',
  });
}

export async function clearAllAppCaches(): Promise<void> {
  await Promise.all([clearCoverCache(), DatabaseBridge.clearAppCache()]);
  clearUpscaledCoverCache();
  clearDirtySeedEntries();
}
