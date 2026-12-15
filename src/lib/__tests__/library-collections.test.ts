import { describe, expect, test } from 'vite-plus/test';

import type { Playlist, Track } from '../../generated/typings';
import {
  buildAlbums,
  buildArtists,
  buildFolders,
  buildPlaylistSummaries,
  decodeCollectionKey,
  encodeCollectionKey,
  formatCollectionDuration,
} from '../library-collections';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: 't1',
    path: 'C:\\Music\\AZALEA\\Amazing Travel DNA\\01.flac',
    title: 'Amazing Travel DNA',
    album: 'Amazing Travel DNA',
    album_artist: 'AZALEA',
    artists: ['AZALEA'],
    genres: ['J-Pop'],
    year: 2020,
    duration: 255,
    track_no: 1,
    track_of: 3,
    disk_no: 1,
    disk_of: 1,
    is_compilation: false,
    sample_rate: null,
    bit_depth: null,
    bitrate: null,
    format_label: '',
    is_lossless: false,
    is_hires: false,
    isrc: null,
    lyrics: null,
    title_romaji: '',
    album_romaji: '',
    album_artist_romaji: '',
    artists_romaji: [],
    ...overrides,
  };
}

describe('library-collections', () => {
  test('round-trips URL-safe keys with slashes, backslashes, and CJK', () => {
    const samples = [
      "AZALEA::'S/' The Way/Sophie",
      'C:\\Users\\kusha\\Music\\25時、ナイトコードで。',
      '__compilation__::Best / Vol. 2',
    ];

    for (const sample of samples) {
      const encoded = encodeCollectionKey(sample);
      expect(encoded).not.toMatch(/[+/=]/);
      expect(decodeCollectionKey(encoded)).toBe(sample);
    }
  });

  test('buildAlbums groups tracks by owner + album and sorts by disc/track', () => {
    const tracks: Track[] = [
      makeTrack({ id: 't2', title: 'Track 2', track_no: 2 }),
      makeTrack({ id: 't1', title: 'Track 1', track_no: 1 }),
      makeTrack({
        id: 't3',
        album: 'Other Album',
        path: 'C:\\Music\\Other\\01.mp3',
        track_no: 1,
      }),
    ];

    const albums = buildAlbums(tracks);
    expect(albums).toHaveLength(2);
    expect(albums[0].name).toBe('Amazing Travel DNA');
    expect(albums[0].tracks.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(albums[0].isHiRes).toBe(true);
    expect(albums[1].name).toBe('Other Album');
    expect(albums[1].isHiRes).toBe(false);
  });

  test('buildArtists picks dominant album cover and aggregates counts', () => {
    const tracks: Track[] = [
      makeTrack({ id: 'a1', album: 'Single', track_no: 1 }),
      makeTrack({ id: 'a2', album: 'Full LP', track_no: 1 }),
      makeTrack({ id: 'a3', album: 'Full LP', track_no: 2 }),
    ];

    const artists = buildArtists(tracks);
    expect(artists).toHaveLength(1);
    expect(artists[0].name).toBe('AZALEA');
    expect(artists[0].albumCount).toBe(2);
    expect(artists[0].trackCount).toBe(3);
    expect(artists[0].coverTrack.album).toBe('Full LP');
  });

  test('buildFolders groups by parent directory and counts hi-res tracks', () => {
    const tracks: Track[] = [
      makeTrack({
        id: 'f1',
        path: 'D:\\Music\\[2020] AZALEA\\01.flac',
      }),
      makeTrack({
        id: 'f2',
        path: 'D:\\Music\\[2020] AZALEA\\02.mp3',
      }),
    ];

    const folders = buildFolders(tracks);
    expect(folders).toHaveLength(1);
    expect(folders[0].name).toBe('[2020] AZALEA');
    expect(folders[0].trackCount).toBe(2);
    expect(folders[0].hiResCount).toBe(1);
  });

  test('buildPlaylistSummaries resolves tracks and picks distinct covers', () => {
    const tracks: Track[] = [
      makeTrack({ id: 'p1', album: 'Album A', duration: 120 }),
      makeTrack({ id: 'p2', album: 'Album B', duration: 180 }),
    ];
    const playlists: Playlist[] = [
      { id: 'pl-1', name: 'Mix', tracks: ['p1', 'p2'], import_path: null },
    ];

    const summaries = buildPlaylistSummaries(playlists, tracks);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].trackCount).toBe(2);
    expect(summaries[0].totalDuration).toBe(300);
    expect(summaries[0].coverTracks).toHaveLength(2);
    expect(formatCollectionDuration(300)).toBe('5 min');
    expect(formatCollectionDuration(5400)).toBe('1.5 h');
  });
});
