import { describe, expect, test } from 'vite-plus/test';

import {
  detectLyricsLanguage,
  findActiveLineIndex,
  findActiveWordIndex,
  hasKanji,
  hashLyricsContent,
  kanaToRomaji,
  parseLyrics,
} from '../lyrics-engine';

describe('lyrics-engine', () => {
  test('parses standard LRC with multiple timestamps, offset tag, instrumental breaks, unsorted input, and skips bad lines', () => {
    const raw = [
      '[ti:Snow halation]',
      '[offset:500]',
      '[00:25.00]Second chorus',
      '[00:10.50][00:35.00]Repeated line',
      '[00:18.00]',
      '[bad:timestamp] ignored safely',
      'Not a timestamp line',
      '[00:05.00]First line',
    ].join('\n');

    const parsed = parseLyrics(raw, 45_000);
    expect(parsed.format).toBe('lrc');
    expect(parsed.synced).toBe(true);
    expect(parsed.wordSynced).toBe(false);
    expect(parsed.offsetMs).toBe(500);

    expect(
      parsed.lines.map((l) => [l.startMs, l.text, Boolean(l.isInstrumental)]),
    ).toEqual([
      [4500, 'First line', false],
      [10000, 'Repeated line', false],
      [17500, '', true],
      [24500, 'Second chorus', false],
      [34500, 'Repeated line', false],
    ]);
  });

  test('finds active line via binary search including seeking backwards and forwards', () => {
    const parsed = parseLyrics(
      ['[00:05.00]A', '[00:10.00]B', '[00:20.00]C'].join('\n'),
      30_000,
    );

    expect(findActiveLineIndex(parsed.lines, 0)).toBe(-1);
    expect(findActiveLineIndex(parsed.lines, 4_999)).toBe(-1);
    expect(findActiveLineIndex(parsed.lines, 5_000)).toBe(0);
    expect(findActiveLineIndex(parsed.lines, 15_000)).toBe(1);
    expect(findActiveLineIndex(parsed.lines, 25_000)).toBe(2);
    // Seek backwards
    expect(findActiveLineIndex(parsed.lines, 7_500)).toBe(0);
  });

  test('parses Enhanced LRC (.elrc) word timings and voice prefixes', () => {
    const elrc = [
      '[00:04.00]v1: <00:04.00>Fu<00:04.50>shigi <00:05.20>da ne',
      '[00:08.00]bg: <00:08.00>Ooh <00:08.80>yeah',
    ].join('\n');

    const parsed = parseLyrics(elrc, 12_000);
    expect(parsed.format).toBe('elrc');
    expect(parsed.wordSynced).toBe(true);
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0].singerIds).toEqual(['v1']);
    expect(parsed.lines[0].text).toBe('Fushigi da ne');
    expect(parsed.lines[0].words?.map((w) => [w.startMs, w.text])).toEqual([
      [4000, 'Fu'],
      [4500, 'shigi '],
      [5200, 'da ne'],
    ]);
    expect(parsed.lines[1].isBackground).toBe(true);

    expect(findActiveWordIndex(parsed.lines[0].words, 4600)).toBe(1);
    expect(findActiveWordIndex(parsed.lines[0].words, 5300)).toBe(2);
  });

  test('parses TTML with word spans, agents, and background role', () => {
    const ttml = `
      <tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
        <body>
          <div>
            <p begin="00:10.000" end="00:14.000" ttm:agent="ll-honoka">
              <span begin="00:10.000" end="00:11.500">Todokete</span>
              <span begin="00:11.500" end="00:14.000">setsunasa ni wa</span>
            </p>
            <p begin="00:14.500" end="00:16.000" ttm:agent="ll-umi" ttm:role="x-bg">
              (Ah...)
            </p>
          </div>
        </body>
      </tt>
    `;

    const parsed = parseLyrics(ttml, 20_000);
    expect(parsed.format).toBe('ttml');
    expect(parsed.synced).toBe(true);
    expect(parsed.wordSynced).toBe(true);
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0].singerIds).toEqual(['ll-honoka']);
    expect(parsed.lines[0].words).toHaveLength(2);
    expect(parsed.lines[1].isBackground).toBe(true);
    expect(parsed.lines[1].singerIds).toEqual(['ll-umi']);
  });

  test('parses plain text without sync', () => {
    const parsed = parseLyrics('Line one\n\nLine two\n');
    expect(parsed.format).toBe('plain');
    expect(parsed.synced).toBe(false);
    expect(parsed.lines).toHaveLength(2);
    expect(findActiveLineIndex(parsed.lines, 5000)).toBe(-1);
  });

  test('detectLyricsLanguage detects per song and handles kanji-only Japanese lines/songs', () => {
    const songWithKana = '愛してる\n届けて切なさには';
    expect(detectLyricsLanguage(songWithKana)).toBe('ja');

    const kanjiOnlyMuse = '未来愛';
    expect(
      detectLyricsLanguage(kanjiOnlyMuse, {
        title: 'スノハレ',
        artists: ["μ's"],
      }),
    ).toBe('ja');

    expect(detectLyricsLanguage('Hello world\nSnow halation')).toBe('other');
  });

  test('kanaToRomaji converts hiragana and katakana with gemination and long vowels', () => {
    expect(kanaToRomaji('とどけて')).toBe('todokete');
    expect(kanaToRomaji('キセキ')).toBe('kiseki');
    expect(kanaToRomaji('ずっと')).toBe('zutto');
    expect(kanaToRomaji('キャンディ')).toBe('kyandi');
    expect(kanaToRomaji('スター')).toBe('sutaa');
    expect(kanaToRomaji('しんあい')).toBe("shin'ai");
    expect(hasKanji('どこから来たの？')).toBe(true);
    expect(hasKanji('ずっととおくから！')).toBe(false);
    expect(hasKanji('SKY!')).toBe(false);
  });

  test('hashLyricsContent produces stable hashes that change when lyrics change', () => {
    const h1 = hashLyricsContent('Line A\nLine B');
    const h2 = hashLyricsContent('Line A\r\nLine B\n');
    const h3 = hashLyricsContent('Line A\nLine C');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
