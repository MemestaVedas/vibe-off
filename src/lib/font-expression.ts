import type { UnitFontProfile } from '../generated/typings';

export interface FontExpressionResult {
  fontWeight: number;
  fontVariationSettings: string;
  profileId: string;
  label: string;
  axes: {
    wght: number;
    wdth: number;
    rond: number;
    slnt: number;
  };
}

export interface FontExpressionInput {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  genres?: string[];
  unitProfiles?: UnitFontProfile[];
}

interface PresetProfile {
  id: string;
  label: string;
  names: string[];
  wght: number;
  wdth: number;
  rond: number;
  slnt: number;
}

const BUILTIN_UNIT_PRESETS: PresetProfile[] = [
  {
    id: 'unit:printemps',
    label: 'Printemps (round & warm)',
    names: ['printemps', 'プランタン'],
    wght: 820,
    wdth: 108,
    rond: 100,
    slnt: 0,
  },
  {
    id: 'unit:bibi',
    label: 'BiBi (sharp & angled)',
    names: ['bibi', 'ビビ'],
    wght: 840,
    wdth: 118,
    rond: 0,
    slnt: -8,
  },
  {
    id: 'unit:lily-white',
    label: 'lily white (elegant & thin)',
    names: ['lily white', 'lilywhite', 'リリーホワイト'],
    wght: 380,
    wdth: 96,
    rond: 18,
    slnt: -10,
  },
  {
    id: 'unit:cyaron',
    label: 'CYaRon! (bubbly & bright)',
    names: ['cyaron', 'cyaron!', 'シャロン'],
    wght: 820,
    wdth: 108,
    rond: 96,
    slnt: 0,
  },
  {
    id: 'unit:azalea',
    label: 'AZALEA (stylish & poised)',
    names: ['azalea', 'アゼリア'],
    wght: 580,
    wdth: 104,
    rond: 28,
    slnt: -6,
  },
  {
    id: 'unit:guilty-kiss',
    label: 'Guilty Kiss (sharp & fierce)',
    names: ['guilty kiss', 'guiltykiss', 'ギルティキス'],
    wght: 860,
    wdth: 120,
    rond: 0,
    slnt: -9,
  },
];

const BUBBLY_KEYWORDS = [
  'happy',
  'peace',
  'smile',
  'dream',
  'candy',
  'sweet',
  'sunny',
  'sparkle',
  'bubble',
  'cheer',
  'party',
  'ice cream',
  'aiscream',
  'love',
  'cute',
  'wonder',
  'ハッピー',
  'スマイル',
  'ピース',
  'アイスクリーム',
];

const GRITTY_KEYWORDS = [
  'guilty',
  'dark',
  'shadow',
  'storm',
  'metal',
  'rock',
  'blood',
  'night',
  'curse',
  'fire',
  'rebel',
  'broken',
  'abyss',
  'chaos',
  'crimson',
  'devil',
  'fury',
  'magia',
  'mujica',
  'ave mujica',
  'trapper',
  'hell',
  'kill',
];

const ELEGANT_KEYWORDS = [
  'lullaby',
  'waltz',
  'moon',
  'piano',
  'acoustic',
  'snow',
  'winter',
  'rain',
  'nostalgia',
  'whisper',
  'serenade',
  'ballad',
  'flower',
  'white',
  'silent',
  'nostalgic',
  'nocturne',
];

function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildResult(
  profileId: string,
  label: string,
  wght: number,
  wdth: number,
  rond: number,
  slnt: number,
  opsz = 48,
): FontExpressionResult {
  const clampedWght = Math.round(Math.min(1000, Math.max(100, wght)));
  const clampedWdth = Math.round(Math.min(151, Math.max(50, wdth)));
  const clampedRond = Math.round(Math.min(100, Math.max(0, rond)));
  const clampedSlnt = Math.round(Math.min(0, Math.max(-10, slnt)));

  return {
    fontWeight: clampedWght,
    fontVariationSettings: `"wght" ${clampedWght}, "wdth" ${clampedWdth}, "ROND" ${clampedRond}, "slnt" ${clampedSlnt}, "opsz" ${opsz}`,
    profileId,
    label,
    axes: {
      wght: clampedWght,
      wdth: clampedWdth,
      rond: clampedRond,
      slnt: clampedSlnt,
    },
  };
}

function matchesUnitName(haystack: string, candidates: string[]): boolean {
  if (!haystack) return false;
  return candidates.some((name) => {
    const norm = normalizeText(name);
    return norm.length > 0 && haystack.includes(norm);
  });
}

/**
 * Resolves Google Sans Flex variable font axes from:
 * 1) Imported cast pack unit `fontAxes`
 * 2) Built-in sub-unit presets (Printemps, BiBi, lily white, CYaRon!, AZALEA, Guilty Kiss)
 * 3) Mood keyword cues (bubbly/happy -> high ROND, gritty/rock -> sharp/angled, elegant -> thin italic)
 * 4) Default balanced display profile
 */
export function resolveFontExpression(
  input: FontExpressionInput,
): FontExpressionResult {
  const artistNorm = normalizeText(input.artist);
  const albumNorm = normalizeText(input.album);
  const titleNorm = normalizeText(input.title);
  const genresNorm = (input.genres ?? []).map(normalizeText).join(' ');

  const artistAndAlbum = `${artistNorm} ${albumNorm}`.trim();

  // 1. Imported pack unit font profiles take top precedence
  if (input.unitProfiles && input.unitProfiles.length > 0) {
    for (const profile of input.unitProfiles) {
      const candidates = [profile.name, ...profile.aliases];
      if (matchesUnitName(artistAndAlbum, candidates)) {
        const axes = profile.fontAxes;
        return buildResult(
          `pack:${profile.unitId}`,
          profile.name,
          axes.wght ?? 760,
          axes.wdth ?? 110,
          axes.rond ?? 40,
          axes.slnt ?? 0,
        );
      }
    }
  }

  // 2. Built-in Love Live sub-unit defaults
  for (const preset of BUILTIN_UNIT_PRESETS) {
    if (matchesUnitName(artistAndAlbum, preset.names)) {
      return buildResult(
        preset.id,
        preset.label,
        preset.wght,
        preset.wdth,
        preset.rond,
        preset.slnt,
      );
    }
  }

  // 3. Mood / genre keyword detection
  const moodHaystack = `${titleNorm} ${albumNorm} ${artistNorm} ${genresNorm}`;

  if (GRITTY_KEYWORDS.some((kw) => moodHaystack.includes(kw))) {
    return buildResult(
      'mood:gritty',
      'Gritty & sharp',
      840,
      116,
      0,
      -7,
    );
  }

  if (BUBBLY_KEYWORDS.some((kw) => moodHaystack.includes(kw))) {
    return buildResult(
      'mood:bubbly',
      'Bubbly & rounded',
      780,
      108,
      95,
      0,
    );
  }

  if (ELEGANT_KEYWORDS.some((kw) => moodHaystack.includes(kw))) {
    return buildResult(
      'mood:elegant',
      'Elegant & italic',
      420,
      96,
      22,
      -8,
    );
  }

  // 4. Default balanced display profile
  return buildResult('default', 'Default', 780, 110, 40, 0);
}
