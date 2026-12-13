import { describe, expect, test } from 'vite-plus/test';

import {
  contrastRatio,
  generateM3Scheme,
  hexToOklch,
  type ThemeMode,
} from '../m3-palette';

const SEEDS = [
  { name: 'red', hex: '#e53935' },
  { name: 'blue', hex: '#2979ff' },
  { name: 'green', hex: '#00c853' },
  { name: 'yellow', hex: '#ffca28' },
  { name: 'purple', hex: '#ab47bc' },
];

const MODES: ThemeMode[] = ['dark', 'amoled', 'light'];

describe('m3-palette', () => {
  test('generates all M3 and Energy tokens across modes and seeds', () => {
    for (const mode of MODES) {
      for (const seed of SEEDS) {
        const scheme = generateM3Scheme(seed.hex, mode);

        expect(scheme['--canvas']).toBeTruthy();
        expect(scheme['--md-sys-color-primary']).toBeTruthy();
        expect(scheme['--md-sys-color-secondary']).toBeTruthy();
        expect(scheme['--md-sys-color-tertiary']).toBeTruthy();
        expect(scheme['--md-sys-color-surface-container-highest']).toBeTruthy();
        expect(scheme['--md-sys-color-panel-base']).toBeTruthy();
        expect(scheme['--md-sys-color-energy-start']).toBeTruthy();
        expect(scheme['--md-sys-color-energy-end']).toBeTruthy();
        expect(scheme['--md-sys-color-energy-intersection']).toBeTruthy();
        expect(scheme['--md-sys-color-energy-wash']).toMatch(/^rgba\(/);
      }
    }
  });

  test('enforces >= 4.5:1 contrast for text/container pairs', () => {
    for (const mode of MODES) {
      for (const seed of SEEDS) {
        const scheme = generateM3Scheme(seed.hex, mode);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-surface'],
            scheme['--md-sys-color-surface-container-high'],
          ),
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-surface'],
            scheme['--md-sys-color-panel-base'],
          ),
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-surface-variant'],
            scheme['--md-sys-color-surface-container-high'],
          ),
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-primary'],
            scheme['--md-sys-color-primary'],
          ),
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-primary-container'],
            scheme['--md-sys-color-primary-container'],
          ),
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(
            scheme['--md-sys-color-on-secondary-container'],
            scheme['--md-sys-color-secondary-container'],
          ),
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('AMOLED mode uses pure #000000 canvas and lowest surface', () => {
    for (const seed of SEEDS) {
      const scheme = generateM3Scheme(seed.hex, 'amoled');
      expect(scheme['--canvas']).toBe('#000000');
      expect(scheme['--md-sys-color-surface-container-lowest']).toBe('#000000');
    }
  });

  test('hue-shifts energy-end relative to energy-start', () => {
    for (const seed of SEEDS) {
      const scheme = generateM3Scheme(seed.hex, 'dark');
      const startH = hexToOklch(scheme['--md-sys-color-energy-start']).h;
      const endH = hexToOklch(scheme['--md-sys-color-energy-end']).h;
      const delta = Math.abs(endH - startH);
      const circularDelta = Math.min(delta, 360 - delta);
      expect(circularDelta).toBeGreaterThan(10);
    }
  });
});
