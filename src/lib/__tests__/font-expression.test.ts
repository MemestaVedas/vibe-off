import { describe, expect, test } from 'vite-plus/test';

import type { UnitFontProfile } from '../../generated/typings';
import { resolveFontExpression } from '../font-expression';

describe('resolveFontExpression', () => {
  test('gives Printemps rounded heavy axes', () => {
    const res = resolveFontExpression({
      title: 'Love marginal',
      artist: 'Printemps',
    });
    expect(res.profileId).toBe('unit:printemps');
    expect(res.axes.rond).toBe(100);
    expect(res.axes.wght).toBeGreaterThanOrEqual(800);
    expect(res.axes.slnt).toBe(0);
  });

  test('gives BiBi sharp angled axes and lily white thin italic axes', () => {
    const bibi = resolveFontExpression({
      title: 'Cutie Panther',
      artist: 'BiBi',
    });
    expect(bibi.profileId).toBe('unit:bibi');
    expect(bibi.axes.rond).toBe(0);
    expect(bibi.axes.slnt).toBeLessThan(0);

    const lily = resolveFontExpression({
      title: 'Shunjou Romantic',
      artist: 'lily white',
    });
    expect(lily.profileId).toBe('unit:lily-white');
    expect(lily.axes.wght).toBeLessThan(450);
    expect(lily.axes.slnt).toBeLessThan(0);
  });

  test('honors imported pack fontAxes over built-in presets', () => {
    const unitProfiles: UnitFontProfile[] = [
      {
        unitId: 'll-printemps',
        name: 'Printemps',
        aliases: ['プランタン'],
        colorCanonical: '#FF9EBE',
        fontAxes: { wght: 900, wdth: 120, rond: 88, slnt: -2, grad: null },
      },
    ];

    const res = resolveFontExpression({
      artist: 'プランタン',
      unitProfiles,
    });
    expect(res.profileId).toBe('pack:ll-printemps');
    expect(res.axes.wght).toBe(900);
    expect(res.axes.rond).toBe(88);
    expect(res.axes.slnt).toBe(-2);
  });

  test('shifts roundness for happy/peace words and sharpens gritty tones', () => {
    const happy = resolveFontExpression({
      title: 'Happy Peace Maker',
      artist: 'Someone',
    });
    expect(happy.profileId).toBe('mood:bubbly');
    expect(happy.axes.rond).toBeGreaterThanOrEqual(90);

    const gritty = resolveFontExpression({
      title: 'Magia',
      artist: 'Ave Mujica',
    });
    expect(gritty.profileId).toBe('mood:gritty');
    expect(gritty.axes.rond).toBe(0);
    expect(gritty.axes.slnt).toBeLessThan(0);
  });

  test('falls back to balanced default when no unit or mood matches', () => {
    const fallback = resolveFontExpression({
      title: 'Untitled Track',
      artist: 'Studio Session',
    });
    expect(fallback.profileId).toBe('default');
    expect(fallback.axes.rond).toBe(40);
    expect(fallback.axes.slnt).toBe(0);
  });
});
