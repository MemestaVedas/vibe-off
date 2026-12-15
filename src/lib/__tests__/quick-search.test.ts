import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import { buildAlbums, buildArtists } from '../library-collections';
import { runQuickSearch, scoreQueryMatch } from '../quick-search';

function makeTrack(
  partial: Partial<Track> & { id: string; title: string },
): Track {
  return {
    path: `/music/${partial.id}.flac`,
    album: 'Default Album',
    album_artist: 'Default Artist',
    artists: ['Default Artist'],
    genres: [],
    year: 2025,
    duration: 200,
    track_no: 1,
    track_of: 1,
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
    ...partial,
  };
}

describe('quick-search', () => {
  test('matches spaced-letter speech transcript "I c e c r e a m" and "ice cream" to AiScReam', () => {
    expect(scoreQueryMatch('I c e c r e a m', 'AiScReam')).not.toBeNull();
    expect(scoreQueryMatch('ice cream', 'AiScReam')).not.toBeNull();
    expect(
      scoreQueryMatch('I c e c r e a m', 'Ice Cream Love!'),
    ).not.toBeNull();
  });

  test('strictly cascades Songs -> Artists -> Albums', () => {
    const tracks = [
      makeTrack({
        id: '1',
        title: 'Snow halation',
        artists: ['μ’s'],
        album_artist: 'μ’s',
        album: 'Winter Memories',
      }),
      makeTrack({
        id: '2',
        title: 'Torikoriko PLEASE!!',
        artists: ['AZALEA'],
        album_artist: 'AZALEA',
        album: 'Galaxy Hide',
      }),
      makeTrack({
        id: '3',
        title: 'Lonely Star',
        artists: ['Kalafina'],
        album_artist: 'Kalafina',
        album: 'Amazing Travel DNA',
      }),
    ];

    const artists = buildArtists(tracks);
    const albums = buildAlbums(tracks);

    // 1. Song matches -> primaryCategory is songs
    const songRes = runQuickSearch('Snow', tracks, artists, albums);
    expect(songRes.primaryCategory).toBe('songs');
    expect(songRes.songs[0].item.title).toBe('Snow halation');

    // 2. No song title matches "AZALEA" (note: track 2 has artist AZALEA, so let's query artist-only via artist name without song title match?
    // Wait: tracks also match by artist field! Let's test pure artist vs pure album by checking dedicated lists)
    const artistOnlyRes = runQuickSearch(
      'AZALEA',
      [
        makeTrack({
          id: 'x',
          title: 'Other Song',
          artists: ['Other'],
          album_artist: 'Other',
          album: 'Other',
        }),
      ],
      artists,
      albums,
    );
    expect(artistOnlyRes.songs.length).toBe(0);
    expect(artistOnlyRes.primaryCategory).toBe('artists');
    expect(artistOnlyRes.artists[0].item.name).toBe('AZALEA');

    // 3. No songs and no artists match -> falls back to albums
    const albumOnlyRes = runQuickSearch(
      'Amazing Travel DNA',
      [
        makeTrack({
          id: 'y',
          title: 'Unrelated',
          artists: ['Nobody'],
          album_artist: 'Nobody',
          album: 'Unrelated',
        }),
      ],
      [artists[0]],
      albums,
    );
    expect(albumOnlyRes.songs.length).toBe(0);
    expect(albumOnlyRes.artists.length).toBe(0);
    expect(albumOnlyRes.primaryCategory).toBe('albums');
    expect(albumOnlyRes.albums[0].item.name).toBe('Amazing Travel DNA');
  });

  test('matches Japanese tracks, artists, and albums when queried by romaji or original', () => {
    const tracks = [
      makeTrack({
        id: 'jp-1',
        title: '同じ星が見たい',
        title_romaji: 'Onaji Hoshi ga Mitai',
        artists: ['リリー・ホワイト'],
        artists_romaji: ['Ririi Howaito'],
        album_artist: 'リリー・ホワイト',
        album_artist_romaji: 'Ririi Howaito',
        album: '微熱からMystery',
        album_romaji: 'Binetsu kara Mystery',
      }),
    ];
    const artists = buildArtists(tracks);
    const albums = buildAlbums(tracks);

    expect(
      runQuickSearch('Onaji Hoshi', tracks, artists, albums).songs.map(
        (m) => m.item.id,
      ),
    ).toEqual(['jp-1']);
    expect(
      runQuickSearch('同じ星', tracks, artists, albums).songs.map(
        (m) => m.item.id,
      ),
    ).toEqual(['jp-1']);
    expect(
      runQuickSearch('Ririi', [], artists, albums).artists[0]?.item.name,
    ).toBe('リリー・ホワイト');
    expect(runQuickSearch('Binetsu', [], [], albums).albums[0]?.item.name).toBe(
      '微熱からMystery',
    );
  });
});
