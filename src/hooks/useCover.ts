import { useEffect, useState } from 'react';

import type { Track } from '../generated/typings';
import { getCover } from '../lib/cover';

/**
 * Given a track (or null), get its associated cover as an Image src.
 */
export default function useCover(track: Track | null): string | null {
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const trackPath = track?.path ?? null;

  useEffect(() => {
    if (trackPath == null) {
      setCoverPath(null);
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
  }, [trackPath]);

  return coverPath;
}
