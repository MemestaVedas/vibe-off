import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import {
  buildTrackIdentity,
  classifyTrackVersion,
  durationBucket,
  isOffVocalTitle,
  normalizeText,
} from '../track-identity';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: 'track-1',
    path: 'C:/Music/snow-halation.flac',
    title: 'Snow halation',
    album: 'Snow halation',
    album_artist: "μ's",
    artists: ["μ's"],
    genres: ['Anime'],
    year: 2010,
    duration: 259,
    track_no: 1,
    track_of: 2,
    disk_no: 1,
    disk_of: 1,
    is_compilation: false,
    sample_rate: 48000,
    bit_depth: 24,
    bitrate: null,
    format_label: 'FLAC · 24-bit / 48.0 kHz',
    is_lossless: true,
    is_hires: true,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
    ...overrides,
  };
}

describe('track-identity', () => {
  test('normalizeText applies NFKC, lowercasing, and collapsed spaces', () => {
    expect(normalizeText('  Ｓｎｏｗ　ｈａｌａｔｉｏｎ  ')).toBe(
      'snow halation',
    );
    expect(normalizeText('Ｍｕｓｅ  (Ｏｆｆ   Ｖｏｃａｌ)')).toBe(
      'muse (off vocal)',
    );
  });

  test('isOffVocalTitle passes all spec section 3 test titles', () => {
    expect(isOffVocalTitle('Snow halation (Off Vocal)')).toBe(true);
    expect(isOffVocalTitle('Snow halation [off-vocal]')).toBe(true);
    expect(isOffVocalTitle('Snow halation - off vocal')).toBe(true);
    expect(isOffVocalTitle('Snow halation（Inst.）')).toBe(true);
    expect(isOffVocalTitle('Instrumental Love')).toBe(false);
    expect(isOffVocalTitle('Karaoke Night')).toBe(false);
    expect(isOffVocalTitle('Main Theme')).toBe(false);
  });

  test('isOffVocalTitle handles Japanese labels and full-width brackets', () => {
    expect(isOffVocalTitle('未来は風のように（オフボーカル）')).toBe(true);
    expect(isOffVocalTitle('未来は風のように [インスト]')).toBe(true);
    expect(isOffVocalTitle('未来は風のように - カラオケ')).toBe(true);
    expect(isOffVocalTitle('Snow halation (Off Vocal Ver.)')).toBe(true);
    expect(isOffVocalTitle('Off Vocal Anthem')).toBe(false);
  });

  test('classifyTrackVersion separates solo, off-vocal, remix, and live into version without losing base songId', () => {
    const groupTrack = makeTrack({ id: 'g1', title: 'Snow halation' });
    const soloTrack = makeTrack({
      id: 's1',
      title: 'Snow halation (Honoka Solo)',
      album: 'Memorial Solo',
    });
    const mixTrack = makeTrack({
      id: 's2',
      title: 'Snow halation (Nico Mix)',
    });
    const offVocalTrack = makeTrack({
      id: 'o1',
      title: 'Snow halation (Off Vocal)',
    });
    const remixTrack = makeTrack({
      id: 'r1',
      title: 'Snow halation (Club Remix)',
    });

    const gId = buildTrackIdentity(groupTrack);
    const sId = buildTrackIdentity(soloTrack);
    const mId = buildTrackIdentity(mixTrack);
    const oId = buildTrackIdentity(offVocalTrack);
    const rId = buildTrackIdentity(remixTrack);

    expect(gId.version).toBe('full');
    expect(sId.version).toBe('solo');
    expect(sId.soloLabel).toBe('Honoka');
    expect(mId.version).toBe('solo');
    expect(mId.soloLabel).toBe('Nico');
    expect(oId.version).toBe('off-vocal');
    expect(rId.version).toBe('remix');

    expect(gId.songId).toBe('snow halation');
    expect(sId.songId).toBe(gId.songId);
    expect(mId.songId).toBe(gId.songId);
    expect(oId.songId).toBe(gId.songId);
    expect(rId.songId).toBe(gId.songId);
  });

  test('classifyTrackVersion preserves non-version parentheticals in baseTitle', () => {
    const res = classifyTrackVersion('Love Wing Bell (feat. Rin)');
    expect(res.version).toBe('full');
    expect(res.baseTitle).toBe('Love Wing Bell (feat. Rin)');
  });

  test('durationBucket rounds to 3-second buckets', () => {
    expect(durationBucket(259_000)).toBe(258);
    expect(durationBucket(260_000)).toBe(261);
  });
});
