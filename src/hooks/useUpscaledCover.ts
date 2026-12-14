import { useEffect, useState } from 'react';

import {
  getCachedUpscaledCover,
  upscaleCoverForStage,
} from '../lib/cover-upscaler';

/**
 * Returns a neural-upscaled (or cached) URL for low-resolution fullscreen
 * covers when `enabled` is true, falling back to `coverUrl` immediately while
 * processing or whenever upscaling is unnecessary/unavailable.
 */
export default function useUpscaledCover(
  coverUrl: string | null,
  trackPath: string | null,
  enabled: boolean,
): string | null {
  const [resolved, setResolved] = useState<{
    source: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    if (!coverUrl || !enabled) {
      return;
    }

    const cached = getCachedUpscaledCover(coverUrl);
    if (cached !== undefined) {
      setResolved({ source: coverUrl, url: cached });
      return;
    }

    let cancelled = false;
    void upscaleCoverForStage(coverUrl, { trackPath }).then((url) => {
      if (!cancelled) {
        setResolved({ source: coverUrl, url });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [coverUrl, trackPath, enabled]);

  if (!coverUrl) {
    return null;
  }
  if (!enabled) {
    return coverUrl;
  }

  const syncCached = getCachedUpscaledCover(coverUrl);
  if (syncCached !== undefined) {
    return syncCached;
  }

  if (resolved && resolved.source === coverUrl) {
    return resolved.url;
  }

  return coverUrl;
}
