import type { Track } from '../generated/typings';
import { contrastRatio } from './m3-palette';

export interface CastMember {
  id: string;
  name: string;
  displayName: string;
  colorHex: string;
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

export interface VocalSegment {
  id: string;
  lineIndex: number;
  startMs: number;
  endMs: number;
  text: string;
  memberIds: string[];
  ensembleId?: string | null;
  isAll?: boolean;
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
