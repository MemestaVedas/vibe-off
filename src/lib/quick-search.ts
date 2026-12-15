import type { Track } from '../generated/typings';
import type { AlbumSummary, ArtistSummary } from './library-collections';

export type QuickSearchCategory = 'songs' | 'artists' | 'albums';

export interface ScoredMatch<T> {
  item: T;
  score: number;
  matchKind: 'exact' | 'compact' | 'fuzzy';
}

export interface QuickSearchResult {
  songs: ScoredMatch<Track>[];
  artists: ScoredMatch<ArtistSummary>[];
  albums: ScoredMatch<AlbumSummary>[];
  primaryCategory: QuickSearchCategory | null;
}

export function normalizePlain(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeCompact(text: string): string {
  return normalizePlain(text).replace(/[^a-z0-9\p{L}\p{N}]/gu, '');
}

/**
 * Folds common spoken-English / romaji phonetic equivalences so voice transcripts
 * like "I c e c r e a m" or "ice cream" match stylized titles/artists like "AiScReam".
 */
export function phoneticFold(compact: string): string {
  return compact
    .replace(/ph/g, 'f')
    .replace(/qu/g, 'kw')
    .replace(/ai/g, 'i')
    .replace(/ei/g, 'e')
    .replace(/ou/g, 'o')
    .replace(/uu/g, 'u')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/ea/g, 'i')
    .replace(/sc(?=[eiy])/g, 's')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/(.)\1+/g, '$1');
}

function longestCommonSubsequenceLength(a: string, b: string): number {
  if (a.length === 0 || b.length === 0) return 0;
  const cols = b.length + 1;
  let prev = new Array<number>(cols).fill(0);
  let curr = new Array<number>(cols).fill(0);

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = Math.max(prev[j], curr[j - 1]);
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }

  return prev[b.length];
}

function diceBigrams(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = counts.get(bg) ?? 0;
    if (count > 0) {
      matches++;
      counts.set(bg, count - 1);
    }
  }
  return (2 * matches) / (a.length - 1 + (b.length - 1));
}

export function scoreQueryMatch(
  query: string,
  candidate: string,
): { score: number; matchKind: 'exact' | 'compact' | 'fuzzy' } | null {
  const qPlain = normalizePlain(query);
  const cPlain = normalizePlain(candidate);
  if (!qPlain || !cPlain) return null;

  if (cPlain === qPlain) {
    return { score: 1000, matchKind: 'exact' };
  }
  if (cPlain.startsWith(qPlain)) {
    return { score: 900, matchKind: 'exact' };
  }
  if (cPlain.includes(qPlain)) {
    return { score: 800, matchKind: 'exact' };
  }

  const qCompact = normalizeCompact(query);
  const cCompact = normalizeCompact(candidate);
  if (!qCompact || !cCompact) return null;

  if (cCompact === qCompact) {
    return { score: 780, matchKind: 'compact' };
  }
  if (cCompact.startsWith(qCompact)) {
    return { score: 740, matchKind: 'compact' };
  }
  if (cCompact.includes(qCompact)) {
    return { score: 700, matchKind: 'compact' };
  }

  // Fuzzy / spoken-letter fallback for queries with >= 4 alphanumeric characters
  if (qCompact.length >= 4) {
    const qPhon = phoneticFold(qCompact);
    const cPhon = phoneticFold(cCompact);

    if (cPhon === qPhon) {
      return { score: 660, matchKind: 'fuzzy' };
    }
    if (cPhon.includes(qPhon) || qPhon.includes(cPhon)) {
      return { score: 620, matchKind: 'fuzzy' };
    }

    const lcs = longestCommonSubsequenceLength(qCompact, cCompact);
    const phonLcs = longestCommonSubsequenceLength(qPhon, cPhon);
    const bestLcs = Math.max(lcs, phonLcs);
    const minNeeded = Math.min(4, qCompact.length);
    const maxLen = Math.max(qCompact.length, cCompact.length);
    const overlapRatio = bestLcs / maxLen;
    const dice = Math.max(
      diceBigrams(qCompact, cCompact),
      diceBigrams(qPhon, cPhon),
    );

    if (
      bestLcs >= minNeeded &&
      (overlapRatio >= 0.58 || (bestLcs >= 5 && dice >= 0.5))
    ) {
      const score = Math.round(400 + overlapRatio * 140 + dice * 100);
      return { score, matchKind: 'fuzzy' };
    }
  }

  return null;
}

