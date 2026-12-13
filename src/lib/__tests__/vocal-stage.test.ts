import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import {
  DEMO_STAGE_TIMELINE,
  findActiveSegments,
  getActiveMemberIds,
  getActiveSubUnit,
  getContrastTextColor,
  getMemberInitials,
  groupSegmentsByLine,
  matchMemberTracks,
  parseCastJson,
  parseLrcToSegments,
  serializeCastJson,
  splitSegmentMidLine,
} from '../vocal-stage';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: 't-1',
    path: 'C:/Music/song.flac',
    title: 'Sample Song',
    album: 'Sample Album',
    album_artist: 'Liella!',
    artists: ['Liella!'],
    genres: ['Anime'],
    year: 2024,
    duration: 210,
    track_no: 1,
    track_of: 10,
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
    ...overrides,
  };
}

describe('vocal-stage', () => {
  test('parses LRC timestamps into chronological segments', () => {
    const lrc = [
      '[ar:Liella!]',
      '[00:10.50]Second line',
      '[00:02.00][00:20.00]Repeated chorus',
    ].join('\n');

    const segments = parseLrcToSegments(lrc, 30_000);

    expect(segments).toHaveLength(3);
    expect(segments[0]).toMatchObject({
      startMs: 2_000,
      endMs: 10_500,
      text: 'Repeated chorus',
      lineIndex: 0,
    });
    expect(segments[1]).toMatchObject({
      startMs: 10_500,
      endMs: 20_000,
      text: 'Second line',
      lineIndex: 1,
    });
    expect(segments[2]).toMatchObject({
      startMs: 20_000,
      endMs: 30_000,
      text: 'Repeated chorus',
      lineIndex: 2,
    });
  });

  test('finds active segments and expands solo, duet, sub-unit, and All members', () => {
    const { members, subUnits, segments } = DEMO_STAGE_TIMELINE;

    // Solo: Kanon at 1s
    const soloSegs = findActiveSegments(segments, 1_000);
    expect(soloSegs).toHaveLength(1);
    expect(Array.from(getActiveMemberIds(soloSegs, members, subUnits))).toEqual(
      ['kanon'],
    );
    expect(getActiveSubUnit(soloSegs, subUnits)).toBeNull();

    // Mid-line second half: Sumire at 10.5s
    const midSegs = findActiveSegments(segments, 10_500);
    expect(Array.from(getActiveMemberIds(midSegs, members, subUnits))).toEqual([
      'sumire',
    ]);

    // Sub-unit: CatChu! at 21s
    const subUnitSegs = findActiveSegments(segments, 21_000);
    const activeUnit = getActiveSubUnit(subUnitSegs, subUnits);
    expect(activeUnit?.name).toBe('CatChu!');
    expect(getActiveMemberIds(subUnitSegs, members, subUnits)).toEqual(
      new Set(['kanon', 'sumire', 'mei']),
    );

    // All: 9 members at 42s
    const allSegs = findActiveSegments(segments, 42_000);
    expect(getActiveMemberIds(allSegs, members, subUnits).size).toBe(9);
  });

  test('splits a segment mid-line and groups segments by lineIndex', () => {
    const seg = DEMO_STAGE_TIMELINE.segments[0];
    const [first, second] = splitSegmentMidLine(
      seg,
      2_000,
      'Kaze ga fui te ',
      'koko kara hajimaru',
    );

    expect(first.lineIndex).toBe(seg.lineIndex);
    expect(second.lineIndex).toBe(seg.lineIndex);
    expect(first.endMs).toBe(2_000);
    expect(second.startMs).toBe(2_000);

    const grouped = groupSegmentsByLine(DEMO_STAGE_TIMELINE.segments);
    // Line 2 in demo is already split into 2 segments
    expect(grouped[2]).toHaveLength(2);
    expect(grouped[2][0].memberIds).toEqual(['chisato']);
    expect(grouped[2][1].memberIds).toEqual(['sumire']);
  });

  test('serializes and validates .cast.json schema v1 round-trip', () => {
    const json = serializeCastJson(DEMO_STAGE_TIMELINE);
    const parsed = parseCastJson(json);

    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.members).toHaveLength(9);
    expect(parsed.segments).toHaveLength(DEMO_STAGE_TIMELINE.segments.length);

    expect(() => parseCastJson('{"schemaVersion":2}')).toThrow();
    expect(() => parseCastJson('not json')).toThrow();
  });

  test('computes contrast-safe foreground color and initials', () => {
    expect(getContrastTextColor('#ffe047')).toBe('#0b0a0e');
    expect(getContrastTextColor('#3f51b5')).toBe('#ffffff');
    expect(getMemberInitials('Shibuya Kanon')).toBe('SK');
    expect(getMemberInitials('かのん')).toBe('かの');
  });

  test('matches solo and group tracks for a member', () => {
    const kanon = DEMO_STAGE_TIMELINE.members[0];
    const solo = makeTrack({
      id: 'solo-1',
      title: 'Aozora o Matteru',
      artists: ['Shibuya Kanon'],
      album_artist: 'Shibuya Kanon',
    });
    const group = makeTrack({
      id: 'group-1',
      title: 'Mirai wa Kaze no You ni',
      artists: ['Liella!'],
      album_artist: 'Liella!',
    });
    const other = makeTrack({
      id: 'other-1',
      title: 'Unrelated Song',
      artists: ['Other Artist'],
      album_artist: 'Other Artist',
    });

    const result = matchMemberTracks(kanon, 'Liella!', [solo, group, other]);
    expect(result.soloTracks.map((t) => t.id)).toEqual(['solo-1']);
    expect(result.groupTracks.map((t) => t.id)).toEqual(['group-1']);
  });
});
