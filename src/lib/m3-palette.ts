import { registerCacheReset } from './cache-registry';

export type ThemeMode = 'dark' | 'light';

type RGB = { r: number; g: number; b: number };
export type OKLCH = { l: number; c: number; h: number };

const CACHE_LIMIT = 400;
const seedCache = new Map<string, string | null>();
const inflightSeeds = new Map<string, Promise<string | null>>();
const dirtySeedKeys = new Map<string, string | null>();
let appliedDynamicKeys: string[] = [];
let lastAppliedSeed: string | null = null;
let lastAppliedMode: ThemeMode | null = null;

function putSeedLru(key: string, value: string | null): void {
  if (seedCache.has(key)) {
    seedCache.delete(key);
  } else if (seedCache.size >= CACHE_LIMIT) {
    const oldest = seedCache.keys().next().value;
    if (oldest !== undefined) {
      seedCache.delete(oldest);
    }
  }
  seedCache.set(key, value);
}

/**
 * Inserts a pre-computed or SQLite-hydrated seed into the LRU cache without
 * marking it dirty for re-persistence.
 */
export function setHydratedSeed(key: string, seed: string | null): void {
  putSeedLru(key, seed);
}

export function hydrateSeedCache(entries: Record<string, string | null>): void {
  for (const [key, value] of Object.entries(entries)) {
    putSeedLru(key, value);
  }
}

export function clearSeedCache(): void {
  seedCache.clear();
  dirtySeedKeys.clear();
}

registerCacheReset(clearSeedCache);

export function getDirtySeedEntries(): Array<{
  key: string;
  seed: string | null;
}> {
  return Array.from(dirtySeedKeys.entries()).map(([key, seed]) => ({
    key,
    seed,
  }));
}

export function clearDirtySeedEntries(): void {
  dirtySeedKeys.clear();
}

