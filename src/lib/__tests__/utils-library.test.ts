import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import {
  filterTracks,
  removeRedundantFolders,
  stripAccents,
} from '../utils-library';

describe('stripAccents', () => {
  test('should remove all accentutated characters in a string by its non-accentuated version', () => {
    expect(
      stripAccents(
        'AbCdÀÁÂÃÄÅĄĀàáâãäåąāÒÓÔÕÕÖØòóôõöøÈÉÊËĘĒèéêëðęēÇĆČçćčÐÌÍÎÏĪìíîïīÙÚÛÜŪùúûüūÑŅñņŠŚšśŸÿýŽŹŻžźżŁĻłļŃŅńņàáãảạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệđùúủũụưừứửữựòóỏõọôồốổỗộơờớởỡợìíỉĩịäëïîüûñçýỳỹỵỷğışĞİŞĢģĶķ',
      ),
    ).toStrictEqual(
      'abcdaaaaaaaaaaaaaaaaoooooooooooooeeeeeeeeeeeeeccccccdiiiiiiiiiiuuuuuuuuuunnnnssssyyyzzzzzzllllnnnnaaaaaaaaaaaaaaaaaeeeeeeeeeeeduuuuuuuuuuuoooooooooooooooooiiiiiaeiiuuncyyyyygisgisggkk',
    );
  });
});

describe('removeRedundantFolders', () => {
  test('should return the same array if there are no duplicates or subpaths', () => {
    expect(
      removeRedundantFolders(['/users/me/music', '/users/me/videos']),
    ).toStrictEqual(['/users/me/music', '/users/me/videos']);
  });

  test('should remove duplicate entries', () => {
    expect(
      removeRedundantFolders([
        '/users/me/music',
        '/users/me/videos',
        '/users/me/music',
      ]),
    ).toStrictEqual(['/users/me/music', '/users/me/videos']);
  });

  test('should remove subpaths', () => {
    expect(
      removeRedundantFolders([
        '/tmp/data/music',
        '/users/me/music',
        '/users/me/music/archive',
        '/tmp/data',
      ]),
    ).toStrictEqual(['/users/me/music', '/tmp/data']);
  });
});

describe('filterTracks dual-script search', () => {
  test('matches tracks using either original Japanese or romaji fields', () => {
    const tracks: Track[] = [
      {
        id: 'jp-1',
        path: '/music/onaji.flac',
        title: '同じ星が見たい',
        album: 'μ’s Complete BEST BOX',
        album_artist: "μ's",
        artists: ['lily white'],
        genres: ['Anime'],
        year: 2014,
        duration: 267,
        track_no: 1,
        track_of: 10,
        disk_no: 1,
        disk_of: 1,
        is_compilation: false,
        sample_rate: 48000,
        bit_depth: 24,
        bitrate: null,
        format_label: 'FLAC',
        is_lossless: true,
        is_hires: true,
        isrc: null,
        lyrics: null,
        title_romaji: 'Onaji Hoshi ga Mitai',
        album_romaji: '',
        album_artist_romaji: '',
        artists_romaji: [''],
      },
    ];

    expect(filterTracks(tracks, '同じ星')).toHaveLength(1);
    expect(filterTracks(tracks, 'onaji hoshi')).toHaveLength(1);
    expect(filterTracks(tracks, 'unrelated')).toHaveLength(0);
  });
});
