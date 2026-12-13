import type { Track } from '../generated/typings';
import { contrastRatio } from './m3-palette';

export interface CastMember {
  id: string;
  name: string;
  displayName: string;
  colorHex: string;
  colorOnDark?: string;
  colorOnLight?: string;
  avatarUrl?: string;
  aliases: string[];
  subUnitId?: string | null;
}

export interface CastEnsemble {
  id: string;
  name: string;
  parentId?: string | null;
  colorHex: string;
  memberIds: string[];
}

export type VocalRole = 0 | 1;

export type CompactCastTuple = [number, number, number[], VocalRole];

export interface CompactCastDocument {
  v: 1;
  versionId: string;
  expectedDurationMs: number;
  durationToleranceMs: number;
  source: 'user' | 'wiki' | 'cli-ai';
  cast: string[];
  songParts?: Array<[number, number, string]>;
  segments: CompactCastTuple[];
}

export interface StateTimelineSlice {
  startMs: number;
  endMs: number;
  leadIndices: number[];
  bgIndices: number[];
  leadMemberIds: string[];
  bgMemberIds: string[];
  isAll: boolean;
}

export interface VocalSegment {
  id: string;
  lineIndex: number;
  startMs: number;
  endMs: number;
  text: string;
  memberIds: string[];
  ensembleId?: string | null;
  isAll?: boolean;
  role?: VocalRole;
  source: 'user' | 'sidecar' | 'ai';
  confidence?: number;
  verified?: boolean;
}

export interface TrackCastTimeline {
  schemaVersion: 1;
  trackKey: string;
  title?: string;
  groupName: string;
  members: CastMember[];
  subUnits: CastEnsemble[];
  segments: VocalSegment[];
}

const STORAGE_PREFIX = 'vibeoff.vocalStage.v1.';
const LRC_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Returns a WCAG >= 4.5:1 foreground color (#0b0a0e or #ffffff) against a member hex color.
 */
export function getContrastTextColor(hexColor: string): '#0b0a0e' | '#ffffff' {
  const darkRatio = contrastRatio(hexColor, '#0b0a0e');
  const lightRatio = contrastRatio(hexColor, '#ffffff');
  return darkRatio >= lightRatio ? '#0b0a0e' : '#ffffff';
}

/**
 * Returns up to two characters as fallback avatar initials for a member name.
 */
export function getMemberInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0])[0] ?? '';
    const second = Array.from(parts[1])[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  return Array.from(trimmed).slice(0, 2).join('').toUpperCase();
}

/**
 * Splits plain unsynced lyrics text into non-empty trimmed lines.
 */
export function splitPlainLyrics(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Parses standard synced LRC text into chronological VocalSegments.
 */
export function parseLrcToSegments(
  lrcText: string,
  durationMs?: number,
): VocalSegment[] {
  const entries: Array<{ startMs: number; text: string }> = [];

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const tags = Array.from(rawLine.matchAll(LRC_TAG_REGEX));
    if (tags.length === 0) continue;

    const text = rawLine.replace(LRC_TAG_REGEX, '').trim();
    if (!text) continue;

    for (const match of tags) {
      const mins = Number.parseInt(match[1], 10);
      const secs = Number.parseInt(match[2], 10);
      const fracRaw = match[3] ?? '0';
      const fracMs =
        fracRaw.length === 1
          ? Number.parseInt(fracRaw, 10) * 100
          : fracRaw.length === 2
            ? Number.parseInt(fracRaw, 10) * 10
            : Number.parseInt(fracRaw.slice(0, 3), 10);

      const startMs = mins * 60_000 + secs * 1_000 + fracMs;
      entries.push({ startMs, text });
    }
  }

  entries.sort((a, b) => a.startMs - b.startMs);

  return entries.map((entry, index) => {
    const next = entries[index + 1];
    const fallbackEnd =
      durationMs != null && durationMs > entry.startMs
        ? durationMs
        : entry.startMs + 4_000;
    const endMs = next
      ? Math.max(entry.startMs + 250, next.startMs)
      : fallbackEnd;

    return {
      id: `seg-${index}-${entry.startMs}`,
      lineIndex: index,
      startMs: entry.startMs,
      endMs,
      text: entry.text,
      memberIds: [],
      source: 'user',
      verified: true,
    };
  });
}

/**
 * Returns all segments active at the given playback time in milliseconds.
 */
export function findActiveSegments(
  segments: VocalSegment[],
  timeMs: number,
): VocalSegment[] {
  return segments.filter(
    (segment) => timeMs >= segment.startMs && timeMs < segment.endMs,
  );
}

/**
 * Expands active segments (including All and sub-unit ensembles) into active member IDs.
 */