export function getLastAppliedSeed(): string | null {
  return lastAppliedSeed;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 69, g: 156, b: 231 };
  }
  const num = Number.parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function srgbToLinear(channel: number): number {
  const c = clamp(channel / 255, 0, 1);
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(linear: number): number {
  const c = clamp(linear, 0, 1);
  const srgb = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(clamp(srgb, 0, 1) * 255);
}

export function rgbToOklch(r: number, g: number, b: number): OKLCH {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(
    0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
  );
  const m = Math.cbrt(
    0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb,
  );
  const s = Math.cbrt(
    0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb,
  );

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bLab = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const c = Math.hypot(a, bLab);
  const h = c < 1e-6 ? 0 : normalizeHue((Math.atan2(bLab, a) * 180) / Math.PI);
  return { l: clamp(L, 0, 1), c, h };
}

function oklchToLinearRgb(l: number, c: number, h: number): RGB {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  return {
    r: 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
}

function inGamut(rgb: RGB): boolean {
  const eps = 1e-4;
  return (
    rgb.r >= -eps &&
    rgb.r <= 1 + eps &&
    rgb.g >= -eps &&
    rgb.g <= 1 + eps &&
    rgb.b >= -eps &&
    rgb.b <= 1 + eps
  );
}

/**
 * Converts OKLCH to sRGB hex using binary search gamut clamping so hue & lightness stay stable.
 */
export function oklchToHex(l: number, c: number, h: number): string {
  const targetL = clamp(l, 0, 1);
  const targetH = normalizeHue(h);
  let low = 0;
  let high = Math.max(0, c);
  let best = oklchToLinearRgb(targetL, 0, targetH);

  const full = oklchToLinearRgb(targetL, high, targetH);
  if (inGamut(full)) {
    best = full;
  } else {
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      const cand = oklchToLinearRgb(targetL, mid, targetH);
      if (inGamut(cand)) {
        best = cand;
        low = mid;
      } else {
        high = mid;
      }
    }
  }

  return rgbToHex(
    linearToSrgb(best.r),
    linearToSrgb(best.g),
    linearToSrgb(best.b),
  );
}

export function hexToOklch(hex: string): OKLCH {
  const { r, g, b } = hexToRgb(hex);
  return rgbToOklch(r, g, b);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Adjusts foreground OKLCH lightness until contrast against `bgHex` reaches `minRatio`.
 */
export function ensureContrast(
  fgLch: OKLCH,
  bgHex: string,
  minRatio = 4.5,
): string {
  const bgLum = relativeLuminance(bgHex);
  const goLighter = bgLum < 0.18;
  const initialHex = oklchToHex(fgLch.l, fgLch.c, fgLch.h);
  if (contrastRatio(initialHex, bgHex) >= minRatio) {
    return initialHex;
  }

  let lo = goLighter ? fgLch.l : 0;
  let hi = goLighter ? 1 : fgLch.l;
  let bestHex = oklchToHex(goLighter ? 0.98 : 0.08, fgLch.c * 0.4, fgLch.h);

  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const chromaScale = mid > 0.9 || mid < 0.18 ? fgLch.c * 0.55 : fgLch.c;
    const cand = oklchToHex(mid, chromaScale, fgLch.h);
    const ratio = contrastRatio(cand, bgHex);
    if (ratio >= minRatio) {
      bestHex = cand;
      if (goLighter) {
        hi = mid;
      } else {
        lo = mid;
      }
    } else if (goLighter) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return contrastRatio(bestHex, bgHex) >= minRatio
    ? bestHex
    : goLighter
      ? '#f5f5fa'
      : '#101014';
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

/**
 * Google AI-Era hue-shifting: as luminance increases, shift hue toward a bright
 * neighboring spectrum (red -> warm pink, yellow -> peach/pink, green -> cyan, blue -> periwinkle/cyan).
 */
function shiftEnergyHue(hue: number, amount = 26): number {
  const h = normalizeHue(hue);
  // Warm yellow-orange-red band shifts toward luminous rose/coral; cool green-blue shifts toward cyan/violet
  if (h >= 15 && h < 75) {
    return normalizeHue(h - amount);
  }
  return normalizeHue(h + amount);
}

/**
 * Generates the complete Material 3 Expressive + Google Energy token map for the whole UI.
 */
export function generateM3Scheme(
  seedHex: string,
  mode: ThemeMode,
): Record<string, string> {
  const parsed = hexToOklch(seedHex);
  const seedHue = parsed.c < 0.02 ? 230 : parsed.h;
  const seedChroma = clamp(parsed.c, 0.11, 0.24);

  const secHue = normalizeHue(seedHue + 18);
  const tertHue = normalizeHue(seedHue + 62);
  const energyEndHue = shiftEnergyHue(seedHue, 26);
  const intersectionHue = normalizeHue(
    seedHue + ((energyEndHue - seedHue + 540) % 360) - 180 > 0 ? 40 : -40,
  );

  const isLight = mode === 'light';

  const neutralC = isLight ? 0.016 : 0.025;
  const canvas = isLight
    ? oklchToHex(0.93, neutralC * 1.1, seedHue)
    : oklchToHex(0.145, neutralC, seedHue);

  const surfaceLowest = isLight
    ? '#ffffff'
    : oklchToHex(0.145, neutralC, seedHue);
  const surface = isLight
    ? oklchToHex(0.98, neutralC * 0.6, seedHue)
    : oklchToHex(0.165, neutralC * 1.05, seedHue);
  const surfaceLow = isLight
    ? oklchToHex(0.96, neutralC * 0.9, seedHue)
    : oklchToHex(0.19, neutralC * 1.1, seedHue);
  const surfaceContainer = isLight
    ? oklchToHex(0.94, neutralC, seedHue)
    : oklchToHex(0.225, neutralC * 1.15, seedHue);
  const surfaceHigh = isLight
    ? oklchToHex(0.915, neutralC * 1.15, seedHue)
    : oklchToHex(0.265, neutralC * 1.2, seedHue);
  const surfaceHighest = isLight
    ? oklchToHex(0.89, neutralC * 1.2, seedHue)
    : oklchToHex(0.31, neutralC * 1.25, seedHue);

  const panelBase = isLight
    ? oklchToHex(0.935, clamp(seedChroma * 0.16, 0.016, 0.028), seedHue)
    : oklchToHex(0.215, clamp(seedChroma * 0.28, 0.028, 0.044), seedHue);

  let onSurface = ensureContrast(
    { l: isLight ? 0.2 : 0.92, c: 0.012, h: seedHue },
    surfaceHigh,
    7.0,
  );
  if (contrastRatio(onSurface, panelBase) < 4.6) {
    onSurface = ensureContrast(
      { l: isLight ? 0.2 : 0.94, c: 0.012, h: seedHue },
      panelBase,
      7.0,
    );
  }
  let onSurfaceVariant = ensureContrast(
    { l: isLight ? 0.42 : 0.81, c: 0.022, h: seedHue },
    surfaceHigh,
    4.6,
  );
  if (contrastRatio(onSurfaceVariant, panelBase) < 4.6) {
    onSurfaceVariant = ensureContrast(
      { l: isLight ? 0.42 : 0.84, c: 0.022, h: seedHue },
      panelBase,
      4.6,
    );
  }

  const primary = ensureContrast(
    { l: isLight ? 0.5 : 0.82, c: seedChroma, h: seedHue },
    surfaceHigh,
    4.6,
  );
  const onPrimary = ensureContrast(
    { l: isLight ? 0.99 : 0.22, c: 0.04, h: seedHue },
    primary,
    4.6,
  );
  const primaryContainer = isLight
    ? oklchToHex(0.9, seedChroma * 0.45, seedHue)
    : oklchToHex(0.33, seedChroma * 0.72, seedHue);
  const onPrimaryContainer = ensureContrast(
    { l: isLight ? 0.2 : 0.93, c: seedChroma * 0.35, h: seedHue },
    primaryContainer,
    4.6,
  );

  const secondary = ensureContrast(
    { l: isLight ? 0.48 : 0.79, c: seedChroma * 0.5, h: secHue },
    surfaceHigh,
    4.6,
  );
  const onSecondary = ensureContrast(
    { l: isLight ? 0.99 : 0.22, c: 0.03, h: secHue },
    secondary,
    4.6,
  );
  const secondaryContainer = isLight
    ? oklchToHex(0.91, seedChroma * 0.34, secHue)
    : oklchToHex(0.31, seedChroma * 0.52, secHue);
  const onSecondaryContainer = ensureContrast(
    { l: isLight ? 0.2 : 0.92, c: seedChroma * 0.28, h: secHue },
    secondaryContainer,
    4.6,
  );

  const tertiary = ensureContrast(
    { l: isLight ? 0.5 : 0.82, c: seedChroma * 0.78, h: tertHue },
    surfaceHigh,
    4.6,
  );
  const onTertiary = ensureContrast(
    { l: isLight ? 0.99 : 0.22, c: 0.04, h: tertHue },
    tertiary,
    4.6,
  );
  const tertiaryContainer = isLight
    ? oklchToHex(0.9, seedChroma * 0.42, tertHue)
    : oklchToHex(0.33, seedChroma * 0.65, tertHue);
  const onTertiaryContainer = ensureContrast(
    { l: isLight ? 0.22 : 0.93, c: seedChroma * 0.3, h: tertHue },
    tertiaryContainer,
    4.6,
  );

  const outline = oklchToHex(isLight ? 0.56 : 0.62, 0.02, seedHue);
  const outlineVariant = oklchToHex(isLight ? 0.8 : 0.36, 0.018, seedHue);

  // Hue-shifted luminous Google Energy tokens ("1 + 1 = 3")
  const energyStart = oklchToHex(
    isLight ? 0.58 : 0.8,
    clamp(seedChroma * 1.15, 0.14, 0.26),
    seedHue,
  );
  const energyEnd = oklchToHex(
    isLight ? 0.62 : 0.84,
    clamp(seedChroma * 1.1, 0.14, 0.25),
    energyEndHue,
  );
  const energyIntersection = oklchToHex(
    isLight ? 0.64 : 0.88,
    clamp(seedChroma * 0.95, 0.12, 0.22),
    intersectionHue,
  );
  const energyWash = hexToRgba(energyStart, isLight ? 0.14 : 0.16);

  return {
    '--canvas': canvas,
    '--md-sys-color-surface': surface,
    '--md-sys-color-on-surface': onSurface,
    '--md-sys-color-on-surface-variant': onSurfaceVariant,
    '--md-sys-color-surface-container-lowest': surfaceLowest,
    '--md-sys-color-surface-container-low': surfaceLow,
    '--md-sys-color-surface-container': surfaceContainer,
    '--md-sys-color-surface-container-high': surfaceHigh,
    '--md-sys-color-surface-container-highest': surfaceHighest,
    '--md-sys-color-panel-base': panelBase,

    '--md-sys-color-primary': primary,
    '--md-sys-color-on-primary': onPrimary,
    '--md-sys-color-primary-container': primaryContainer,
    '--md-sys-color-on-primary-container': onPrimaryContainer,

    '--md-sys-color-secondary': secondary,
    '--md-sys-color-on-secondary': onSecondary,
    '--md-sys-color-secondary-container': secondaryContainer,
    '--md-sys-color-on-secondary-container': onSecondaryContainer,

    '--md-sys-color-tertiary': tertiary,
    '--md-sys-color-on-tertiary': onTertiary,
    '--md-sys-color-tertiary-container': tertiaryContainer,
    '--md-sys-color-on-tertiary-container': onTertiaryContainer,

    '--md-sys-color-outline': outline,
    '--md-sys-color-outline-variant': outlineVariant,

    '--md-sys-color-energy-start': energyStart,
    '--md-sys-color-energy-end': energyEnd,
    '--md-sys-color-energy-intersection': energyIntersection,
    '--md-sys-color-energy-wash': energyWash,

    '--tint-accent': primary,
    '--tint-on-accent': onPrimary,
    '--tint-bar-bg': isLight
      ? oklchToHex(0.91, clamp(seedChroma * 0.35, 0.03, 0.06), seedHue)
      : oklchToHex(0.265, clamp(seedChroma * 0.58, 0.045, 0.095), seedHue),
    '--tint-row-playing-bg': primaryContainer,
    '--tint-row-playing-fg': onPrimaryContainer,
  };
}

function setCache(key: string, value: string | null): void {
  putSeedLru(key, value);
  dirtySeedKeys.set(key, value);
}

/**
 * Extracts a vibrant seed hex color from a cover image URL using 5-bit quantization
 * weighted by OKLCH chroma. Returns null for greyscale covers or decode failures.
 */
export async function extractSeedFromCoverUrl(
  coverUrl: string,
): Promise<string | null> {
  if (seedCache.has(coverUrl)) {
    const hit = seedCache.get(coverUrl) ?? null;
    seedCache.delete(coverUrl);
    seedCache.set(coverUrl, hit);
    return hit;
  }

  const inflight = inflightSeeds.get(coverUrl);
  if (inflight) {
    return inflight;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  const promise = (async () => {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode cover image'));
        el.src = coverUrl;
      });

      const size = 48;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setCache(coverUrl, null);
        return null;
      }

      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const buckets = new Map<
        number,
        { count: number; rSum: number; gSum: number; bSum: number }
      >();

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 128) continue;

        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        // Skip near-black and near-white pixels
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max < 24 || min > 238) continue;

        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        const existing = buckets.get(key);
        if (existing) {
          existing.count += 1;
          existing.rSum += r;
          existing.gSum += g;
          existing.bSum += b;
        } else {
          buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
        }
      }

      let bestScore = -1;
      let bestHex: string | null = null;
      let bestChroma = 0;

      for (const bucket of buckets.values()) {
        const r = bucket.rSum / bucket.count;
        const g = bucket.gSum / bucket.count;
        const b = bucket.bSum / bucket.count;
        const lch = rgbToOklch(r, g, b);
        if (lch.l < 0.14 || lch.l > 0.94) continue;

        const score = bucket.count * (0.35 + lch.c ** 1.4 * 12);
        if (score > bestScore) {
          bestScore = score;
          bestHex = rgbToHex(r, g, b);
          bestChroma = lch.c;
        }
      }

      const result = bestHex != null && bestChroma >= 0.04 ? bestHex : null;
      setCache(coverUrl, result);
      return result;
    } catch {
      setCache(coverUrl, null);
      return null;
    } finally {
      inflightSeeds.delete(coverUrl);
    }
  })();

  inflightSeeds.set(coverUrl, promise);
  return promise;
}

