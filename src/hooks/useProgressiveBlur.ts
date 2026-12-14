import { useEffect, useState } from 'react';

import {
  bakeProgressiveBlur,
  bakeStageAtmosphere,
  type ProgressiveBlurTextures,
  type StageAtmosphere,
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

/**
 * Returns the cached 96x96 ambient cloud texture + 3-color Apple Music wash
 * and contrast-guarded foreground/surface tokens for the fullscreen stage.
 */
export function useStageAtmosphere(
  coverUrl: string | null,
): StageAtmosphere | null {
  const [atmosphere, setAtmosphere] = useState<StageAtmosphere | null>(null);

  useEffect(() => {
    if (!coverUrl) {
      setAtmosphere(null);
      return;
    }

    let cancelled = false;
    void bakeStageAtmosphere(coverUrl).then((result) => {
      if (!cancelled) {
        setAtmosphere(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  return atmosphere;
}