export function getActiveMemberIds(
  activeSegments: VocalSegment[],
  members: CastMember[],
  subUnits: CastEnsemble[],
): Set<string> {
  const active = new Set<string>();
  const subUnitMap = new Map(subUnits.map((unit) => [unit.id, unit]));

  for (const segment of activeSegments) {
    if (segment.isAll) {
      for (const member of members) {
        active.add(member.id);
      }
      continue;
    }

    if (segment.ensembleId) {
      const unit = subUnitMap.get(segment.ensembleId);
      if (unit) {
        for (const memberId of unit.memberIds) {
          active.add(memberId);
        }
      }
    }

    for (const memberId of segment.memberIds) {
      active.add(memberId);
    }
  }

  return active;
}

/**
 * Returns the first matching active sub-unit ensemble when an active segment uses one.
 */
export function getActiveSubUnit(
  activeSegments: VocalSegment[],
  subUnits: CastEnsemble[],
): CastEnsemble | null {
  for (const segment of activeSegments) {
    if (!segment.ensembleId) continue;
    const found = subUnits.find((unit) => unit.id === segment.ensembleId);
    if (found) return found;
  }
  return null;
}

/**
 * Splits a segment mid-line at splitTimeMs into two segments sharing the same lineIndex.
 */
export function splitSegmentMidLine(
  segment: VocalSegment,
  splitTimeMs: number,
  firstText: string,
  secondText: string,
): [VocalSegment, VocalSegment] {
  if (
    !Number.isFinite(splitTimeMs) ||
    splitTimeMs <= segment.startMs ||
    splitTimeMs >= segment.endMs
  ) {
    throw new Error('splitTimeMs must lie strictly between startMs and endMs.');
  }

  const first: VocalSegment = {
    ...segment,
    id: `${segment.id}-a`,
    endMs: splitTimeMs,
    text: firstText,
  };

  const second: VocalSegment = {
    ...segment,
    id: `${segment.id}-b`,
    startMs: splitTimeMs,
    text: secondText,
  };

  return [first, second];
}

/**
 * Groups mid-line split segments sharing lineIndex into ordered visual lines.
 */
export function groupSegmentsByLine(
  segments: VocalSegment[],
): VocalSegment[][] {
  const sorted = [...segments].sort((a, b) =>
    a.lineIndex !== b.lineIndex
      ? a.lineIndex - b.lineIndex
      : a.startMs - b.startMs,
  );

  const lines: VocalSegment[][] = [];
  let currentLineIndex: number | null = null;

  for (const segment of sorted) {
    if (currentLineIndex !== segment.lineIndex || lines.length === 0) {
      lines.push([segment]);
      currentLineIndex = segment.lineIndex;
    } else {
      lines[lines.length - 1].push(segment);
    }
  }

  return lines;
}

/**
 * Serializes a TrackCastTimeline to portable .cast.json (schema v1).
 */
export function serializeCastJson(timeline: TrackCastTimeline): string {
  return JSON.stringify(timeline, null, 2);
}

/**
 * Parses and validates a .cast.json (schema v1) string into a TrackCastTimeline.
 */
export function parseCastJson(raw: string): TrackCastTimeline {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON syntax in .cast.json file.');
  }

  if (parsed == null || typeof parsed !== 'object') {
    throw new Error('Cast JSON must be an object.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error('Unsupported cast schemaVersion (expected 1).');
  }
  if (typeof obj.trackKey !== 'string' || !obj.trackKey.trim()) {
    throw new Error('Cast JSON is missing a valid trackKey.');
  }
  if (typeof obj.groupName !== 'string') {
    throw new Error('Cast JSON is missing groupName.');
  }
  if (
    !Array.isArray(obj.members) ||
    !Array.isArray(obj.subUnits) ||
    !Array.isArray(obj.segments)
  ) {
    throw new Error('Cast JSON must contain members, subUnits, and segments.');
  }

  for (const seg of obj.segments) {
    if (seg == null || typeof seg !== 'object') {
      throw new Error('Invalid segment entry in Cast JSON.');
    }
    const s = seg as Record<string, unknown>;
    if (
      typeof s.startMs !== 'number' ||
      !Number.isFinite(s.startMs) ||
      typeof s.endMs !== 'number' ||
      !Number.isFinite(s.endMs) ||
      typeof s.text !== 'string'
    ) {
      throw new Error('Each segment requires finite startMs, endMs, and text.');
    }
  }

  return obj as unknown as TrackCastTimeline;
}

/**
 * Matches a cast member's solo and group tracks from the user's music library.
 */