export function applyDynamicPalette(seedHex: string, mode: ThemeMode): void {
  if (lastAppliedSeed === seedHex && lastAppliedMode === mode) {
    return;
  }
  lastAppliedSeed = seedHex;
  lastAppliedMode = mode;
  if (typeof document === 'undefined') return;
  const tokens = generateM3Scheme(seedHex, mode);
  const root = document.documentElement;
  for (const [key, value] of Object.entries(tokens)) {
    root.style.setProperty(key, value);
  }
  appliedDynamicKeys = Object.keys(tokens);
}

export function clearDynamicPalette(): void {
  lastAppliedSeed = null;
  lastAppliedMode = null;
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const key of appliedDynamicKeys) {
    root.style.removeProperty(key);
  }
  appliedDynamicKeys = [];
}

export type TilePalette = {
  tileBg: string;
  tileHoverBg: string;
  overlayBottom: string;
  fg: string;
  fgMuted: string;
  overlayFg: string;
  overlayFgMuted: string;
  accent: string;
  onAccent: string;
};

/**
 * Generates Sosu-style jewel-toned card surfaces & scrim overlays from a cover seed.
 */
export function generateTilePalette(
  seedHex: string,
  mode: ThemeMode,
): TilePalette {
  const parsed = hexToOklch(seedHex);
  const hue = parsed.c < 0.02 ? 230 : parsed.h;
  const chroma = clamp(parsed.c, 0.08, 0.17);
  const isLight = mode === 'light';

  const tileBg = isLight
    ? oklchToHex(0.9, chroma * 0.45, hue)
    : oklchToHex(0.27, chroma * 0.92, hue);
  const tileHoverBg = isLight
    ? oklchToHex(0.86, chroma * 0.52, hue)
    : oklchToHex(0.32, chroma * 0.95, hue);
  const overlayBottom = oklchToHex(0.22, chroma * 0.95, hue);

  const fg = ensureContrast(
    { l: isLight ? 0.18 : 0.96, c: 0.014, h: hue },
    tileBg,
    7.0,
  );
  const fgMuted = ensureContrast(
    { l: isLight ? 0.36 : 0.84, c: 0.024, h: hue },
    tileBg,
    4.6,
  );

  const overlayFg = ensureContrast(
    { l: 0.97, c: 0.012, h: hue },
    overlayBottom,
    7.0,
  );
  const overlayFgMuted = ensureContrast(
    { l: 0.84, c: 0.025, h: hue },
    overlayBottom,
    4.6,
  );

  const accent = ensureContrast(
    { l: isLight ? 0.52 : 0.83, c: clamp(chroma * 1.15, 0.12, 0.22), h: hue },
    overlayBottom,
    4.5,
  );
  const onAccent = ensureContrast(
    { l: isLight ? 0.99 : 0.18, c: 0.03, h: hue },
    accent,
    4.6,
  );

  return {
    tileBg,
    tileHoverBg,
    overlayBottom,
    fg,
    fgMuted,
    overlayFg,
    overlayFgMuted,
    accent,
    onAccent,
  };
}

