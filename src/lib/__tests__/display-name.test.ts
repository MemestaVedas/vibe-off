import { describe, expect, test } from 'vite-plus/test';

import type { Track } from '../../generated/typings';
import {
  formatDisplayName,
  formatTrackAlbum,
  formatTrackArtists,
  formatTrackTitle,
} from '../display-name';

const jpTrack: Pick<
  Track,
  | 'title'
  | 'title_romaji'
  | 'album'
  | 'album_romaji'
  | 'artists'
  | 'artists_romaji'
> = {
  title: '同じ星が見たい',
  title_romaji: 'Onaji Hoshi ga Mitai',
  album: 'μ’s Complete BEST BOX',
  album_romaji: '',
  artists: ['リリー・ホワイト', 'Kana Hanazawa'],
  artists_romaji: ['Ririi Howaito', ''],
};

describe('display-name formatting', () => {
  test('supports original, romaji, and original_romaji modes for Japanese text', () => {
    expect(formatTrackTitle(jpTrack, 'original')).toBe('同じ星が見たい');
    expect(formatTrackTitle(jpTrack, 'romaji')).toBe('Onaji Hoshi ga Mitai');
    expect(formatTrackTitle(jpTrack, 'original_romaji')).toBe(
      '同じ星が見たい - Onaji Hoshi ga Mitai',
    );
  });

  test('never duplicates non-Japanese names or identical/empty romaji', () => {
    expect(formatTrackAlbum(jpTrack, 'original_romaji')).toBe(
      'μ’s Complete BEST BOX',
    );
    expect(
      formatDisplayName(
        'TOKIMEKI Runners',
        'TOKIMEKI Runners',
        'original_romaji',
      ),
    ).toBe('TOKIMEKI Runners');
    expect(formatDisplayName('未来は風のように', '', 'original_romaji')).toBe(
      '未来は風のように',
    );
  });

  test('formats mixed Japanese and Latin track artist lists element-wise', () => {
    expect(formatTrackArtists(jpTrack, 'original_romaji')).toBe(
      'リリー・ホワイト - Ririi Howaito, Kana Hanazawa',
    );
    expect(formatTrackArtists(jpTrack, 'romaji')).toBe(
      'Ririi Howaito, Kana Hanazawa',
    );
  });
});
