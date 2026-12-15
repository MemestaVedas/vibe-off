import type { Playlist, Track } from '../generated/typings';

const LOSSLESS_EXTENSIONS = new Set([
  'flac',
  'wav',
  'alac',
  'aiff',
  'aif',
  'dsf',
  'dff',
  'ape',
  'wv',
]);

const HIRES_PATTERN = /\b(hi-res|high-resolution|24-bit|24bit|96khz|192khz)\b/i;

export type AlbumSummary = {
  id: string;
  key: string;
  name: string;
  nameRomaji: string;
  artist: string;
  artistRomaji: string;
  artists: string[];
  artistsRomaji: string[];
  year: number | null;
  genres: string[];
  tracks: Track[];
  trackCount: number;
  totalDuration: number;
  coverTrack: Track;
  isHiRes: boolean;
  formatBadge: string | null;
  isCompilation: boolean;
};

export type ArtistSummary = {
  name: string;
  nameRomaji: string;
  tracks: Track[];
  albums: AlbumSummary[];
  albumCount: number;
  trackCount: number;
  totalDuration: number;
  coverTrack: Track;
  isHiRes: boolean;
};

export type FolderSummary = {
  id: string;
  path: string;
  name: string;
  parentPath: string;
  tracks: Track[];
  trackCount: number;
  hiResCount: number;
  totalDuration: number;
  coverTrack: Track;
};

export type PlaylistSummary = {
  playlist: Playlist;
  tracks: Track[];
  trackCount: number;
  totalDuration: number;
  coverTracks: Track[];
  isHiRes: boolean;
};

/**
 * Encodes an arbitrary string (including `/`, `\`, `:`, CJK) into a URL-safe base64url token.
 */
