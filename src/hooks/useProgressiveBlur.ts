import { useEffect, useState } from 'react';

import {
  bakeProgressiveBlur,
  type ProgressiveBlurTextures,
} from '../lib/progressive-blur';

/**
 * Returns cached two-band (`softUrl` + `deepUrl`) pre-baked progressive blur
 * textures for a cover URL, or `null` while loading / unavailable.
 */
export default function useProgressiveBlur(
  coverUrl: string | null,
): ProgressiveBlurTextures | null {
  const [textures, setTextures] = useState<ProgressiveBlurTextures | null>(
    null,
  );

  useEffect(() => {
    if (!coverUrl) {
      setTextures(null);
      return;
    }

    let cancelled = false;
    void bakeProgressiveBlur(coverUrl).then((result) => {
      if (!cancelled) {
        setTextures(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  return textures;
}
