import type { MetadataDisplayMode, Track } from '../generated/typings';
import type { AlbumSummary, ArtistSummary } from './library-collections';

const JP_SCRIPT_RE =
  /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF\uFF66-\uFF9F]/;

export function hasJapaneseText(text: string): boolean {
  return JP_SCRIPT_RE.test(text);
}

/**
 * Formats an original metadata string alongside its cached romaji transliteration
 * according to the user's `metadata_display_mode` setting.
 * Non-Japanese strings or empty/identical romaji never duplicate.
 */
export function formatDisplayName(
  original: string,
  romaji: string | null | undefined,
  mode: MetadataDisplayMode,
): string {
  if (!original) return '';
  if (mode === 'original') return original;

  const cleanRomaji = romaji?.trim() ?? '';
  if (
    !cleanRomaji ||
    !hasJapaneseText(original) ||
    cleanRomaji.toLowerCase() === original.trim().toLowerCase()
  ) {
    return original;
  }

  if (mode === 'romaji') {
    return cleanRomaji;
  }

  return `${original} - ${cleanRomaji}`;
}

export function formatTrackTitle(
  track: Pick<Track, 'title' | 'title_romaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(track.title, track.title_romaji, mode);
}

export function formatTrackAlbum(
  track: Pick<Track, 'album' | 'album_romaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(track.album, track.album_romaji, mode);
}

export function formatTrackAlbumArtist(
  track: Pick<Track, 'album_artist' | 'album_artist_romaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(track.album_artist, track.album_artist_romaji, mode);
}

export function formatTrackArtists(
  track: Pick<Track, 'artists' | 'artists_romaji'>,
  mode: MetadataDisplayMode,
): string {
  const romajiList = track.artists_romaji ?? [];
  return track.artists
    .map((artist, idx) => formatDisplayName(artist, romajiList[idx], mode))
    .join(', ');
}

export function formatAlbumName(
  album: Pick<AlbumSummary, 'name' | 'nameRomaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(album.name, album.nameRomaji, mode);
}

export function formatAlbumArtist(
  album: Pick<AlbumSummary, 'artist' | 'artistRomaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(album.artist, album.artistRomaji, mode);
}

export function formatArtistName(
  artist: Pick<ArtistSummary, 'name' | 'nameRomaji'>,
  mode: MetadataDisplayMode,
): string {
  return formatDisplayName(artist.name, artist.nameRomaji, mode);
}