export function encodeCollectionKey(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Decodes a base64url token produced by `encodeCollectionKey`.
 */
export function decodeCollectionKey(param: string): string {
  try {
    let base64 = param.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4;
    if (pad > 0) {
      base64 += '='.repeat(4 - pad);
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return param;
  }
}

export function getFileExtension(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? path;
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const fileName = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) {
    return '';
  }
  return fileName.slice(dot + 1).toLowerCase();
}

export function isTrackHiRes(track: Track): boolean {
  if (track.format_label.length > 0) {
    return track.is_hires || track.is_lossless;
  }
  const ext = getFileExtension(track.path);
  if (LOSSLESS_EXTENSIONS.has(ext)) {
    return true;
  }
  return HIRES_PATTERN.test(track.album) || HIRES_PATTERN.test(track.title);
}

export function getTrackFormatBadge(track: Track): string | null {
  if (track.is_hires) {
    return 'HI-RES';
  }
  if (track.is_lossless) {
    return track.format_label.startsWith('FLAC') ? 'FLAC' : 'LOSSLESS';
  }
  if (track.format_label.length > 0) {
    return null;
  }
  if (HIRES_PATTERN.test(track.album) || HIRES_PATTERN.test(track.title)) {
    return 'HI-RES';
  }
  const ext = getFileExtension(track.path);
  if (LOSSLESS_EXTENSIONS.has(ext)) {
    return ext === 'flac' ? 'FLAC' : 'HI-RES';
  }
  return null;
}

export function getPrimaryArtist(track: Track): string {
  if (track.album_artist.trim().length > 0) {
    return track.album_artist.trim();
  }
  if (track.artists.length > 0 && track.artists[0].trim().length > 0) {
    return track.artists[0].trim();
  }
  return 'Unknown Artist';
}

function compareAlbumTracks(a: Track, b: Track): number {
  const diskA = a.disk_no ?? 1;
  const diskB = b.disk_no ?? 1;
  if (diskA !== diskB) return diskA - diskB;

  const trackA = a.track_no ?? Number.MAX_SAFE_INTEGER;
  const trackB = b.track_no ?? Number.MAX_SAFE_INTEGER;
  if (trackA !== trackB) return trackA - trackB;

  return a.title.localeCompare(b.title);
}

const albumsCache = new WeakMap<Track[], AlbumSummary[]>();
const artistsCache = new WeakMap<Track[], ArtistSummary[]>();
const foldersCache = new WeakMap<Track[], FolderSummary[]>();

export function buildAlbums(tracks: Track[]): AlbumSummary[] {
  const cached = albumsCache.get(tracks);
  if (cached) {
    return cached;
  }

  const groups = new Map<string, Track[]>();

  for (const track of tracks) {
    const albumName = track.album.trim() || 'Unknown Album';
    const owner = track.is_compilation
      ? '__compilation__'
      : getPrimaryArtist(track);
    const key = `${owner}::${albumName}`;
    const list = groups.get(key);
    if (list) {
      list.push(track);
    } else {
      groups.set(key, [track]);
    }
  }

  const albums: AlbumSummary[] = [];

  for (const [key, rawTracks] of groups.entries()) {
    const sortedTracks = [...rawTracks].sort(compareAlbumTracks);
    const first = sortedTracks[0];
    const albumName = first.album.trim() || 'Unknown Album';
    const isCompilation = sortedTracks.some((t) => t.is_compilation);
    const artistSet = new Set<string>();
    const artistRomajiMap = new Map<string, string>();
    const genreSet = new Set<string>();
    let totalDuration = 0;
    let year: number | null = null;
    let isHiRes = false;
    let formatBadge: string | null = null;
    let nameRomaji = '';
    let albumArtistRomaji = '';

    for (const track of sortedTracks) {
      totalDuration += track.duration;
      if (year == null && track.year != null) {
        year = track.year;
      }
      if (!nameRomaji && track.album_romaji.trim()) {
        nameRomaji = track.album_romaji.trim();
      }
      if (!albumArtistRomaji && track.album_artist_romaji.trim()) {
        albumArtistRomaji = track.album_artist_romaji.trim();
      }
      for (let i = 0; i < track.artists.length; i += 1) {
        const artist = track.artists[i].trim();
        if (!artist) continue;
        artistSet.add(artist);
        const romaji = track.artists_romaji?.[i]?.trim() ?? '';
        if (romaji && !artistRomajiMap.has(artist)) {
          artistRomajiMap.set(artist, romaji);
        }
      }
      for (const genre of track.genres) {
        if (genre.trim()) genreSet.add(genre.trim());
      }
      if (!isHiRes && isTrackHiRes(track)) {
        isHiRes = true;
      }
      if (formatBadge == null) {
        formatBadge = getTrackFormatBadge(track);
      }
    }

    const displayArtist = isCompilation
      ? 'Various Artists'
      : getPrimaryArtist(first);
    const artistList = Array.from(artistSet);
    const artistRomaji = isCompilation
      ? ''
      : albumArtistRomaji || artistRomajiMap.get(displayArtist) || '';

    albums.push({
      id: encodeCollectionKey(key),
      key,
      name: albumName,
      nameRomaji,
      artist: displayArtist,
      artistRomaji,
      artists: artistList,
      artistsRomaji: artistList.map((a) => artistRomajiMap.get(a) ?? ''),
      year,
      genres: Array.from(genreSet),
      tracks: sortedTracks,
      trackCount: sortedTracks.length,
      totalDuration,
      coverTrack: sortedTracks[0],
      isHiRes,
      formatBadge,
      isCompilation,
    });
  }

  albums.sort((a, b) => a.name.localeCompare(b.name));
  albumsCache.set(tracks, albums);
  return albums;
}

export function buildArtists(tracks: Track[]): ArtistSummary[] {
  const cached = artistsCache.get(tracks);
  if (cached) {
    return cached;
  }

  const byArtist = new Map<string, Track[]>();

  for (const track of tracks) {
    const artistNames =
      track.artists.length > 0
        ? track.artists.map((a) => a.trim()).filter(Boolean)
        : [getPrimaryArtist(track)];
    const uniqueNames = new Set(
      artistNames.length > 0 ? artistNames : ['Unknown Artist'],
    );

    for (const name of uniqueNames) {
      const list = byArtist.get(name);
      if (list) {
        list.push(track);
      } else {
        byArtist.set(name, [track]);
      }
    }
  }

  const artists: ArtistSummary[] = [];

  for (const [name, artistTracks] of byArtist.entries()) {
    const albums = buildAlbums(artistTracks);
    let totalDuration = 0;
    let isHiRes = false;

    for (const track of artistTracks) {
      totalDuration += track.duration;
      if (!isHiRes && isTrackHiRes(track)) {
        isHiRes = true;
      }
    }

    // Most common cover: first track from the artist's largest album
    let dominantAlbum = albums[0];
    for (const album of albums) {
      if (album.trackCount > (dominantAlbum?.trackCount ?? 0)) {
        dominantAlbum = album;
      }
    }

    let nameRomaji = '';
    for (const track of artistTracks) {
      const idx = track.artists.findIndex((a) => a.trim() === name);
      if (idx >= 0 && track.artists_romaji?.[idx]?.trim()) {
        nameRomaji = track.artists_romaji[idx].trim();
        break;
      }
      if (
        track.album_artist.trim() === name &&
        track.album_artist_romaji.trim()
      ) {
        nameRomaji = track.album_artist_romaji.trim();
        break;
      }
    }

    artists.push({
      name,
      nameRomaji,
      tracks: artistTracks,
      albums,
      albumCount: albums.length,
      trackCount: artistTracks.length,
      totalDuration,
      coverTrack: dominantAlbum ? dominantAlbum.coverTrack : artistTracks[0],
      isHiRes,
    });
  }

  artists.sort((a, b) => a.name.localeCompare(b.name));
  artistsCache.set(tracks, artists);
  return artists;
}

export function getParentDirectory(filePath: string): {
  dirPath: string;
  folderName: string;
  parentPath: string;
} {
  const normalized = filePath.replace(/[\\/]+$/, '');
  const lastSep = Math.max(
    normalized.lastIndexOf('/'),
    normalized.lastIndexOf('\\'),
  );
  if (lastSep <= 0) {
    return { dirPath: '/', folderName: 'Root', parentPath: '' };
  }

  const dirPath = normalized.slice(0, lastSep);
  const parentSep = Math.max(
    dirPath.lastIndexOf('/'),
    dirPath.lastIndexOf('\\'),
  );
  const folderName =
    parentSep >= 0 ? dirPath.slice(parentSep + 1) : dirPath || 'Root';
  const parentPath = parentSep > 0 ? dirPath.slice(0, parentSep) : '';

  return { dirPath, folderName: folderName || dirPath, parentPath };
}

export function buildFolders(tracks: Track[]): FolderSummary[] {
  const cached = foldersCache.get(tracks);
  if (cached) {
    return cached;
  }

  const byFolder = new Map<
    string,
    { name: string; parentPath: string; tracks: Track[] }
  >();

  for (const track of tracks) {
    const { dirPath, folderName, parentPath } = getParentDirectory(track.path);
    const existing = byFolder.get(dirPath);
    if (existing) {
      existing.tracks.push(track);
    } else {
      byFolder.set(dirPath, {
        name: folderName,
        parentPath,
        tracks: [track],
      });
    }
  }

  const folders: FolderSummary[] = [];

  for (const [dirPath, entry] of byFolder.entries()) {
    const sorted = [...entry.tracks].sort(compareAlbumTracks);
    let hiResCount = 0;
    let totalDuration = 0;

    for (const track of sorted) {
      totalDuration += track.duration;
      if (isTrackHiRes(track)) {
        hiResCount += 1;
      }
    }

    folders.push({
      id: encodeCollectionKey(dirPath),
      path: dirPath,
      name: entry.name,
      parentPath: entry.parentPath,
      tracks: sorted,
      trackCount: sorted.length,
      hiResCount,
      totalDuration,
      coverTrack: sorted[0],
    });
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  foldersCache.set(tracks, folders);
  return folders;
}

export function buildPlaylistSummaries(
  playlists: Playlist[],
  allTracks: Track[],
): PlaylistSummary[] {
  const trackById = new Map<string, Track>();
  for (const track of allTracks) {
    trackById.set(track.id, track);
  }

  return playlists.map((playlist) => {
    const resolved: Track[] = [];
    const coverTracks: Track[] = [];
    const seenAlbums = new Set<string>();
    let totalDuration = 0;
    let isHiRes = false;

    for (const trackId of playlist.tracks) {
      const track = trackById.get(trackId);
      if (!track) continue;
      resolved.push(track);
      totalDuration += track.duration;
      if (!isHiRes && isTrackHiRes(track)) {
        isHiRes = true;
      }
      const albumKey = `${getPrimaryArtist(track)}::${track.album}`;
      if (coverTracks.length < 4 && !seenAlbums.has(albumKey)) {
        seenAlbums.add(albumKey);
        coverTracks.push(track);
      }
    }

    if (coverTracks.length === 0 && resolved.length > 0) {
      coverTracks.push(resolved[0]);
    }

    return {
      playlist,
      tracks: resolved,
      trackCount: resolved.length,
      totalDuration,
      coverTracks,
      isHiRes,
    };
  });
}

export function formatCollectionDuration(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const totalMinutes = Math.floor(rounded / 60);
  if (totalMinutes < 1) {
    return `${rounded} s`;
  }
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = totalMinutes / 60;
  return `${hours.toFixed(1).replace(/\.0$/, '')} h`;
}
