import type { Track } from '../generated/typings';

export type TrackVersion =
  | 'full'
  | 'solo'
  | 'off-vocal'
  | 'remix'
  | 'live'
  | 'other';

export interface TrackIdentity {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  normTitle: string;
  normArtist: string;
  songId: string;
  version: TrackVersion;
  soloLabel?: string;
}

const OFF_VOCAL_LABEL_REGEX =
  /^(?:off[\s-]?vocal|instrumental|inst\.?|karaoke|オフボーカル|インスト|カラオケ)(?:\s+(?:ver\.?|version|mix|edit))?$/i;

const BRACKET_GROUP_REGEX = /[(\[]([^()\[\]]+)[)\]]/g;
const TRAILING_DASH_SUFFIX_REGEX = /\s+[-–—―]\s+([^-–—―]+)$/;

/**
 * Normalizes text with Unicode NFKC, lower-casing, and collapsed whitespace.
 */
export function normalizeText(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Returns true if the track title carries an explicit off-vocal / instrumental / karaoke
 * version tag in brackets (including full-width) or after a trailing spaced dash.
 * Bare words inside titles (e.g. "Instrumental Love") return false.
 */
export function isOffVocalTitle(title: string): boolean {
  const nfkc = title.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!nfkc) return false;

  for (const match of nfkc.matchAll(BRACKET_GROUP_REGEX)) {
    const inner = match[1]?.trim() ?? '';
    if (OFF_VOCAL_LABEL_REGEX.test(inner)) {
      return true;
    }
  }

  const dashMatch = nfkc.match(TRAILING_DASH_SUFFIX_REGEX);
  if (dashMatch) {
    const suffix = dashMatch[1]?.trim() ?? '';
    if (OFF_VOCAL_LABEL_REGEX.test(suffix)) {
      return true;
    }
  }

  return false;
}

function classifySuffixLabel(rawInner: string): {
  version: TrackVersion;
  soloLabel?: string;
  isVersionTag: boolean;
} {
  const inner = normalizeText(rawInner);
  if (!inner) {
    return { version: 'full', isVersionTag: false };
  }

  if (OFF_VOCAL_LABEL_REGEX.test(inner)) {
    return { version: 'off-vocal', isVersionTag: true };
  }

  if (/\bsolo\b|ソロ/i.test(inner)) {
    const cleaned = rawInner
      .normalize('NFKC')
      .replace(/\b(?:solo|ver\.?|version|mix)\b/gi, '')
      .replace(/ソロ/g, '')
      .trim();
    return {
      version: 'solo',
      soloLabel: cleaned || rawInner.normalize('NFKC').trim(),
      isVersionTag: true,
    };
  }

  if (/\b(?:remix|re-mix)\b|リミックス/i.test(inner)) {
    return { version: 'remix', isVersionTag: true };
  }

  if (/\blive\b|ライブ/i.test(inner)) {
    return { version: 'live', isVersionTag: true };
  }

  const soloMixMatch = inner.match(
    /^(?!.*\b(?:tv|short|movie|game|album|inst|off|acoustic|piano|club|dub|radio|extended|full|original)\b)(.+?)\s+mix$/i,
  );
  if (soloMixMatch) {
    const label = rawInner
      .normalize('NFKC')
      .replace(/\s+mix$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      version: 'solo',
      soloLabel: label || soloMixMatch[1].trim(),
      isVersionTag: true,
    };
  }

  if (
    /\b(?:ver\.?|version|edit|size|acoustic|piano|short|tv|movie|game|album)\b/i.test(
      inner,
    )
  ) {
    return { version: 'other', isVersionTag: true };
  }

  return { version: 'full', isVersionTag: false };
}

/**
 * Extracts version classification and stripped base title from a track title
 * so solo/off-vocal/remix/live editions are never mistaken for the full version.
 */
export function classifyTrackVersion(title: string): {
  baseTitle: string;
  version: TrackVersion;
  soloLabel?: string;
} {
  const nfkc = title.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!nfkc) {
    return { baseTitle: '', version: 'full' };
  }

  let version: TrackVersion = 'full';
  let soloLabel: string | undefined;
  let working = nfkc;

  working = working.replace(BRACKET_GROUP_REGEX, (fullMatch, inner: string) => {
    const classified = classifySuffixLabel(inner);
    if (!classified.isVersionTag) {
      return fullMatch;
    }
    if (version === 'full' || classified.version === 'off-vocal') {
      version = classified.version;
      if (classified.soloLabel) {
        soloLabel = classified.soloLabel;
      }
    }
    return '';
  });

  const dashMatch = working.match(TRAILING_DASH_SUFFIX_REGEX);
  if (dashMatch) {
    const classified = classifySuffixLabel(dashMatch[1]);
    if (classified.isVersionTag) {
      if (version === 'full' || classified.version === 'off-vocal') {
        version = classified.version;
        if (classified.soloLabel) {
          soloLabel = classified.soloLabel;
        }
      }
      working = working.slice(0, dashMatch.index).trim();
    }
  }

  const cleanedBase = working.replace(/\s+/g, ' ').trim();
  return {
    baseTitle: cleanedBase || nfkc,
    version,
    soloLabel,
  };
}

/**
 * Builds normalized matching fields, version metadata, and shared songId for a track.
 */
export function buildTrackIdentity(track: Track): TrackIdentity {
  const artist = track.artists.join(', ');
  const { baseTitle, version, soloLabel } = classifyTrackVersion(track.title);
  const normTitle = normalizeText(track.title);
  const normArtist = normalizeText(artist);
  const songId = normalizeText(baseTitle) || normTitle;

  return {
    trackId: track.id,
    title: track.title,
    artist,
    album: track.album,
    durationMs: Math.round(track.duration * 1000),
    normTitle,
    normArtist,
    songId,
    version,
    soloLabel,
  };
}

/**
 * Rounds duration in ms into a 3-second bucket for cache lookups.
 */
export function durationBucket(durationMs: number): number {
  return Math.round(Math.max(0, durationMs) / 3000) * 3;
}
