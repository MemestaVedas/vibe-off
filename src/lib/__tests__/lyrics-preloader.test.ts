import EventEmitter from 'eventemitter3';
import { describe, expect, test, vi } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import { MOCK_CONFIG } from '../__mocks__/bridge-config';

vi.mock('../player', () => ({
  default: {},
  Player: class {},
}));

const {
  LyricsPreloader,
  precachePlaylistLyrics,
  selectUpcomingPreloadTracks,
  shouldPreloadSlot,
} = await import('../lyrics-preloader');
import type { PreloaderDeps } from '../lyrics-preloader';

function makeTrack(id: string, title: string, duration = 200): Track {
  return {
    id,
    path: `C:/Music/${id}.flac`,
    title,
    album: 'Single',
    album_artist: "μ's",
    artists: ["μ's"],
    genres: ['Anime'],
    year: 2010,
    duration,
    track_no: 1,
    track_of: 2,
    disk_no: 1,
    disk_of: 1,
    is_compilation: false,
    sample_rate: 48000,
    bit_depth: 24,
    bitrate: null,
    format_label: 'FLAC',
    is_lossless: true,
    is_hires: true,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
  };
}

class FakePlayer extends EventEmitter {
  queue: Track[] = [];
  queueCursor: number | null = 0;
  excludeOffVocal = false;
  currentTime = 0;

  getState() {
    return {
      queue: this.queue,
      queueCursor: this.queueCursor,
      queueOrigin: null,
      repeat: 'None' as const,
      shuffle: false,
      excludeOffVocal: this.excludeOffVocal,
      volume: 1,
      muted: false,
      isPaused: false,
    };
  }

  getTrack() {
    return this.queueCursor != null
      ? (this.queue[this.queueCursor] ?? null)
      : null;
  }

  getCurrentTime() {
    return this.currentTime;
  }
}

describe('lyrics-preloader', () => {
  test('enforces exact 25%/60s, 50%/120s, and 75%/150s preload thresholds', () => {
    // Long track (400s): 25% = 100s -> capped at 60s; 50% = 200s -> capped at 120s; 75% = 300s -> capped at 150s
    expect(shouldPreloadSlot(0, 59, 400)).toBe(false);
    expect(shouldPreloadSlot(0, 60, 400)).toBe(true);
    expect(shouldPreloadSlot(1, 119, 400)).toBe(false);
    expect(shouldPreloadSlot(1, 120, 400)).toBe(true);
    expect(shouldPreloadSlot(2, 149, 400)).toBe(false);
    expect(shouldPreloadSlot(2, 150, 400)).toBe(true);

    // Short track (120s): 25% = 30s; 50% = 60s; 75% = 90s
    expect(shouldPreloadSlot(0, 29, 120)).toBe(false);
    expect(shouldPreloadSlot(0, 30, 120)).toBe(true);
    expect(shouldPreloadSlot(1, 59, 120)).toBe(false);
    expect(shouldPreloadSlot(1, 60, 120)).toBe(true);
    expect(shouldPreloadSlot(2, 89, 120)).toBe(false);
    expect(shouldPreloadSlot(2, 90, 120)).toBe(true);
  });

  test('skips off-vocal upcoming tracks when excludeOffVocal is enabled', () => {
    const q = [
      makeTrack('0', 'Current'),
      makeTrack('1', 'Song A (Off Vocal)'),
      makeTrack('2', 'Song B'),
      makeTrack('3', 'Song C [inst]'),
      makeTrack('4', 'Song D'),
      makeTrack('5', 'Song E'),
    ];
    expect(selectUpcomingPreloadTracks(q, 0, true).map((t) => t.id)).toEqual([
      '2',
      '4',
      '5',
    ]);
  });

  test('cancels in-flight preload jobs for tracks that drop out of the next three on queue change', async () => {
    const fakePlayer = new FakePlayer();
    fakePlayer.queue = [
      makeTrack('cur', 'Current', 120),
      makeTrack('n1', 'Next 1', 120),
      makeTrack('n2', 'Next 2', 120),
      makeTrack('n3', 'Next 3', 120),
    ];

    let releaseResolve!: () => void;
    const pendingPromise = new Promise<null>((resolve) => {
      releaseResolve = () => resolve(null);
    });

    const deps: PreloaderDeps = {
      resolveLyrics: vi.fn(async (trackId: string) => {
        if (trackId === 'n1') {
          return pendingPromise;
        }
        return null;
      }),
      getRomaji: vi.fn(async () => null),
      getTranslation: vi.fn(async () => null),
      getConfig: vi.fn(async () => ({ ...MOCK_CONFIG })),
    };

    const preloader = new LyricsPreloader(fakePlayer as never, deps);
    const stop = preloader.start();

    fakePlayer.currentTime = 35;
    fakePlayer.emit('timeupdate', 35);
    await Promise.resolve();
    expect(preloader.getActiveJobTrackIds()).toEqual(['n1']);

    // Queue replaced -> n1 is no longer in next 3 -> n1 job cancelled, new slot 0 ('other') starts
    fakePlayer.queue = [
      makeTrack('cur', 'Current', 120),
      makeTrack('other', 'Other', 120),
    ];
    fakePlayer.emit('stateChange', fakePlayer.getState());
    expect(preloader.getActiveJobTrackIds()).not.toContain('n1');
    expect(preloader.getActiveJobTrackIds()).toEqual(['other']);

    releaseResolve();
    stop();
  });

  test('precachePlaylistLyrics caches lyrics, JP romaji, and JP translation and supports abort', async () => {
    const tracks = [
      makeTrack('1', 'Snow halation'),
      makeTrack('2', 'Bokura no LIVE'),
    ];

    const deps: PreloaderDeps = {
      resolveLyrics: vi.fn(async (id: string) => ({
        source: 'lrclib',
        provider: 'lrclib',
        format: 'lrc',
        text:
          id === '1' ? '[00:10.00]届けて 切なさには' : '[00:05.00]君のこころ',
        synced: true,
        contentHash: `hash-${id}`,
        isUserEdited: false,
        fromCache: false,
      })),
      getRomaji: vi.fn(async (hash: string) => ({
        contentHash: hash,
        romaniserVersion: 'v1-jp-online',
        lines: ['todokete setsunasa ni wa'],
        isUserEdited: false,
        fromCache: false,
      })),
      getTranslation: vi.fn(async (hash: string) => ({
        contentHash: hash,
        targetLang: 'en',
        translator: 'google-gtx',
        lines: ['Reach out to the heartache'],
        isUserEdited: false,
        fromCache: false,
      })),
      getConfig: vi.fn(async () => ({ ...MOCK_CONFIG })),
    };

    const progressUpdates: number[] = [];
    const summary = await precachePlaylistLyrics(
      tracks,
      (p) => progressUpdates.push(p.completed),
      undefined,
      deps,
    );

    expect(summary).toEqual({
      total: 2,
      lyricsCached: 2,
      romajiCached: 2,
      translationCached: 2,
      cancelled: false,
    });
    expect(progressUpdates[progressUpdates.length - 1]).toBe(2);

    const abortController = new AbortController();
    abortController.abort();
    const abortedSummary = await precachePlaylistLyrics(
      tracks,
      undefined,
      abortController.signal,
      deps,
    );
    expect(abortedSummary.cancelled).toBe(true);
    expect(abortedSummary.lyricsCached).toBe(0);
  });
});
