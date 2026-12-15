import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import {
  bakeSeekBarGradient,
  compactCastToSegments,
  computeCrc32,
  DEMO_STAGE_TIMELINE,
  findActiveSegments,
  findOshiJumpMs,
  findSliceIndex,
  flattenSegmentsToTimeline,
  getActiveMemberIds,
  getActiveSubUnit,
  getContrastTextColor,
  getMemberInitials,
  getNextSliceStartMs,
  groupSegmentsByLine,
  matchMemberTracks,
  parseCastJson,
  parseCompactCastJson,
  parseEnhancedLrcToCompactCast,
  parseLrcToSegments,
  parseTtmlToCompactCast,
  serializeCastJson,
  serializeCompactCastJson,
  splitSegmentMidLine,
  timelineToCompactCast,
  type VocalSegment,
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
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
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

  test('flattens overlapping lead and bg segments and supports binary search & Oshi jumps', () => {
    const castIds = ['ll-kanon', 'll-keke', 'll-chisato'];
    const overlapping: VocalSegment[] = [
      {
        id: 'lead-1',
        lineIndex: 0,
        startMs: 1_000,
        endMs: 5_000,
        text: 'Lead vocal line',
        memberIds: ['ll-kanon'],
        role: 0,
        source: 'user',
      },
      {
        id: 'bg-1',
        lineIndex: 0,
        startMs: 2_500,
        endMs: 4_000,
        text: 'BG harmony',
        memberIds: ['ll-keke', 'll-chisato'],
        role: 1,
        source: 'user',
      },
      {
        id: 'all-1',
        lineIndex: 1,
        startMs: 6_000,
        endMs: 9_000,
        text: 'Everyone!',
        memberIds: [],
        isAll: true,
        role: 0,
        source: 'user',
      },
    ];

    const slices = flattenSegmentsToTimeline(overlapping, castIds);
    expect(slices).toHaveLength(4);
    expect(slices[0]).toMatchObject({
      startMs: 1_000,
      endMs: 2_500,
      leadMemberIds: ['ll-kanon'],
      bgMemberIds: [],
    });
    // Mid-slice preserves lead (kanon) AND adds bg (keke, chisato)
    expect(slices[1]).toMatchObject({
      startMs: 2_500,
      endMs: 4_000,
      leadMemberIds: ['ll-kanon'],
      bgMemberIds: ['ll-keke', 'll-chisato'],
    });
    expect(slices[2]).toMatchObject({
      startMs: 4_000,
      endMs: 5_000,
      leadMemberIds: ['ll-kanon'],
      bgMemberIds: [],
    });
    expect(slices[3]).toMatchObject({
      startMs: 6_000,
      endMs: 9_000,
      isAll: true,
    });

    expect(findSliceIndex(slices, 500)).toBe(-1);
    expect(findSliceIndex(slices, 3_000)).toBe(1);
    expect(findSliceIndex(slices, 5_500)).toBe(-1);
    expect(getNextSliceStartMs(slices, 3_000)).toBe(4_000);
    expect(getNextSliceStartMs(slices, 7_000)).toBeNull();

    // Oshi jump next & prev for bg singer (keke) -> 2500 (bg) and 6000 (all)
    expect(findOshiJumpMs(slices, 'll-keke', 1_200, 'next')).toBe(2_500);
    expect(findOshiJumpMs(slices, 'll-keke', 4_500, 'next')).toBe(6_000);
    expect(findOshiJumpMs(slices, 'll-keke', 7_000, 'prev')).toBe(2_500);

    const colors = new Map([
      ['ll-kanon', '#FF7E24'],
      ['ll-keke', '#A0FFF6'],
      ['ll-chisato', '#FF6E92'],
    ]);
    const fullGradient = bakeSeekBarGradient(slices, 10_000, colors);
    expect(fullGradient).toContain('#FF7E24');
    const oshiGradient = bakeSeekBarGradient(slices, 10_000, colors, 'll-keke');
    expect(oshiGradient).toContain('rgba(255, 255, 255, 0.10)');
  });

  test('validates compact .cast.json bounds, fences, and round-trips with zero lyric text', () => {
    const compact = timelineToCompactCast(
      DEMO_STAGE_TIMELINE,
      'll-mirai--orig-5',
      48_000,
    );
    const json = serializeCompactCastJson(compact);
    expect(json).not.toContain('Kaze ga fui te');

    const wrapped = `\`\`\`json\n${json}\n\`\`\``;
    const parsed = parseCompactCastJson(wrapped);
    expect(parsed.v).toBe(1);
    expect(parsed.segments.length).toBe(DEMO_STAGE_TIMELINE.segments.length);

    const rehydrated = compactCastToSegments(
      parsed,
      DEMO_STAGE_TIMELINE.segments,
    );
    expect(rehydrated[0].text).toBe(DEMO_STAGE_TIMELINE.segments[0].text);

    const outOfBounds = JSON.stringify({
      v: 1,
      versionId: 'bad',
      cast: ['kanon'],
      segments: [[0, 1000, [5], 0]],
    });
    expect(() => parseCompactCastJson(outOfBounds)).toThrow(/out of bounds/i);

    const validAll = JSON.stringify({
      v: 1,
      versionId: 'ok',
      cast: ['kanon'],
      segments: [[0, 1000, [-1], 0]],
    });
    expect(parseCompactCastJson(validAll).segments[0][2]).toEqual([-1]);
  });

  test('parses Apple Music TTML and Enhanced LRC voice tags', () => {
    const castIds = ['ll-kanon', 'll-keke'];
    const ttml = `
      <tt><body><div>
        <p begin="00:01.000" end="00:04.500" ttm:agent="v1">Lead words <span ttm:role="x-bg">(oh yeah)</span></p>
        <p begin="00:05.000" end="00:08.000" ttm:agent="all">Chorus unison</p>
      </div></body></tt>
    `;
    const fromTtml = parseTtmlToCompactCast(ttml, castIds, 'v-ttml', 10_000);
    expect(fromTtml.doc.segments).toHaveLength(3);
    expect(fromTtml.doc.segments[0]).toEqual([1000, 4500, [0], 0]);
    expect(fromTtml.doc.segments[1]).toEqual([1000, 4500, [1], 1]);
    expect(fromTtml.doc.segments[2]).toEqual([5000, 8000, [-1], 0]);

    const enhanced = [
      '[00:02.00]v2: Second singer',
      '[00:05.00]bg: Soft backing',
      '[00:08.00]all: Everyone now',
    ].join('\n');
    const fromLrc = parseEnhancedLrcToCompactCast(
      enhanced,
      castIds,
      'v-lrc',
      12_000,
    );
    expect(fromLrc.doc.segments[0]).toEqual([2000, 5000, [1], 0]);
    expect(fromLrc.doc.segments[1]).toEqual([5000, 8000, [0], 1]);
    expect(fromLrc.doc.segments[2]).toEqual([8000, 12000, [-1], 0]);
  });

  test('computes standard IEEE CRC-32 matching Rust backend', () => {
    expect(computeCrc32('123456789')).toBe(0xcbf43926);
  });
});