export type HeroPalette = {
  pageBg: string;
  heroGradientTop: string;
  heroAccent: string;
  chipBg: string;
  chipFg: string;
  playBg: string;
  playFg: string;
  actionBg: string;
  actionHoverBg: string;
  actionFg: string;
  rowBg: string;
  rowHoverBg: string;
  rowPlayingBg: string;
  rowPlayingFg: string;
  fg: string;
  fgMuted: string;
  searchBg: string;
};

/**
 * Generates Sosu-style dissolved hero & row card surfaces for Album, Artist,
 * Playlist, and Folder detail views with >= 4.5:1 text contrast.
 */
export function generateHeroPalette(
  seedHex: string,
  mode: ThemeMode,
): HeroPalette {
  const parsed = hexToOklch(seedHex);
  const hue = parsed.c < 0.02 ? 230 : parsed.h;
  const chroma = clamp(parsed.c, 0.08, 0.16);
  const isLight = mode === 'light';

  const pageBg = isLight
    ? oklchToHex(0.95, chroma * 0.24, hue)
    : oklchToHex(0.22, chroma * 0.72, hue);

  const heroGradientTop = isLight
    ? oklchToHex(0.86, chroma * 0.45, hue)
    : oklchToHex(0.36, chroma * 0.85, hue);

  const heroAccent = ensureContrast(
    { l: isLight ? 0.34 : 0.88, c: clamp(chroma * 0.85, 0.08, 0.18), h: hue },
    heroGradientTop,
    4.6,
  );

  const fg = ensureContrast(
    { l: isLight ? 0.18 : 0.96, c: 0.012, h: hue },
    pageBg,
    7.0,
  );
  const fgMuted = ensureContrast(
    { l: isLight ? 0.4 : 0.82, c: 0.024, h: hue },
    pageBg,
    4.6,
  );

  const chipBg = isLight
    ? oklchToHex(0.89, chroma * 0.32, hue)
    : oklchToHex(0.31, chroma * 0.65, hue);
  const chipFg = ensureContrast(
    { l: isLight ? 0.22 : 0.94, c: 0.02, h: hue },
    chipBg,
    4.6,
  );

  const playBg = ensureContrast(
    { l: isLight ? 0.46 : 0.84, c: clamp(chroma * 1.05, 0.1, 0.2), h: hue },
    pageBg,
    3.2,
  );
  const playFg = ensureContrast(
    { l: isLight ? 0.99 : 0.18, c: 0.03, h: hue },
    playBg,
    4.6,
  );

  const actionBg = isLight
    ? oklchToHex(0.88, chroma * 0.36, hue)
    : oklchToHex(0.33, chroma * 0.7, hue);
  const actionHoverBg = isLight
    ? oklchToHex(0.83, chroma * 0.42, hue)
    : oklchToHex(0.38, chroma * 0.74, hue);
  const actionFg = ensureContrast(
    { l: isLight ? 0.2 : 0.95, c: 0.018, h: hue },
    actionBg,
    4.6,
  );

  const rowBg = isLight
    ? oklchToHex(0.975, chroma * 0.18, hue)
    : oklchToHex(0.25, chroma * 0.68, hue);
  const rowHoverBg = isLight
    ? oklchToHex(0.935, chroma * 0.26, hue)
    : oklchToHex(0.3, chroma * 0.74, hue);
  const rowPlayingBg = isLight
    ? oklchToHex(0.895, chroma * 0.36, hue)
    : oklchToHex(0.34, chroma * 0.82, hue);
  const rowPlayingFg = ensureContrast(
    { l: isLight ? 0.18 : 0.97, c: 0.014, h: hue },
    rowPlayingBg,
    7.0,
  );

  const searchBg = isLight
    ? oklchToHex(0.92, chroma * 0.25, hue)
    : oklchToHex(0.29, chroma * 0.65, hue);

  return {
    pageBg,
    heroGradientTop,
    heroAccent,
    chipBg,
    chipFg,
    playBg,
    playFg,
    actionBg,
    actionHoverBg,
    actionFg,
    rowBg,
    rowHoverBg,
    rowPlayingBg,
    rowPlayingFg,
    fg,
    fgMuted,
    searchBg,
  };
}
