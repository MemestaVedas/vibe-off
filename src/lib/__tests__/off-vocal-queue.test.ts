import { beforeEach, describe, expect, test, vi } from 'vite-plus/test';

import type { Track } from '../../generated/typings';

const mockConfigState: Record<string, unknown> = {
  audio_volume: 1,
  audio_playback_rate: 1,
  audio_muted: false,
  audio_repeat: 'None',
  audio_shuffle: false,
  queue_exclude_off_vocal: false,
};

vi.mock('../bridge-config', () => ({
  default: {
    getInitial: vi.fn((key: string) => mockConfigState[key]),
    getAll: vi.fn(async () => ({ ...mockConfigState })),
    get: vi.fn(async (key: string) => mockConfigState[key]),
    set: vi.fn(async (key: string, value: unknown) => {
      mockConfigState[key] = value;
    }),
  },
}));

vi.mock('../cover', () => ({
  getCover: vi.fn(async () => null),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((p: string) => `asset://${p}`),
}));

class MockAudio {
  src = '';
  volume = 1;
  muted = false;
  paused = true;
  currentTime = 0;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  private listeners = new Map<string, Array<() => void>>();

  addEventListener(event: string, cb: () => void) {
    const existing = this.listeners.get(event) ?? [];
    existing.push(cb);
    this.listeners.set(event, existing);
  }

  async play() {
    this.paused = false;
  }

  pause() {
    this.paused = true;
  }
}

vi.stubGlobal('Audio', MockAudio);

const { Player } = await import('../player');
const ConfigBridge = (await import('../bridge-config')).default;

function makeTrack(id: string, title: string): Track {
  return {
    id,
    path: `C:/Music/${id}.flac`,
    title,
    album: 'Single',
    album_artist: "μ's",
    artists: ["μ's"],
    genres: ['Anime'],
    year: 2010,
    duration: 240,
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

describe('off-vocal queue filter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfigState.queue_exclude_off_vocal = false;
  });

  test('filters off-vocal tracks on bulk enqueue when enabled, but allows tapping a single off-vocal track directly', async () => {
    const player = new Player({ excludeOffVocal: true });
    const vocal = makeTrack('1', 'Snow halation');
    const inst = makeTrack('2', 'Snow halation (Off Vocal)');
    const vocal2 = makeTrack('3', 'Bokura no LIVE');

    await player.start([vocal, inst, vocal2], null, { type: 'library' });
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '3']);
    expect(player.getTrack()?.id).toBe('1');

    // Direct tap on single off-vocal track still plays it
    await player.start([inst], inst.id, { type: 'library' });
    expect(player.getQueue().map((t) => t.id)).toEqual(['2']);
    expect(player.getTrack()?.id).toBe('2');

    // Direct tap on off-vocal inside an album keeps tapped track playing, filters remaining off-vocals
    const inst2 = makeTrack('4', 'Bokura no LIVE（Inst.）');
    await player.start([vocal, inst, inst2, vocal2], inst.id, {
      type: 'library',
    });
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '2', '3']);
    expect(player.getTrack()?.id).toBe('2');
  });

  test('addToQueue and addNextInQueue filter bulk additions but allow single explicit track', async () => {
    const player = new Player({ excludeOffVocal: true });
    const t1 = makeTrack('1', 'Snow halation');
    const inst = makeTrack('2', 'Snow halation [off-vocal]');
    const t2 = makeTrack('3', 'Start:DASH!!');

    await player.start([t1], t1.id, { type: 'library' });
    player.addToQueue([inst, t2]);
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '3']);

    // Single off-vocal track explicitly added
    player.addNextInQueue([inst]);
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '2', '3']);
  });

  test('toggling excludeOffVocal persists setting, keeps queue items intact, never cuts off current track, and skips off-vocal on next/previous', async () => {
    const player = new Player({ excludeOffVocal: false });
    const t1 = makeTrack('1', 'Snow halation');
    const inst = makeTrack('2', 'Snow halation - off vocal');
    const t2 = makeTrack('3', 'Kaguya no Shiro de Odoritai');

    await player.start([t1, inst, t2], t1.id, { type: 'library' });
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '2', '3']);

    await player.setExcludeOffVocal(true);
    expect(ConfigBridge.set).toHaveBeenCalledWith(
      'queue_exclude_off_vocal',
      true,
    );
    // Queue items preserved, current track not cut off
    expect(player.getQueue().map((t) => t.id)).toEqual(['1', '2', '3']);
    expect(player.getTrack()?.id).toBe('1');

    // Advancing skips off-vocal track 2 -> lands on track 3
    await player.next();
    expect(player.getTrack()?.id).toBe('3');

    // Stepping back skips off-vocal track 2 -> lands back on track 1
    await player.previous();
    expect(player.getTrack()?.id).toBe('1');
  });
});
