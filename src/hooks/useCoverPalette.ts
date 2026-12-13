import type React from 'react';
import { useEffect, useMemo, useState } from 'react';

import {
  extractSeedFromCoverUrl,
  generateHeroPalette,
  generateTilePalette,
  type HeroPalette,
  type TilePalette,
} from '../lib/m3-palette';
import useUIStore from '../lib/ui-store';

export function heroPaletteToStyle(
  palette: HeroPalette | null,
): React.CSSProperties | undefined {
  if (!palette) {
    return undefined;
  }

  return {
    '--hero-bg': palette.pageBg,
    '--hero-top': palette.heroGradientTop,
    '--hero-accent': palette.heroAccent,
    '--hero-chip-bg': palette.chipBg,
    '--hero-chip-fg': palette.chipFg,
    '--hero-play-bg': palette.playBg,
    '--hero-play-fg': palette.playFg,
    '--hero-action-bg': palette.actionBg,
    '--hero-action-hover-bg': palette.actionHoverBg,
    '--hero-action-fg': palette.actionFg,
    '--hero-row-bg': palette.rowBg,
    '--hero-row-hover-bg': palette.rowHoverBg,
    '--hero-row-playing-bg': palette.rowPlayingBg,
    '--hero-row-playing-fg': palette.rowPlayingFg,
    '--hero-fg': palette.fg,
    '--hero-fg-muted': palette.fgMuted,
    '--hero-search-bg': palette.searchBg,
  } as React.CSSProperties;
}

export type CoverPaletteResult = {
  seedHex: string | null;
  tilePalette: TilePalette | null;
  heroPalette: HeroPalette | null;
};

/**
 * Extracts a cover's dominant OKLCH seed color and derives Sosu-style tile
 * and dissolved-hero palettes for the active theme mode.
 */
export default function useCoverPalette(
  coverUrl: string | null,
  enabled = true,
): CoverPaletteResult {
  const themeMode = useUIStore((state) => state.themeMode);
  const [seedHex, setSeedHex] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || coverUrl == null) {
      setSeedHex(null);
      return;
    }

    let cancelled = false;
    void extractSeedFromCoverUrl(coverUrl).then((hex) => {
      if (!cancelled) {
        setSeedHex(hex);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [coverUrl, enabled]);

  return useMemo(() => {
    if (seedHex == null) {
      return { seedHex: null, tilePalette: null, heroPalette: null };
    }

    return {
      seedHex,
      tilePalette: generateTilePalette(seedHex, themeMode),
      heroPalette: generateHeroPalette(seedHex, themeMode),
    };
  }, [seedHex, themeMode]);
}