export function matchMemberTracks(
  member: CastMember,
  groupName: string,
  tracks: Track[],
): { soloTracks: Track[]; groupTracks: Track[] } {
  const memberTerms = [member.name, member.displayName, ...member.aliases]
    .map((term) => term.trim().toLowerCase())
    .filter(Boolean);
  const groupTerm = groupName.trim().toLowerCase();

  const soloTracks: Track[] = [];
  const groupTracks: Track[] = [];

  for (const track of tracks) {
    const artistTokens = [...track.artists, track.album_artist]
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    const matchesMember = artistTokens.some((token) =>
      memberTerms.some((term) => token === term || token.includes(term)),
    );
    if (matchesMember) {
      soloTracks.push(track);
      continue;
    }

    if (
      groupTerm &&
      artistTokens.some(
        (token) => token === groupTerm || token.includes(groupTerm),
      )
    ) {
      groupTracks.push(track);
    }
  }

  return { soloTracks, groupTracks };
}

/**
 * Safely loads a saved TrackCastTimeline from localStorage.
 */
export function loadStoredTimeline(trackKey: string): TrackCastTimeline | null {
  try {
    const raw = window.localStorage.getItem(
      `${STORAGE_PREFIX}${encodeURIComponent(trackKey)}`,
    );
    if (!raw) return null;
    return parseCastJson(raw);
  } catch {
    return null;
  }
}

/**
 * Safely saves a TrackCastTimeline to localStorage.
 */
