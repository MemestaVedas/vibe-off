import { describe, expect, test } from 'vite-plus/test';

import {
  clearUpscaledCoverCache,
  computeNeuralOutputSize,
  computeTileGrid,
  computeUpscalePlan,
  getCachedUpscaledCover,
  NEURAL_FIXED_TILE_DIM,
  selectPreloadCandidates,
  UPSCALE_MAX_FACTOR,
} from '../cover-upscaler';

describe('cover-upscaler plan & cache', () => {
  test('skips upscaling for high-resolution covers (>= 1000px)', () => {
    for (const dim of [1000, 1400, 3000]) {
      const plan = computeUpscalePlan(dim, dim, 1200);
      expect(plan.shouldUpscale).toBe(false);
      expect(plan.dstWidth).toBe(dim);
      expect(plan.dstHeight).toBe(dim);
      expect(plan.scale).toBe(1);
    }
  });

  test('upscales typical 500px-600px covers to target dimension with adaptive RCAS sharpness', () => {
    const plan600 = computeUpscalePlan(600, 600, 1200);
    expect(plan600.shouldUpscale).toBe(true);
    expect(plan600.dstWidth).toBe(1200);
    expect(plan600.dstHeight).toBe(1200);
    expect(plan600.scale).toBe(2);
    expect(plan600.rcasSharpness).toBeCloseTo(0.72, 4);

    const plan500 = computeUpscalePlan(500, 500, 1200);
    expect(plan500.shouldUpscale).toBe(true);
    expect(plan500.dstWidth).toBe(1200);
    expect(plan500.dstHeight).toBe(1200);
    expect(plan500.scale).toBeCloseTo(2.4, 4);
    expect(plan500.rcasSharpness).toBeGreaterThan(0.52);
    expect(plan500.rcasSharpness).toBeLessThan(0.72);
  });

  test('caps upscaling of ultra-small covers at UPSCALE_MAX_FACTOR with gentler sharpness', () => {
    const plan300 = computeUpscalePlan(300, 300, 1200);
    expect(plan300.shouldUpscale).toBe(true);
    expect(plan300.scale).toBe(UPSCALE_MAX_FACTOR);
    expect(plan300.dstWidth).toBe(900);
    expect(plan300.dstHeight).toBe(900);
    expect(plan300.rcasSharpness).toBeCloseTo(0.52, 4);
  });

  test('preserves aspect ratio for non-square covers', () => {
    const planWide = computeUpscalePlan(900, 600, 1200);
    expect(planWide.shouldUpscale).toBe(true);
    expect(planWide.scale).toBe(2);
    expect(planWide.dstWidth).toBe(1800);
    expect(planWide.dstHeight).toBe(1200);

    const planUltraWide = computeUpscalePlan(1600, 400, 1200);
    expect(planUltraWide.shouldUpscale).toBe(true);
    expect(planUltraWide.dstWidth).toBeLessThanOrEqual(2048);
    expect(planUltraWide.dstHeight).toBeLessThanOrEqual(2048);
  });

  test('rejects invalid or tiny dimensions', () => {
    for (const [w, h] of [
      [0, 0],
      [16, 16],
      [-100, 500],
    ]) {
      const plan = computeUpscalePlan(w, h, 1200);
      expect(plan.shouldUpscale).toBe(false);
    }
  });

  test('returns undefined on cold cache and clears cleanly', () => {
    clearUpscaledCoverCache();
    expect(
      getCachedUpscaledCover('https://example.com/cover.jpg', 1200),
    ).toBeUndefined();
  });

  test('computes overlapping 256x256 tile grids with clamped padding', () => {
    const tiles500 = computeTileGrid(500, 500, 256, 16);
    expect(tiles500).toHaveLength(4);
    expect(tiles500[0]).toEqual({
      x0: 0,
      y0: 0,
      x1: 256,
      y1: 256,
      px0: 0,
      py0: 0,
      px1: 272,
      py1: 272,
    });
    expect(tiles500[3]).toEqual({
      x0: 256,
      y0: 256,
      x1: 500,
      y1: 500,
      px0: 240,
      py0: 240,
      px1: 500,
      py1: 500,
    });

    const tilesRect = computeTileGrid(300, 200, 256, 16);
    expect(tilesRect).toHaveLength(2);
    expect(tilesRect[1]).toEqual({
      x0: 256,
      y0: 0,
      x1: 300,
      y1: 200,
      px0: 240,
      py0: 0,
      px1: 300,
      py1: 200,
    });
  });

  test('defaults computeTileGrid to 200x200 tiles with 12px padding and fixed 224x224 tensor size', () => {
    expect(NEURAL_FIXED_TILE_DIM).toBe(224);
    const defaultTiles = computeTileGrid(500, 500);
    expect(defaultTiles).toHaveLength(9);
    expect(defaultTiles[0]).toEqual({
      x0: 0,
      y0: 0,
      x1: 200,
      y1: 200,
      px0: 0,
      py0: 0,
      px1: 212,
      py1: 212,
    });
    expect(defaultTiles[8]).toEqual({
      x0: 400,
      y0: 400,
      x1: 500,
      y1: 500,
      px0: 388,
      py0: 388,
      px1: 500,
      py1: 500,
    });
  });

  test('caps neural 4x output dimensions proportionally at 1600px', () => {
    expect(computeNeuralOutputSize(300, 300)).toEqual({
      width: 1200,
      height: 1200,
    });
    expect(computeNeuralOutputSize(500, 500)).toEqual({
      width: 1600,
      height: 1600,
    });
    expect(computeNeuralOutputSize(600, 400)).toEqual({
      width: 1600,
      height: 1067,
    });
  });

  test('selects current track (high) and next 2 distinct-album tracks (low) for preloading', () => {
    const makeTrack = (
      id: string,
      album: string,
      albumArtist = 'Artist A',
    ) => ({
      path: `/music/${id}.flac`,
      album,
      album_artist: albumArtist,
      artists: [albumArtist],
    });

    const t0 = makeTrack('1', 'Album 1');
    const t1SameAlbum = makeTrack('2', 'Album 1');
    const t2 = makeTrack('3', 'Album 2');
    const t3SameAlbum2 = makeTrack('4', 'Album 2');
    const t4 = makeTrack('5', 'Album 3');
    const t5 = makeTrack('6', 'Album 4');

    const queue = [t0, t1SameAlbum, t2, t3SameAlbum2, t4, t5];
    expect(selectPreloadCandidates(t0, queue, 0, 2)).toEqual([
      { path: '/music/1.flac', priority: 'high' },
      { path: '/music/3.flac', priority: 'low' },
      { path: '/music/5.flac', priority: 'low' },
    ]);

    expect(selectPreloadCandidates(null, [], null, 2)).toEqual([]);
    expect(selectPreloadCandidates(t5, queue, 5, 2)).toEqual([
      { path: '/music/6.flac', priority: 'high' },
    ]);
  });
});
