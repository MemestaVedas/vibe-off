import { useEffect, useState } from 'react';

import type { Track } from '../generated/typings';
import {
  type CoverSize,
  getCachedCover,
  getCover,
  subscribeCoverChange,
} from '../lib/cover';

/**
 * Given a track (or null), get its associated cover as an Image src.
 * Pass `enabled = false` to defer IPC until a card enters the viewport.
 * Defaults to `'thumb'` (256px WebP/JPEG) for fast list/grid rendering;
 * pass `'full'` or `'stage'` for hero/fullscreen surfaces.
 */
export default function useCover(
  track: Track | null,
  enabled = true,
  size: CoverSize = 'thumb',
): string | null {
  const trackPath = track?.path ?? null;
  const cached = trackPath != null ? getCachedCover(trackPath, size) : null;
  const [coverPath, setCoverPath] = useState<string | null>(cached ?? null);

  useEffect(() => {
    if (trackPath == null) {
      setCoverPath(null);
      return;
    }

    const unsubscribe = subscribeCoverChange(
      trackPath,
      (nextUrl) => {
        setCoverPath(nextUrl);
      },
      size,
    );

    const syncCached = getCachedCover(trackPath, size);
    if (syncCached !== undefined) {
      setCoverPath(syncCached);
      return unsubscribe;
    }

    if (!enabled) {
      return unsubscribe;
    }

    let cancelled = false;
    const refreshCover = async () => {
      const cover = await getCover(trackPath, size);
      if (!cancelled) {
        setCoverPath(cover);
      }
    };

    void refreshCover();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [trackPath, enabled, size]);

  return coverPath;
}
