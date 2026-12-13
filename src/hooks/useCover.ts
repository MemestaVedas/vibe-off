import { useEffect, useState } from 'react';

import type { Track } from '../generated/typings';
import { getCachedCover, getCover } from '../lib/cover';

/**
 * Given a track (or null), get its associated cover as an Image src.
 * Pass `enabled = false` to defer IPC until a card enters the viewport.
 */
export default function useCover(
  track: Track | null,
  enabled = true,
): string | null {
  const trackPath = track?.path ?? null;
  const cached = trackPath != null ? getCachedCover(trackPath) : null;
  const [coverPath, setCoverPath] = useState<string | null>(cached ?? null);

  useEffect(() => {
    if (trackPath == null) {
      setCoverPath(null);
      return;
    }

    const syncCached = getCachedCover(trackPath);
    if (syncCached !== undefined) {
      setCoverPath(syncCached);
      return;
    }

    if (!enabled) {
      return;
    }

    let cancelled = false;
    const refreshCover = async () => {
      const cover = await getCover(trackPath);
      if (!cancelled) {
        setCoverPath(cover);
      }
    };

    void refreshCover();
    return () => {
      cancelled = true;
    };
  }, [trackPath, enabled]);

  return coverPath;
}