function bestMatchAcrossFields(
  query: string,
  fields: Array<{ text: string; weight: number }>,
): { score: number; matchKind: 'exact' | 'compact' | 'fuzzy' } | null {
  let best: { score: number; matchKind: 'exact' | 'compact' | 'fuzzy' } | null =
    null;

  for (const field of fields) {
    const res = scoreQueryMatch(query, field.text);
    if (!res) continue;
    const weighted = res.score + field.weight;
    if (!best || weighted > best.score) {
      best = { score: weighted, matchKind: res.matchKind };
    }
  }

  return best;
}

/**
 * Runs quick search across Songs, Artists, and Albums, returning ranked matches
 * and the strict cascade `primaryCategory`: Songs -> Artists -> Albums.
 */
export function runQuickSearch(
  query: string,
  tracks: Track[],
  artists: ArtistSummary[],
  albums: AlbumSummary[],
  limitPerCategory = 24,
): QuickSearchResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      songs: [],
      artists: [],
      albums: [],
      primaryCategory: null,
    };
  }

  const songs: ScoredMatch<Track>[] = [];
  for (const track of tracks) {
    const m = bestMatchAcrossFields(trimmed, [
      { text: track.title, weight: 40 },
      { text: track.title_romaji, weight: 40 },
      { text: track.artists.join(' '), weight: 10 },
      { text: (track.artists_romaji ?? []).join(' '), weight: 10 },
      { text: track.album, weight: 0 },
      { text: track.album_romaji, weight: 0 },
    ]);
    if (m) {
      songs.push({ item: track, score: m.score, matchKind: m.matchKind });
    }
  }
  songs.sort(
    (a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title),
  );

  const artistMatches: ScoredMatch<ArtistSummary>[] = [];
  for (const artist of artists) {
    const m = bestMatchAcrossFields(trimmed, [
      { text: artist.name, weight: 0 },
      { text: artist.nameRomaji, weight: 0 },
    ]);
    if (m) {
      artistMatches.push({
        item: artist,
        score: m.score,
        matchKind: m.matchKind,
      });
    }
  }
  artistMatches.sort(
    (a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name),
  );

  const albumMatches: ScoredMatch<AlbumSummary>[] = [];
  for (const album of albums) {
    const m = bestMatchAcrossFields(trimmed, [
      { text: album.name, weight: 25 },
      { text: album.nameRomaji, weight: 25 },
      { text: album.artist, weight: 0 },
      { text: album.artistRomaji, weight: 0 },
    ]);
    if (m) {
      albumMatches.push({
        item: album,
        score: m.score,
        matchKind: m.matchKind,
      });
    }
  }
  albumMatches.sort(
    (a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name),
  );

  const trimmedSongs = songs.slice(0, limitPerCategory);
  const trimmedArtists = artistMatches.slice(0, limitPerCategory);
  const trimmedAlbums = albumMatches.slice(0, limitPerCategory);

  const primaryCategory: QuickSearchCategory | null =
    trimmedSongs.length > 0
      ? 'songs'
      : trimmedArtists.length > 0
        ? 'artists'
        : trimmedAlbums.length > 0
          ? 'albums'
          : null;

  return {
    songs: trimmedSongs,
    artists: trimmedArtists,
    albums: trimmedAlbums,
    primaryCategory,
  };
}
