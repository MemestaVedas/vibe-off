export interface LyricWord {
  startMs: number;
  endMs?: number | null;
  text: string;
}

export interface LyricLine {
  index: number;
  startMs: number | null;
  endMs?: number | null;
  text: string;
  words?: LyricWord[];
  singerIds?: string[];
  isInstrumental?: boolean;
  isBackground?: boolean;
}

export type LyricsFormat = 'plain' | 'lrc' | 'elrc' | 'ttml';

export interface ParsedLyrics {
  format: LyricsFormat;
  synced: boolean;
  wordSynced: boolean;
  offsetMs: number;
  lines: LyricLine[];
  contentHash: string;
}

const LINE_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TAG_REGEX = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const OFFSET_TAG_REGEX = /\[offset:\s*([+-]?\d+)\s*\]/i;
const META_TAG_REGEX = /^\[[a-zA-Z]+:[^\]]*\]$/;
const VOICE_PREFIX_REGEX = /^(v\d+|bg):\s*/i;

function parseLrcTimestampMs(
  minsStr: string,
  secsStr: string,
  fracRaw?: string,
): number | null {
  const mins = Number.parseInt(minsStr, 10);
  const secs = Number.parseInt(secsStr, 10);
  if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs >= 60) {
    return null;
  }
  const frac = fracRaw ?? '0';
  const fracMs =
    frac.length === 1
      ? Number.parseInt(frac, 10) * 100
      : frac.length === 2
        ? Number.parseInt(frac, 10) * 10
        : Number.parseInt(frac.slice(0, 3), 10);
  if (!Number.isFinite(fracMs)) return null;
  return mins * 60_000 + secs * 1_000 + fracMs;
}

function parseTtmlTimeMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.endsWith('ms')) {
    const val = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : null;
  }

  if (trimmed.endsWith('s')) {
    const val = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(val) ? Math.max(0, Math.round(val * 1000)) : null;
  }

  const parts = trimmed.split(':');
  if (parts.length === 2) {
    const mins = Number.parseInt(parts[0], 10);
    const secs = Number.parseFloat(parts[1]);
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      return Math.max(0, Math.round(mins * 60_000 + secs * 1000));
    }
  } else if (parts.length === 3) {
    const hours = Number.parseInt(parts[0], 10);
    const mins = Number.parseInt(parts[1], 10);
    const secs = Number.parseFloat(parts[2]);
    if (
      Number.isFinite(hours) &&
      Number.isFinite(mins) &&
      Number.isFinite(secs)
    ) {
      return Math.max(
        0,
        Math.round(hours * 3_600_000 + mins * 60_000 + secs * 1000),
      );
    }
  }

  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function stripXmlTags(text: string): string {
  return decodeXmlEntities(text.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAttr(attrs: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*["']([^"']*)["']`, 'i');
  const match = attrs.match(regex);
  return match?.[1];
}

/**
 * Deterministic 64-bit FNV-1a hex hash of normalized lyric content.
 * Prevents stale romaji/translation entries from attaching to edited lyrics.
 */
export function hashLyricsContent(text: string): string {
  const normalized = text.normalize('NFKC').replace(/\r\n?/g, '\n').trim();
  let hash = BigInt('0xcbf29ce484222325');
  const prime = BigInt('0x100000001b3');
  const mask = BigInt('0xffffffffffffffff');
  for (let i = 0; i < normalized.length; i++) {
    hash ^= BigInt(normalized.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

function parseTtmlLyrics(rawText: string, durationMs?: number): ParsedLyrics {
  const rawLines: Array<Omit<LyricLine, 'index'>> = [];
  let wordSynced = false;

  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;

  for (const pMatch of rawText.matchAll(pRegex)) {
    const attrs = pMatch[1] ?? '';
    const inner = pMatch[2] ?? '';

    const startMs = parseTtmlTimeMs(extractAttr(attrs, 'begin'));
    if (startMs == null) continue;
    const endMs = parseTtmlTimeMs(extractAttr(attrs, 'end'));
    const agent = extractAttr(attrs, 'ttm:agent')?.trim();
    const role = extractAttr(attrs, 'ttm:role')?.trim().toLowerCase();

    const words: LyricWord[] = [];
    for (const sMatch of inner.matchAll(spanRegex)) {
      const sAttrs = sMatch[1] ?? '';
      const sInner = sMatch[2] ?? '';
      const wStart = parseTtmlTimeMs(extractAttr(sAttrs, 'begin'));
      if (wStart == null) continue;
      const wEnd = parseTtmlTimeMs(extractAttr(sAttrs, 'end'));
      const wordText = decodeXmlEntities(sInner.replace(/<[^>]+>/g, ''));
      if (wordText.trim().length > 0) {
        words.push({
          startMs: wStart,
          endMs: wEnd,
          text: wordText,
        });
      }
    }

    const lineText = stripXmlTags(inner);
    if (words.length > 0) {
      words.sort((a, b) => a.startMs - b.startMs);
      wordSynced = true;
    }

    rawLines.push({
      startMs,
      endMs,
      text: lineText,
      words: words.length > 0 ? words : undefined,
      singerIds: agent ? [agent] : undefined,
      isInstrumental: lineText.length === 0,
      isBackground: role === 'x-bg',
    });
  }

  rawLines.sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));

  const lines: LyricLine[] = rawLines.map((line, index) => {
    const next = rawLines[index + 1];
    const fallbackEnd =
      durationMs != null && durationMs > (line.startMs ?? 0)
        ? durationMs
        : (line.startMs ?? 0) + 4_000;
    const endMs = line.endMs ?? next?.startMs ?? fallbackEnd;
    return {
      ...line,
      index,
      endMs,
    };
  });

  const hashInput = lines.map((l) => l.text).join('\n') || rawText;
  return {
    format: 'ttml',
    synced: lines.length > 0,
    wordSynced,
    offsetMs: 0,
    lines,
    contentHash: hashLyricsContent(hashInput),
  };
}

function parseElrcWords(
  rawBody: string,
  lineStartMs: number,
  offsetMs: number,
): { text: string; words?: LyricWord[] } {
  const tags = Array.from(rawBody.matchAll(WORD_TAG_REGEX));
  if (tags.length === 0) {
    return { text: rawBody.trim() };
  }

  const words: LyricWord[] = [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const rawWordMs = parseLrcTimestampMs(tag[1], tag[2], tag[3]);
    if (rawWordMs == null) continue;
    const startMs = Math.max(0, rawWordMs - offsetMs);
    const sliceStart = (tag.index ?? 0) + tag[0].length;
    const sliceEnd =
      i + 1 < tags.length
        ? (tags[i + 1].index ?? rawBody.length)
        : rawBody.length;
    const wordText = rawBody.slice(sliceStart, sliceEnd);
    if (wordText.length > 0) {
      words.push({
        startMs,
        text: wordText,
      });
    }
  }

  if (words.length === 0) {
    return { text: rawBody.replace(WORD_TAG_REGEX, '').trim() };
  }

  words.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < words.length - 1; i++) {
    words[i].endMs = words[i + 1].startMs;
  }
  if (words[0].startMs < lineStartMs) {
    words[0].startMs = lineStartMs;
  }

  const plainText = rawBody.replace(WORD_TAG_REGEX, '').trim();
  return { text: plainText, words };
}

/**
 * Parses TTML, Enhanced LRC (.elrc), LRC (.lrc), or plain text lyrics into one unified model.
 * Standard LRC `[offset:+N]` shifts timestamps earlier by `N` ms (`Math.max(0, rawMs - offsetMs)`).
 * Malformed lines are skipped without throwing; multiple timestamps on one line and unsorted input are supported.
 */
export function parseLyrics(
  rawText: string,
  durationMs?: number,
): ParsedLyrics {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    return {
      format: 'plain',
      synced: false,
      wordSynced: false,
      offsetMs: 0,
      lines: [],
      contentHash: hashLyricsContent(''),
    };
  }

  if (/<tt[\s>]/i.test(cleaned) && /<p\b[^>]*begin=/i.test(cleaned)) {
    return parseTtmlLyrics(cleaned, durationMs);
  }

  let offsetMs = 0;
  const offsetMatch = cleaned.match(OFFSET_TAG_REGEX);
  if (offsetMatch) {
    const parsedOffset = Number.parseInt(offsetMatch[1], 10);
    if (Number.isFinite(parsedOffset)) {
      offsetMs = parsedOffset;
    }
  }

  const rawLines: Array<Omit<LyricLine, 'index'>> = [];
  let hasWordTags = false;

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) continue;

    const tags = Array.from(trimmedLine.matchAll(LINE_TAG_REGEX));
    if (tags.length === 0) {
      // Skip standalone metadata/malformed bracket lines when scanning synced input
      continue;
    }

    let body = trimmedLine.replace(LINE_TAG_REGEX, '').trim();
    if (META_TAG_REGEX.test(trimmedLine) && !body) {
      continue;
    }

    let singerIds: string[] | undefined;
    let isBackground = false;
    const voiceMatch = body.match(VOICE_PREFIX_REGEX);
    if (voiceMatch) {
      const voice = voiceMatch[1].toLowerCase();
      if (voice === 'bg') {
        isBackground = true;
      } else {
        singerIds = [voice];
      }
      body = body.slice(voiceMatch[0].length).trim();
    }

    const validTimestamps: number[] = [];
    for (const match of tags) {
      const parsedMs = parseLrcTimestampMs(match[1], match[2], match[3]);
      if (parsedMs != null) {
        validTimestamps.push(Math.max(0, parsedMs - offsetMs));
      }
    }
    if (validTimestamps.length === 0) {
      continue;
    }

    for (const startMs of validTimestamps) {
      const { text, words } = parseElrcWords(body, startMs, offsetMs);
      if (words && words.length > 0) {
        hasWordTags = true;
      }
      rawLines.push({
        startMs,
        text,
        words,
        singerIds,
        isInstrumental: text.length === 0,
        isBackground: isBackground || undefined,
      });
    }
  }

  if (rawLines.length > 0) {
    rawLines.sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));

    const lines: LyricLine[] = rawLines.map((line, index) => {
      const next = rawLines[index + 1];
      const startMs = line.startMs ?? 0;
      const fallbackEnd =
        durationMs != null && durationMs > startMs
          ? durationMs
          : startMs + 4_000;
      const endMs = next?.startMs != null ? next.startMs : fallbackEnd;
      if (line.words && line.words.length > 0) {
        const lastWord = line.words[line.words.length - 1];
        if (lastWord.endMs == null) {
          lastWord.endMs = endMs;
        }
      }
      return {
        ...line,
        index,
        endMs,
      };
    });

    const hashInput = lines.map((l) => l.text).join('\n') || cleaned;
    return {
      format: hasWordTags ? 'elrc' : 'lrc',
      synced: true,
      wordSynced: hasWordTags,
      offsetMs,
      lines,
      contentHash: hashLyricsContent(hashInput),
    };
  }

  // Plain text fallback
  const plainLines: LyricLine[] = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !META_TAG_REGEX.test(line))
    .map((text, index) => ({
      index,
      startMs: null,
      endMs: null,
      text,
    }));

  const hashInput = plainLines.map((l) => l.text).join('\n');
  return {
    format: 'plain',
    synced: false,
    wordSynced: false,
    offsetMs: 0,
    lines: plainLines,
    contentHash: hashLyricsContent(hashInput),
  };
}

/**
 * Finds the active lyric line via binary search for the last line with startMs <= positionMs.
 * Returns -1 when unsynced or before the first timestamp.
 */
export function findActiveLineIndex(
  lines: LyricLine[],
  positionMs: number,
): number {
  if (lines.length === 0) return -1;

  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const startMs = lines[mid]?.startMs;
    if (startMs == null) {
      return -1;
    }
    if (startMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

/**
 * Finds the active word index within a line via binary search.
 */
export function findActiveWordIndex(
  words: LyricWord[] | undefined,
  positionMs: number,
): number {
  if (!words || words.length === 0) return -1;

  let low = 0;
  let high = words.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (words[mid].startMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

const HIRAGANA_KATAKANA_REGEX = /[\u3040-\u309F\u30A0-\u30FF\uFF66-\uFF9F]/;
const CJK_IDEOGRAPH_REGEX = /[\u4E00-\u9FFF]/;
const HANGUL_REGEX = /[\uAC00-\uD7AF]/;

export function hasKanji(text: string): boolean {
  return /[\u4E00-\u9FFF\u3400-\u4DBF\u3005]/.test(text);
}

/**
 * Detects language per song (never per line) so kanji-only lines in a Japanese song
 * are still recognized as Japanese. Only Japanese is enabled for romaji/translation.
 */
export function detectLyricsLanguage(
  text: string,
  track?: { title?: string; artists?: string[] },
): 'ja' | 'other' {
  if (HIRAGANA_KATAKANA_REGEX.test(text)) {
    return 'ja';
  }
  if (HANGUL_REGEX.test(text)) {
    return 'other';
  }
  const metaJoined = `${track?.title ?? ''} ${(track?.artists ?? []).join(' ')}`;
  if (HIRAGANA_KATAKANA_REGEX.test(metaJoined)) {
    return 'ja';
  }
  if (CJK_IDEOGRAPH_REGEX.test(text)) {
    // Check common Japanese artist/unit markers when lyrics themselves are kanji-only
    if (
      /μ's|aqours|liella|nijigasaki|roselia|poppin'party|k-on|放課後/i.test(
        metaJoined,
      )
    ) {
      return 'ja';
    }
  }
  return 'other';
}

const DIGRAPHS: Record<string, string> = {
  きゃ: 'kya',
  きゅ: 'kyu',
  きょ: 'kyo',
  しゃ: 'sha',
  しゅ: 'shu',
  しょ: 'sho',
  ちゃ: 'cha',
  ちゅ: 'chu',
  ちょ: 'cho',
  にゃ: 'nya',
  にゅ: 'nyu',
  にょ: 'nyo',
  ひゃ: 'hya',
  ひゅ: 'hyu',
  ひょ: 'hyo',
  みゃ: 'mya',
  みゅ: 'myu',
  みょ: 'myo',
  りゃ: 'rya',
  りゅ: 'ryu',
  りょ: 'ryo',
  ぎゃ: 'gya',
  ぎゅ: 'gyu',
  ぎょ: 'gyo',
  じゃ: 'ja',
  じゅ: 'ju',
  じょ: 'jo',
  びゃ: 'bya',
  びゅ: 'byu',
  びょ: 'byo',
  ぴゃ: 'pya',
  ぴゅ: 'pyu',
  ぴょ: 'pyo',
  ふぁ: 'fa',
  ふぃ: 'fi',
  ふぇ: 'fe',
  ふぉ: 'fo',
  てぃ: 'ti',
  でぃ: 'di',
  とぅ: 'tu',
  どぅ: 'du',
  うぃ: 'wi',
  うぇ: 'we',
  うぉ: 'wo',
  ちぇ: 'che',
  しぇ: 'she',
  じぇ: 'je',
  ヴぁ: 'va',
  ヴぃ: 'vi',
  ヴぇ: 've',
  ヴぉ: 'vo',
};

const MONOGRAPHS: Record<string, string> = {
  あ: 'a',
  い: 'i',
  う: 'u',
  え: 'e',
  お: 'o',
  か: 'ka',
  き: 'ki',
  く: 'ku',
  け: 'ke',
  こ: 'ko',
  さ: 'sa',
  し: 'shi',
  す: 'su',
  せ: 'se',
  そ: 'so',
  た: 'ta',
  ち: 'chi',
  つ: 'tsu',
  て: 'te',
  と: 'to',
  な: 'na',
  に: 'ni',
  ぬ: 'nu',
  ね: 'ne',
  の: 'no',
  は: 'ha',
  ひ: 'hi',
  ふ: 'fu',
  へ: 'he',
  ほ: 'ho',
  ま: 'ma',
  み: 'mi',
  む: 'mu',
  め: 'me',
  も: 'mo',
  や: 'ya',
  ゆ: 'yu',
  よ: 'yo',
  ら: 'ra',
  り: 'ri',
  る: 'ru',
  れ: 're',
  ろ: 'ro',
  わ: 'wa',
  ゐ: 'wi',
  ゑ: 'we',
  を: 'o',
  ん: 'n',
  が: 'ga',
  ぎ: 'gi',
  ぐ: 'gu',
  げ: 'ge',
  ご: 'go',
  ざ: 'za',
  じ: 'ji',
  ず: 'zu',
  ぜ: 'ze',
  ぞ: 'zo',
  だ: 'da',
  ぢ: 'ji',
  づ: 'zu',
  で: 'de',
  ど: 'do',
  ば: 'ba',
  び: 'bi',
  ぶ: 'bu',
  べ: 'be',
  ぼ: 'bo',
  ぱ: 'pa',
  ぴ: 'pi',
  ぷ: 'pu',
  ぺ: 'pe',
  ぽ: 'po',
  ぁ: 'a',
  ぃ: 'i',
  ぅ: 'u',
  ぇ: 'e',
  ぉ: 'o',
  ゃ: 'ya',
  ゅ: 'yu',
  ょ: 'yo',
  ゎ: 'wa',
  ゔ: 'vu',
  ヴ: 'vu',
};

function katakanaToHiragana(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Pure-TS Hepburn Hiragana/Katakana to Romaji fallback converter.
 * Kanji readings are resolved via the online+cached backend; kana works completely offline.
 */
export function kanaToRomaji(text: string): string {
  const hira = katakanaToHiragana(text.normalize('NFKC'));
  let out = '';
  let i = 0;

  while (i < hira.length) {
    const ch = hira[i];

    // Sokuon (small tsu) doubles next consonant
    if (ch === 'っ') {
      const nextPair = hira.slice(i + 1, i + 3);
      const nextSingle = hira[i + 1] ?? '';
      const nextRomaji = DIGRAPHS[nextPair] ?? MONOGRAPHS[nextSingle] ?? '';
      if (nextRomaji && /^[bcdfghjklmnpqrstvwxyz]/i.test(nextRomaji)) {
        out += nextRomaji.startsWith('ch') ? 't' : nextRomaji[0];
        i += 1;
        continue;
      }
      i += 1;
      continue;
    }

    // Prolonged sound mark extends preceding vowel
    if (ch === 'ー') {
      const lastChar = out[out.length - 1] ?? '';
      if (/[aeiou]/i.test(lastChar)) {
        out += lastChar;
      }
      i += 1;
      continue;
    }

    const pair = hira.slice(i, i + 2);
    if (DIGRAPHS[pair]) {
      out += DIGRAPHS[pair];
      i += 2;
      continue;
    }

    if (ch === 'ん') {
      const nextSingle = hira[i + 1] ?? '';
      const nextRomaji = MONOGRAPHS[nextSingle] ?? '';
      if (nextRomaji && /^[aiueoy]/.test(nextRomaji)) {
        out += "n'";
      } else {
        out += 'n';
      }
      i += 1;
      continue;
    }

    if (MONOGRAPHS[ch]) {
      out += MONOGRAPHS[ch];
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}
