import { describe, expect, test } from 'vite-plus/test';

import { contrastRatio } from '../m3-palette';
import { deriveStageAtmosphereFromColors } from '../progressive-blur';

const ARCHETYPES = [
  {
    name: 'warm pink / coral (Cloud 9)',
    raw: {
      dominant: '#f04c92',
      vibrant: '#ff82b8',
      highlight: '#ffb6d8',
      deep: '#7a1142',
    },
    expectedPolarity: 'light-text' as const,
    expectedTextShadow: '0 2px 16px rgba(0, 0, 0, 0.28)',
  },
  {
    name: 'bright sky + vibrant anime (Cutie Panther)',
    raw: {
      dominant: '#42a5f5',
      vibrant: '#c2255c',
      highlight: '#ffe066',
      deep: '#241838',
    },
    expectedPolarity: 'light-text' as const,
    expectedTextShadow: '0 2px 16px rgba(0, 0, 0, 0.28)',
  },
  {
    name: 'dark / high-contrast',
    raw: {
      dominant: '#181a24',
      vibrant: '#d93829',
      highlight: '#e67e22',
      deep: '#090a0f',
    },
    expectedPolarity: 'light-text' as const,
    expectedTextShadow: '0 2px 16px rgba(0, 0, 0, 0.28)',
  },
  {
    name: 'light pastel (AiScReam)',
    raw: {
      dominant: '#d4ecff',
      vibrant: '#ffd6e7',
      highlight: '#fff2cc',
      deep: '#c7d8ff',
    },
    expectedPolarity: 'dark-text' as const,
    expectedTextShadow: 'none',
  },
  {
    name: 'monochrome / greyscale',
    raw: {
      dominant: '#555555',
      vibrant: '#888888',
      highlight: '#a0a0a0',
      deep: '#1e1e1e',
    },
    expectedPolarity: 'light-text' as const,
    expectedTextShadow: '0 2px 16px rgba(0, 0, 0, 0.28)',
  },
];

describe('progressive-blur stage atmosphere', () => {
  test('maintains >= 4.5:1 text/muted/accent contrast across all 4 chromatic mesh blobs for every cover archetype', () => {
    for (const archetype of ARCHETYPES) {
      const result = deriveStageAtmosphereFromColors(archetype.raw);

      expect(result.polarity).toBe(archetype.expectedPolarity);
      expect(result.textShadow).toBe(archetype.expectedTextShadow);

      const blobs = [
        result.dominant,
        result.vibrant,
        result.highlight,
        result.deep,
      ];
      for (const blob of blobs) {
        expect(blob).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrastRatio(result.fg, blob)).toBeGreaterThanOrEqual(6.5);
        expect(contrastRatio(result.fgMuted, blob)).toBeGreaterThanOrEqual(4.5);
      }

      expect(result.solid).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrastRatio(result.fg, result.solid)).toBeGreaterThanOrEqual(
        5.0,
      );
      expect(
        contrastRatio(result.fgMuted, result.solid),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(result.accentBg, result.solid),
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(result.accentFg, result.accentBg),
      ).toBeGreaterThanOrEqual(4.5);

      // Blobs should remain chromatically distinct rather than collapsing to one flat color
      expect(new Set(blobs).size).toBeGreaterThanOrEqual(3);
      expect(result.dominant).not.toBe(result.deep);
    }
  });
});
