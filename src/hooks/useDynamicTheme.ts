import { useEffect, useRef } from 'react';

import { DEFAULT_MAIN_COLOR } from '../api/SettingsAPI';
import {
  applyDynamicPalette,
  extractSeedFromCoverUrl,
} from '../lib/m3-palette';
import useUIStore from '../lib/ui-store';
import useCover from './useCover';
import usePlayingTrack from './usePlayingTrack';

/**
 * Drives the whole UI's Material 3 + Google Energy color tokens from the playing
 * track's cover art, falling back cleanly to the App seed color when nothing
 * plays or extraction returns null (greyscale / missing cover).
 */
export default function useDynamicTheme(): void {
  const playingTrack = usePlayingTrack();
  const coverUrl = useCover(playingTrack);
  const themeMode = useUIStore((state) => state.themeMode);
  const appSeedColor = useUIStore((state) => state.appSeedColor);
  const requestCounterRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestCounterRef.current;
    const fallbackSeed = appSeedColor || DEFAULT_MAIN_COLOR;

    if (coverUrl == null) {
      applyDynamicPalette(fallbackSeed, themeMode);
      return;
    }

    void extractSeedFromCoverUrl(coverUrl).then((extractedSeed) => {
      if (requestId !== requestCounterRef.current) {
        return;
      }
      applyDynamicPalette(extractedSeed ?? fallbackSeed, themeMode);
    });
  }, [coverUrl, themeMode, appSeedColor]);
}