export function saveStoredTimeline(timeline: TrackCastTimeline): void {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${encodeURIComponent(timeline.trackKey)}`,
      serializeCastJson(timeline),
    );
  } catch {
    // Ignore quota/private-mode storage errors in prototype mode
  }
}

/**
 * Removes a saved TrackCastTimeline from localStorage.
 */
export function clearStoredTimeline(trackKey: string): void {
  try {
    window.localStorage.removeItem(
      `${STORAGE_PREFIX}${encodeURIComponent(trackKey)}`,
    );
  } catch {
    // Ignore storage errors
  }
}

// ============================================================================
// M1 Compact `.cast.json` v1, Flattened Timeline, Seek Bake & Native Parsers
// ============================================================================

/**
 * Standard IEEE CRC-32 checksum matching Rust `cast::crc32`.
 */
export function computeCrc32(input: string): number {
  const bytes = new TextEncoder().encode(input);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function expandSegmentMembers(
  seg: VocalSegment,
  castIds: string[],
  subUnitMap: Map<string, CastEnsemble>,
): { memberIds: string[]; isAll: boolean } {
  if (seg.isAll) {
    return { memberIds: [...castIds], isAll: true };
  }
  const expanded = new Set<string>();
  if (seg.ensembleId) {
    const unit = subUnitMap.get(seg.ensembleId);
    if (unit) {
      for (const m of unit.memberIds) expanded.add(m);
    }
  }
  for (const m of seg.memberIds) {
    expanded.add(m);
  }
  return { memberIds: Array.from(expanded), isAll: false };
}

function arraysEqual<T>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Flattens overlapping lead/bg VocalSegments once into a sorted, non-overlapping state timeline.
 */
export function flattenSegmentsToTimeline(
  segments: VocalSegment[],
  castIds: string[],
  subUnits: CastEnsemble[] = [],
): StateTimelineSlice[] {
  const valid = segments.filter(
    (s) =>
      Number.isFinite(s.startMs) &&
      Number.isFinite(s.endMs) &&
      s.endMs > s.startMs,
  );
  if (valid.length === 0) return [];

  const boundsSet = new Set<number>();
  for (const s of valid) {
    boundsSet.add(s.startMs);
    boundsSet.add(s.endMs);
  }
  const bounds = Array.from(boundsSet).sort((a, b) => a - b);
  const castIndexMap = new Map(castIds.map((id, idx) => [id, idx]));
  const subUnitMap = new Map(subUnits.map((u) => [u.id, u]));

  const rawSlices: StateTimelineSlice[] = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const startMs = bounds[i];
    const endMs = bounds[i + 1];
    if (endMs <= startMs) continue;

    const leadMemberSet = new Set<string>();
    const bgMemberSet = new Set<string>();
    const leadIndexSet = new Set<number>();
    const bgIndexSet = new Set<number>();
    let isAll = false;

    for (const seg of valid) {
      if (seg.startMs <= startMs && seg.endMs >= endMs) {
        const { memberIds, isAll: segAll } = expandSegmentMembers(
          seg,
          castIds,
          subUnitMap,
        );
        if (segAll && seg.role !== 1) {
          isAll = true;
        }
        const targetMembers = seg.role === 1 ? bgMemberSet : leadMemberSet;
        const targetIndices = seg.role === 1 ? bgIndexSet : leadIndexSet;

        if (segAll) {
          targetIndices.add(-1);
        }
        for (const mid of memberIds) {
          targetMembers.add(mid);
          const idx = castIndexMap.get(mid);
          if (idx !== undefined) {
            targetIndices.add(idx);
          }
        }
      }
    }

    if (leadMemberSet.size === 0 && bgMemberSet.size === 0 && !isAll) {
      continue;
    }

    const slice: StateTimelineSlice = {
      startMs,
      endMs,
      leadIndices: Array.from(leadIndexSet),
      bgIndices: Array.from(bgIndexSet),
      leadMemberIds: Array.from(leadMemberSet),
      bgMemberIds: Array.from(bgMemberSet),
      isAll,
    };

    const prev = rawSlices[rawSlices.length - 1];
    if (
      prev &&
      prev.endMs === slice.startMs &&
      prev.isAll === slice.isAll &&
      arraysEqual(prev.leadMemberIds, slice.leadMemberIds) &&
      arraysEqual(prev.bgMemberIds, slice.bgMemberIds)
    ) {
      prev.endMs = slice.endMs;
    } else {
      rawSlices.push(slice);
    }
  }

  return rawSlices;
}

/**
 * Binary-search lookup for the active slice containing timeMs (`startMs <= timeMs < endMs`).
 */
export function findSliceIndex(
  slices: StateTimelineSlice[],
  timeMs: number,
): number {
  let lo = 0;
  let hi = slices.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const slice = slices[mid];
    if (timeMs < slice.startMs) {
      hi = mid - 1;
    } else if (timeMs >= slice.endMs) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return -1;
}

/**
 * Binary-search lookup for the earliest slice boundary strictly after timeMs.
 */
export function getNextSliceStartMs(
  slices: StateTimelineSlice[],
  timeMs: number,
): number | null {
  let lo = 0;
  let hi = slices.length - 1;
  let ans: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (slices[mid].startMs > timeMs) {
      ans = slices[mid].startMs;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

/**
 * Compiles flattened timeline slices once into a CSS linear-gradient string for the seek bar.
 */
export function bakeSeekBarGradient(
  slices: StateTimelineSlice[],
  durationMs: number,
  memberColors: Map<string, string>,
  oshiMemberId?: string | null,
): string {
  const neutral = 'rgba(255, 255, 255, 0.16)';
  if (slices.length === 0 || durationMs <= 0) {
    return `linear-gradient(90deg, ${neutral} 0%, ${neutral} 100%)`;
  }

  const stops: string[] = [];
  let cursorPct = 0;

  for (const slice of slices) {
    const startPct = Math.max(
      0,
      Math.min(100, (slice.startMs / durationMs) * 100),
    );
    const endPct = Math.max(
      startPct,
      Math.min(100, (slice.endMs / durationMs) * 100),
    );

    if (startPct > cursorPct + 0.05) {
      stops.push(`${neutral} ${cursorPct.toFixed(2)}%`);
      stops.push(`${neutral} ${startPct.toFixed(2)}%`);
    }

    const matchesOshi =
      oshiMemberId == null ||
      slice.isAll ||
      slice.leadMemberIds.includes(oshiMemberId) ||
      slice.bgMemberIds.includes(oshiMemberId);

    if (!matchesOshi) {
      const muted = 'rgba(255, 255, 255, 0.10)';
      stops.push(`${muted} ${startPct.toFixed(2)}%`);
      stops.push(`${muted} ${endPct.toFixed(2)}%`);
    } else if (slice.isAll) {
      const cA = '#fb923c';
      const cB = '#a78bfa';
      stops.push(`${cA} ${startPct.toFixed(2)}%`);
      stops.push(`${cB} ${endPct.toFixed(2)}%`);
    } else {
      const sourceIds =
        oshiMemberId &&
        slice.bgMemberIds.includes(oshiMemberId) &&
        !slice.leadMemberIds.includes(oshiMemberId)
          ? slice.bgMemberIds
          : slice.leadMemberIds.length > 0
            ? slice.leadMemberIds
            : slice.bgMemberIds;
      const colors = sourceIds
        .map((id) => memberColors.get(id))
        .filter((c): c is string => Boolean(c));

      if (colors.length === 0) {
        stops.push(`${neutral} ${startPct.toFixed(2)}%`);
        stops.push(`${neutral} ${endPct.toFixed(2)}%`);
      } else if (colors.length === 1) {
        stops.push(`${colors[0]} ${startPct.toFixed(2)}%`);
        stops.push(`${colors[0]} ${endPct.toFixed(2)}%`);
      } else {
        const midPct = (startPct + endPct) / 2;
        stops.push(`${colors[0]} ${startPct.toFixed(2)}%`);
        stops.push(`${colors[1]} ${midPct.toFixed(2)}%`);
        stops.push(`${colors[colors.length - 1]} ${endPct.toFixed(2)}%`);
      }
    }

    cursorPct = endPct;
  }

  if (cursorPct < 99.95) {
    stops.push(`${neutral} ${cursorPct.toFixed(2)}%`);
    stops.push(`${neutral} 100.00%`);
  }

  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/**
 * Finds the timestamp of the previous or next slice where an Oshi member sings.
 */
export function findOshiJumpMs(
  slices: StateTimelineSlice[],
  memberId: string,
  currentMs: number,
  direction: 'prev' | 'next',
): number | null {
  const matching = slices.filter(
    (slice) =>
      slice.isAll ||
      slice.leadMemberIds.includes(memberId) ||
      slice.bgMemberIds.includes(memberId),
  );
  if (matching.length === 0) return null;

  if (direction === 'next') {
    const next = matching.find((slice) => slice.startMs > currentMs + 50);
    return next ? next.startMs : null;
  }

  for (let i = matching.length - 1; i >= 0; i -= 1) {
    if (matching[i].endMs <= currentMs) {
      return matching[i].startMs;
    }
  }
  return null;
}

/**
 * Parses and strictly validates compact `.cast.json` v1 tuple payloads.
 */
export function parseCompactCastJson(raw: string): CompactCastDocument {
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Invalid JSON syntax in compact .cast.json.');
  }

  if (parsed == null || typeof parsed !== 'object') {
    throw new Error('Compact cast JSON must be an object.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.v !== 1) {
    throw new Error('Unsupported compact cast format version (expected v: 1).');
  }
  if (typeof obj.versionId !== 'string' || !obj.versionId.trim()) {
    throw new Error('Compact cast JSON requires versionId.');
  }
  if (!Array.isArray(obj.cast) || obj.cast.some((c) => typeof c !== 'string')) {
    throw new Error('Compact cast JSON requires a string[] cast array.');
  }
  if (!Array.isArray(obj.segments)) {
    throw new Error('Compact cast JSON requires segments tuples.');
  }

  const castLen = obj.cast.length;
  for (const tuple of obj.segments) {
    if (!Array.isArray(tuple) || tuple.length < 4) {
      throw new Error(
        'Each compact segment must be [startMs, endMs, memberIndices, role].',
      );
    }
    const [startMs, endMs, indices, role] = tuple;
    if (
      typeof startMs !== 'number' ||
      !Number.isFinite(startMs) ||
      typeof endMs !== 'number' ||
      !Number.isFinite(endMs) ||
      endMs <= startMs
    ) {
      throw new Error('Compact segment requires finite startMs < endMs.');
    }
    if (role !== 0 && role !== 1) {
      throw new Error('Compact segment role must be 0 (lead) or 1 (bg).');
    }
    if (!Array.isArray(indices)) {
      throw new Error('Compact segment memberIndices must be an array.');
    }
    for (const idx of indices) {
      if (typeof idx !== 'number' || !Number.isInteger(idx)) {
        throw new Error('Compact segment member index must be an integer.');
      }
      if (idx !== -1 && (idx < 0 || idx >= castLen)) {
        throw new Error(
          `Member index ${idx} out of bounds for cast length ${castLen}.`,
        );
      }
    }
  }

  return {
    v: 1,
    versionId: obj.versionId,
    expectedDurationMs:
      typeof obj.expectedDurationMs === 'number' &&
      Number.isFinite(obj.expectedDurationMs)
        ? obj.expectedDurationMs
        : 0,
    durationToleranceMs:
      typeof obj.durationToleranceMs === 'number' &&
      Number.isFinite(obj.durationToleranceMs)
        ? obj.durationToleranceMs
        : 2000,
    source:
      obj.source === 'wiki' || obj.source === 'cli-ai' || obj.source === 'user'
        ? obj.source
        : 'user',
    cast: obj.cast as string[],
    songParts: Array.isArray(obj.songParts)
      ? (obj.songParts as Array<[number, number, string]>)
      : undefined,
    segments: obj.segments as CompactCastTuple[],
  };
}

/**
 * Serializes compact `.cast.json` v1 with zero lyric text.
 */
export function serializeCompactCastJson(doc: CompactCastDocument): string {
  return JSON.stringify(doc);
}

/**
 * Converts an in-memory TrackCastTimeline to copyright-safe compact `.cast.json` v1.
 */
export function timelineToCompactCast(
  timeline: TrackCastTimeline,
  versionId: string,
  expectedDurationMs: number,
  source: 'user' | 'wiki' | 'cli-ai' = 'user',
): CompactCastDocument {
  const cast = timeline.members.map((m) => m.id);
  const castIndexMap = new Map(cast.map((id, i) => [id, i]));
  const subUnitMap = new Map(timeline.subUnits.map((u) => [u.id, u]));

  const tuples: CompactCastTuple[] = [];
  for (const seg of timeline.segments) {
    if (
      !Number.isFinite(seg.startMs) ||
      !Number.isFinite(seg.endMs) ||
      seg.endMs <= seg.startMs
    ) {
      continue;
    }
    const role: VocalRole = seg.role === 1 ? 1 : 0;
    if (seg.isAll) {
      tuples.push([seg.startMs, seg.endMs, [-1], role]);
      continue;
    }
    const expanded = expandSegmentMembers(seg, cast, subUnitMap);
    const indices = expanded.memberIds
      .map((id) => castIndexMap.get(id))
      .filter((idx): idx is number => idx !== undefined);
    tuples.push([seg.startMs, seg.endMs, indices, role]);
  }

  return {
    v: 1,
    versionId,
    expectedDurationMs,
    durationToleranceMs: 2500,
    source,
    cast,
    segments: tuples,
  };
}

/**
 * Expands compact `.cast.json` tuples onto local synced lyric lines (matched by time/index).
 */
export function compactCastToSegments(
  doc: CompactCastDocument,
  existingSegments: VocalSegment[] = [],
): VocalSegment[] {
  const sortedExisting = [...existingSegments].sort(
    (a, b) => a.startMs - b.startMs,
  );

  return doc.segments.map(([startMs, endMs, indices, role], idx) => {
    const isAll = indices.includes(-1);
    const memberIds = isAll
      ? []
      : indices
          .map((memberIdx) => doc.cast[memberIdx])
          .filter((id): id is string => Boolean(id));

    let matchedText = '';
    let bestDist = 1500;
    for (const ex of sortedExisting) {
      const dist = Math.abs(ex.startMs - startMs);
      if (dist <= bestDist && ex.text.trim()) {
        bestDist = dist;
        matchedText = ex.text;
      }
    }
    if (!matchedText && sortedExisting[idx]?.text) {
      matchedText = sortedExisting[idx].text;
    }

    return {
      id: `compact-${idx}-${startMs}`,
      lineIndex: idx,
      startMs,
      endMs,
      text: matchedText || `Segment ${idx + 1}`,
      memberIds,
      isAll,
      role,
      source:
        doc.source === 'cli-ai'
          ? 'ai'
          : doc.source === 'wiki'
            ? 'sidecar'
            : 'user',
      verified: doc.source !== 'cli-ai',
    };
  });
}

function parseTimestampToMs(raw: string): number {
  const val = raw.trim();
  if (val.endsWith('s')) {
    const secs = Number.parseFloat(val.slice(0, -1));
    return Number.isFinite(secs) ? Math.round(secs * 1000) : 0;
  }
  const parts = val.split(':').map((p) => Number.parseFloat(p));
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  if (parts.length === 1 && Number.isFinite(parts[0])) {
    return Math.round(parts[0] * 1000);
  }
  return 0;
}

function stripXmlTags(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses Apple Music `.ttml` (`ttm:agent` & `ttm:role="x-bg"`) into compact cast + segments.
 */
export function parseTtmlToCompactCast(
  xmlText: string,
  castIds: string[],
  versionId: string,
  expectedDurationMs = 0,
): { doc: CompactCastDocument; segments: VocalSegment[] } {
  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  const spanBgRegex =
    /<span\b[^>]*ttm:role=["']x-bg["'][^>]*>([\s\S]*?)<\/span>/gi;
  const segments: VocalSegment[] = [];
  const tuples: CompactCastTuple[] = [];

  let lineIndex = 0;
  for (const match of xmlText.matchAll(pRegex)) {
    const attrs = match[1];
    const body = match[2];
    const beginMatch = attrs.match(/\bbegin=["']([^"']+)["']/i);
    const endMatch = attrs.match(/\bend=["']([^"']+)["']/i);
    if (!beginMatch || !endMatch) continue;

    const startMs = parseTimestampToMs(beginMatch[1]);
    const endMs = Math.max(startMs + 200, parseTimestampToMs(endMatch[1]));
    const agentMatch = attrs.match(/\bttm:agent=["']([^"']+)["']/i);
    const agentRaw = agentMatch?.[1]?.toLowerCase() ?? 'v1';

    let indices: number[] = [];
    let isAll = false;
    if (agentRaw === 'all' || agentRaw === 'group' || agentRaw === 'v_all') {
      indices = [-1];
      isAll = true;
    } else {
      const agentNum = Number.parseInt(agentRaw.replace(/\D+/g, ''), 10);
      const castIdx =
        Number.isFinite(agentNum) && agentNum >= 1 && agentNum <= castIds.length
          ? agentNum - 1
          : 0;
      indices = castIds.length > 0 ? [castIdx] : [];
    }

    const bgMatches = Array.from(body.matchAll(spanBgRegex));
    const leadBody = body.replace(spanBgRegex, '');
    const leadText = stripXmlTags(leadBody);

    if (leadText) {
      const memberIds = isAll
        ? []
        : indices
            .map((i) => castIds[i])
            .filter((id): id is string => Boolean(id));
      segments.push({
        id: `ttml-${lineIndex}-lead`,
        lineIndex,
        startMs,
        endMs,
        text: leadText,
        memberIds,
        isAll,
        role: 0,
        source: 'sidecar',
        verified: true,
      });
      tuples.push([startMs, endMs, indices, 0]);
    }

    for (const bgMatch of bgMatches) {
      const bgText = stripXmlTags(bgMatch[1]);
      if (!bgText) continue;
      const bgIdx = castIds.length > 1 ? [1] : indices;
      const memberIds = bgIdx
        .filter((i) => i >= 0)
        .map((i) => castIds[i])
        .filter((id): id is string => Boolean(id));
      segments.push({
        id: `ttml-${lineIndex}-bg`,
        lineIndex,
        startMs,
        endMs,
        text: bgText,
        memberIds,
        role: 1,
        source: 'sidecar',
        verified: true,
      });
      tuples.push([startMs, endMs, bgIdx, 1]);
    }

    lineIndex += 1;
  }

  const maxEnd = segments.reduce(
    (acc, s) => Math.max(acc, s.endMs),
    expectedDurationMs,
  );
  return {
    doc: {
      v: 1,
      versionId,
      expectedDurationMs: maxEnd,
      durationToleranceMs: 2500,
      source: 'wiki',
      cast: [...castIds],
      segments: tuples,
    },
    segments,
  };
}

/**
 * Parses Enhanced `.lrc` with voice prefixes (`v1:`, `v2:`, `bg:`, `all:`) into compact cast + segments.
 */
export function parseEnhancedLrcToCompactCast(
  lrcText: string,
  castIds: string[],
  versionId: string,
  durationMs?: number,
): { doc: CompactCastDocument; segments: VocalSegment[] } {
  const baseSegments = parseLrcToSegments(lrcText, durationMs);
  const segments: VocalSegment[] = [];
  const tuples: CompactCastTuple[] = [];

  for (let i = 0; i < baseSegments.length; i += 1) {
    const base = baseSegments[i];
    const voiceMatch = base.text.match(/^(v\d+|bg|all)\s*:\s*(.*)$/i);
    let role: VocalRole = 0;
    let isAll = false;
    let indices: number[] = [];
    let cleanText = base.text;

    if (voiceMatch) {
      const tag = voiceMatch[1].toLowerCase();
      cleanText = voiceMatch[2].trim();
      if (tag === 'all') {
        isAll = true;
        indices = [-1];
      } else if (tag === 'bg') {
        role = 1;
        indices = castIds.length > 0 ? [0] : [];
      } else {
        const n = Number.parseInt(tag.slice(1), 10);
        const idx =
          Number.isFinite(n) && n >= 1 && n <= castIds.length ? n - 1 : 0;
        indices = castIds.length > 0 ? [idx] : [];
      }
    } else if (castIds.length > 0) {
      indices = [0];
    }

    const memberIds = isAll
      ? []
      : indices
          .map((idx) => castIds[idx])
          .filter((id): id is string => Boolean(id));

    segments.push({
      ...base,
      text: cleanText,
      memberIds,
      isAll,
      role,
      source: 'sidecar',
      verified: true,
    });
    tuples.push([base.startMs, base.endMs, indices, role]);
  }

  const maxEnd = segments.reduce(
    (acc, s) => Math.max(acc, s.endMs),
    durationMs ?? 0,
  );
  return {
    doc: {
      v: 1,
      versionId,
      expectedDurationMs: maxEnd,
      durationToleranceMs: 2500,
      source: 'wiki',
      cast: [...castIds],
      segments: tuples,
    },
    segments,
  };
}

export const DEMO_STAGE_DURATION_MS = 48_000;

export const DEMO_STAGE_TIMELINE: TrackCastTimeline = {
  schemaVersion: 1,
  trackKey: 'demo:liella-9',
  title: 'Mirai wa Kaze no You ni (9-Member Stage Demo)',
  groupName: 'Liella!',
  subUnits: [
    {
      id: 'catchu',
      name: 'CatChu!',
      parentId: 'liella',
      colorHex: '#ff6f61',
      memberIds: ['kanon', 'sumire', 'mei'],
    },
    {
      id: 'kaleidoscore',
      name: 'KALEIDOSCORE',
      parentId: 'liella',
      colorHex: '#64b5f6',
      memberIds: ['keke', 'ren'],
    },
    {
      id: 'syncrise',
      name: '5yncri5e!',
      parentId: 'liella',
      colorHex: '#ff9e40',
      memberIds: ['chisato', 'kinako', 'shiki', 'natsumi'],
    },
  ],
  members: [
    {
      id: 'kanon',
      name: 'Shibuya Kanon',
      displayName: 'Kanon',
      colorHex: '#ff7f27',
      aliases: ['澁谷かのん', 'Kanon Shibuya'],
      subUnitId: 'catchu',
    },
    {
      id: 'keke',
      name: 'Tang Keke',
      displayName: 'Keke',
      colorHex: '#7ed3f7',
      aliases: ['唐可可', 'Keke Tang'],
      subUnitId: 'kaleidoscore',
    },
    {
      id: 'chisato',
      name: 'Arashi Chisato',
      displayName: 'Chisato',
      colorHex: '#ff6b9d',
      aliases: ['嵐千砂都', 'Chisato Arashi'],
      subUnitId: 'syncrise',
    },
    {
      id: 'sumire',
      name: 'Heanna Sumire',
      displayName: 'Sumire',
      colorHex: '#76e05b',
      aliases: ['平安名すみれ', 'Sumire Heanna'],
      subUnitId: 'catchu',
    },
    {
      id: 'ren',
      name: 'Hazuki Ren',
      displayName: 'Ren',
      colorHex: '#3f51b5',
      aliases: ['葉月恋', 'Ren Hazuki'],
      subUnitId: 'kaleidoscore',
    },
    {
      id: 'kinako',
      name: 'Sakurakoji Kinako',
      displayName: 'Kinako',
      colorHex: '#ffe047',
      aliases: ['桜小路きな子', 'Kinako Sakurakoji'],
      subUnitId: 'syncrise',
    },
    {
      id: 'mei',
      name: 'Yoneme Mei',
      displayName: 'Mei',
      colorHex: '#ff3b30',
      aliases: ['米女メイ', 'Mei Yoneme'],
      subUnitId: 'catchu',
    },
    {
      id: 'shiki',
      name: 'Wakana Shiki',
      displayName: 'Shiki',
      colorHex: '#7fd8be',
      aliases: ['若菜四季', 'Shiki Wakana'],
      subUnitId: 'syncrise',
    },
    {
      id: 'natsumi',
      name: 'Onitsuka Natsumi',
      displayName: 'Natsumi',
      colorHex: '#ff6ec7',
      aliases: ['鬼塚夏美', 'Natsumi Onitsuka'],
      subUnitId: 'syncrise',
    },
  ],
  segments: [
    {
      id: 'demo-0',
      lineIndex: 0,
      startMs: 0,
      endMs: 4_000,
      text: 'Kaze ga fui te koko kara hajimaru',
      memberIds: ['kanon'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-1',
      lineIndex: 1,
      startMs: 4_000,
      endMs: 8_000,
      text: 'Mune no oku de hikaru yume no kakera',
      memberIds: ['keke'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-2a',
      lineIndex: 2,
      startMs: 8_000,
      endMs: 10_000,
      text: 'Te o nobaseba ',
      memberIds: ['chisato'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-2b',
      lineIndex: 2,
      startMs: 10_000,
      endMs: 12_000,
      text: 'kitto todoku hazu sa',
      memberIds: ['sumire'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-3',
      lineIndex: 3,
      startMs: 12_000,
      endMs: 16_000,
      text: 'Shinjita michi o massugu arukou',
      memberIds: ['ren'],
      source: 'ai',
      confidence: 0.74,
      verified: false,
    },
    {
      id: 'demo-4',
      lineIndex: 4,
      startMs: 16_000,
      endMs: 20_000,
      text: 'Chiisana ippo demo daijoubu da yo',
      memberIds: ['kinako', 'mei'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-5',
      lineIndex: 5,
      startMs: 20_000,
      endMs: 24_000,
      text: 'Atsui beat ga kokoro o yurashite',
      memberIds: ['kanon', 'sumire', 'mei'],
      ensembleId: 'catchu',
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-6',
      lineIndex: 6,
      startMs: 24_000,
      endMs: 28_000,
      text: 'Sora no ao ni tokeau harmony',
      memberIds: ['keke', 'ren'],
      ensembleId: 'kaleidoscore',
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-7',
      lineIndex: 7,
      startMs: 28_000,
      endMs: 32_000,
      text: 'Rhythm ni notte hashiridasu shunkan',
      memberIds: ['chisato', 'kinako', 'shiki', 'natsumi'],
      ensembleId: 'syncrise',
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-8',
      lineIndex: 8,
      startMs: 32_000,
      endMs: 36_000,
      text: 'Kagayaki wa itsumo bokura no naka ni',
      memberIds: ['shiki'],
      source: 'ai',
      confidence: 0.68,
      verified: false,
    },
    {
      id: 'demo-9',
      lineIndex: 9,
      startMs: 36_000,
      endMs: 40_000,
      text: 'Egao de tsunaida kyoo no saki e',
      memberIds: ['natsumi'],
      source: 'user',
      verified: true,
    },
    {
      id: 'demo-10',
      lineIndex: 10,
      startMs: 40_000,
      endMs: 48_000,
      text: 'Mirai wa kaze no you ni — minna de utaou!',
      memberIds: [],
      isAll: true,
      source: 'user',
      verified: true,
    },
  ],
};
