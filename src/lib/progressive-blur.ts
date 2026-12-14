import { registerCacheReset } from './cache-registry';
import {
  contrastRatio,
  ensureContrast,
  hexToOklch,
  oklchToHex,
  relativeLuminance,
  rgbToHex,
  rgbToOklch,
} from './m3-palette';

export type ProgressiveBlurTextures = {
  softUrl: string;
  deepUrl: string;
};

export type StageAtmosphere = {
  ambientUrl: string | null;
  polarity: 'light-text' | 'dark-text';
  dominant: string;
  vibrant: string;
  highlight: string;
  deep: string;
  solid: string;
  fg: string;
  fgMuted: string;
  textShadow: string;
  surfaceCard: string;
  surfaceCardHover: string;
  pillBg: string;
  pillBgHover: string;
  accentBg: string;
  accentFg: string;
  borderTint: string;
};

const CACHE_LIMIT = 40;
const blurCache = new Map<string, ProgressiveBlurTextures | null>();
const atmosphereCache = new Map<string, StageAtmosphere | null>();
const inflightBlurs = new Map<
  string,
  Promise<ProgressiveBlurTextures | null>
>();
const inflightAtmospheres = new Map<string, Promise<StageAtmosphere | null>>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(normalizeHue(a) - normalizeHue(b));
  return Math.min(diff, 360 - diff);
}

function revokeObjectUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:') && typeof URL !== 'undefined') {
    URL.revokeObjectURL(url);
  }
}

function disposeBlurEntry(
  entry: ProgressiveBlurTextures | null | undefined,
): void {
  if (!entry) return;
  revokeObjectUrl(entry.softUrl);
  revokeObjectUrl(entry.deepUrl);
}

function disposeAtmosphereEntry(
  entry: StageAtmosphere | null | undefined,
): void {
  if (!entry) return;
  revokeObjectUrl(entry.ambientUrl);
}

function getLru<T>(cache: Map<string, T>, key: string): T | undefined {
  if (!cache.has(key)) return undefined;
  const val = cache.get(key) as T;
  cache.delete(key);
  cache.set(key, val);
  return val;
}

function setBoundedCache<T>(
  cache: Map<string, T>,
  key: string,
  value: T,
  onEvict?: (evicted: T) => void,
): void {
  if (cache.has(key)) {
    const prev = cache.get(key);
    cache.delete(key);
    if (prev !== undefined && prev !== value) {
      onEvict?.(prev);
    }
  } else if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      const evicted = cache.get(oldest);
      cache.delete(oldest);
      if (evicted !== undefined) {
        onEvict?.(evicted);
      }
    }
  }
  cache.set(key, value);
}

export function clearProgressiveBlurCaches(): void {
  for (const entry of blurCache.values()) {
    disposeBlurEntry(entry);
  }
  blurCache.clear();
  for (const entry of atmosphereCache.values()) {
    disposeAtmosphereEntry(entry);
  }
  atmosphereCache.clear();
}

registerCacheReset(clearProgressiveBlurCaches);

async function canvasToBlobUrl(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<string | null> {
  if (
    typeof canvas.toBlob === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
    });
    if (blob) {
      return URL.createObjectURL(blob);
    }
  }
  return canvas.toDataURL('image/jpeg', quality);
}

async function renderBlurPass(
  img: HTMLImageElement,
  size: number,
  blurPx: number,
  saturate: number,
  quality: number,
): Promise<string | null> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.filter = `blur(${blurPx}px) saturate(${saturate})`;
  ctx.drawImage(img, -blurPx, -blurPx, size + blurPx * 2, size + blurPx * 2);
  return canvasToBlobUrl(canvas, quality);
}

/**
 * Downsamples onto a 32x32 pre-blurred ambient cloud texture so GPU bilinear
 * scaling fills 1080p+ smoothly with zero runtime CSS blur() filter cost.
 */
async function renderAmbientCloud32(
  img: HTMLImageElement,
): Promise<string | null> {
  const avgCanvas = document.createElement('canvas');
  avgCanvas.width = 32;
  avgCanvas.height = 32;
  const avgCtx = avgCanvas.getContext('2d');
  if (!avgCtx) return null;
  avgCtx.imageSmoothingEnabled = true;
  avgCtx.imageSmoothingQuality = 'medium';
  avgCtx.drawImage(img, 0, 0, 32, 32);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 32;
  cloudCanvas.height = 32;
  const cloudCtx = cloudCanvas.getContext('2d');
  if (!cloudCtx) return null;

  cloudCtx.filter = 'blur(6px) saturate(1.38)';
  cloudCtx.drawImage(avgCanvas, -6, -6, 44, 44);
  return canvasToBlobUrl(cloudCanvas, 0.85);
}

function adjustLightnessForContrast(
  l: number,
  c: number,
  h: number,
  fgHex: string,
  minRatio: number,
  direction: 'darker' | 'lighter',
): string {
  let currentL = l;
  let hex = oklchToHex(currentL, c, h);
  if (contrastRatio(fgHex, hex) >= minRatio) {
    return hex;
  }

  for (let i = 0; i < 48; i += 1) {
    currentL =
      direction === 'darker'
        ? Math.max(0.08, currentL - 0.02)
        : Math.min(0.95, currentL + 0.02);
    hex = oklchToHex(currentL, c, h);
    if (contrastRatio(fgHex, hex) >= minRatio) {
      return hex;
    }
    if (
      (direction === 'darker' && currentL <= 0.08) ||
      (direction === 'lighter' && currentL >= 0.95)
    ) {
      break;
    }
  }

  return hex;
}

/**
 * Derives 4 distinct Apple Music–style chromatic mesh colors plus contrast-guarded
 * foreground/glass tokens from raw sampled cover colors.
 */
export function deriveStageAtmosphereFromColors(raw: {
  dominant: string;
  vibrant: string;
  highlight?: string;
  deep: string;
}): Omit<StageAtmosphere, 'ambientUrl'> {
  const domRaw = hexToOklch(raw.dominant);
  const vibRaw = hexToOklch(raw.vibrant);
  const hiRaw = hexToOklch(raw.highlight ?? raw.vibrant);
  const deepRaw = hexToOklch(raw.deep);

  const isMonochrome =
    domRaw.c < 0.025 &&
    vibRaw.c < 0.025 &&
    hiRaw.c < 0.025 &&
    deepRaw.c < 0.025;
  const isLightPastel = domRaw.l > 0.76 && deepRaw.l > 0.54 && domRaw.c < 0.13;

  const domHue = isMonochrome ? 230 : domRaw.h;
  const vibHue = isMonochrome
    ? 258
    : hueDistance(vibRaw.h, domHue) >= 24
      ? vibRaw.h
      : normalizeHue(domHue + 32);
  const hiHue = isMonochrome
    ? 205
    : hueDistance(hiRaw.h, domHue) >= 18 && hueDistance(hiRaw.h, vibHue) >= 18
      ? hiRaw.h
      : normalizeHue(vibHue + 24);
  const deepHue = isMonochrome
    ? 215
    : hueDistance(deepRaw.h, domHue) >= 18
      ? deepRaw.h
      : normalizeHue(domHue - 26);

  if (isLightPastel) {
    const fg = '#111318';
    const domC = isMonochrome ? 0.008 : clamp(domRaw.c * 1.4, 0.05, 0.13);
    const vibC = isMonochrome
      ? 0.012
      : clamp(Math.max(vibRaw.c * 1.42, domC * 1.15), 0.06, 0.15);
    const hiC = isMonochrome
      ? 0.01
      : clamp(Math.max(hiRaw.c * 1.38, domC * 1.05), 0.05, 0.14);
    const deepC = isMonochrome
      ? 0.01
      : clamp(deepRaw.c * 1.35 || domC * 0.95, 0.05, 0.12);

    const dominant = adjustLightnessForContrast(
      clamp(domRaw.l, 0.8, 0.91),
      domC,
      domHue,
      fg,
      7.0,
      'lighter',
    );
    const vibrant = adjustLightnessForContrast(
      clamp(vibRaw.l || 0.84, 0.79, 0.9),
      vibC,
      vibHue,
      fg,
      7.0,
      'lighter',
    );
    const highlight = adjustLightnessForContrast(
      clamp(hiRaw.l || 0.86, 0.82, 0.92),
      hiC,
      hiHue,
      fg,
      7.0,
      'lighter',
    );
    const deep = adjustLightnessForContrast(
      clamp(deepRaw.l || 0.78, 0.78, 0.85),
      deepC,
      deepHue,
      fg,
      7.0,
      'lighter',
    );
    const solid = adjustLightnessForContrast(
      clamp(domRaw.l, 0.85, 0.92),
      isMonochrome ? 0.008 : clamp(domC * 0.72, 0.045, 0.1),
      domHue,
      fg,
      7.5,
      'lighter',
    );

    const corners = [dominant, vibrant, highlight, deep, solid];
    const darkestBg = corners.reduce((acc, hex) =>
      relativeLuminance(hex) < relativeLuminance(acc) ? hex : acc,
    );

    const fgMuted = ensureContrast(
      { l: 0.3, c: isMonochrome ? 0.008 : 0.024, h: domHue },
      darkestBg,
      4.7,
    );

    const accentBg = fg;
    const accentFg =
      contrastRatio(solid, accentBg) >= 4.8
        ? solid
        : ensureContrast(
            { l: 0.96, c: isMonochrome ? 0.006 : 0.02, h: domHue },
            accentBg,
            4.8,
          );

    return {
      polarity: 'dark-text',
      dominant,
      vibrant,
      highlight,
      deep,
      solid,
      fg,
      fgMuted,
      textShadow: 'none',
      surfaceCard: 'rgba(255, 255, 255, 0.38)',
      surfaceCardHover: 'rgba(255, 255, 255, 0.54)',
      pillBg: 'rgba(255, 255, 255, 0.44)',
      pillBgHover: 'rgba(255, 255, 255, 0.60)',
      accentBg,
      accentFg,
      borderTint: 'rgba(255, 255, 255, 0.52)',
    };
  }

  const fg = '#ffffff';
  const domC = isMonochrome ? 0.01 : clamp(domRaw.c * 1.42, 0.09, 0.24);
  const vibC = isMonochrome
    ? 0.015
    : clamp(Math.max(vibRaw.c * 1.45, domC * 1.12), 0.12, 0.27);
  const hiC = isMonochrome
    ? 0.012
    : clamp(Math.max(hiRaw.c * 1.4, domC * 1.05), 0.1, 0.25);
  const deepC = isMonochrome
    ? 0.012
    : clamp(Math.max(deepRaw.c * 1.35, domC * 0.72), 0.06, 0.18);

  const dominant = adjustLightnessForContrast(
    clamp(domRaw.l * 0.72, 0.22, 0.4),
    domC,
    domHue,
    fg,
    6.8,
    'darker',
  );
  const vibrant = adjustLightnessForContrast(
    clamp((vibRaw.l || 0.42) * 0.76, 0.26, 0.44),
    vibC,
    vibHue,
    fg,
    6.8,
    'darker',
  );
  const highlight = adjustLightnessForContrast(
    clamp((hiRaw.l || 0.52) * 0.74, 0.3, 0.45),
    hiC,
    hiHue,
    fg,
    6.8,
    'darker',
  );
  const deep = adjustLightnessForContrast(
    clamp((deepRaw.l || 0.16) * 0.85, 0.1, 0.2),
    deepC,
    deepHue,
    fg,
    6.8,
    'darker',
  );
  const solidC = isMonochrome ? 0.008 : clamp(domRaw.c * 1.32, 0.1, 0.21);
  const solidL = clamp(domRaw.l * 0.68, 0.28, 0.44);
  const solid = adjustLightnessForContrast(
    solidL,
    solidC,
    domHue,
    fg,
    5.2,
    'darker',
  );

  const corners = [dominant, vibrant, highlight, deep, solid];
  const lightestBg = corners.reduce((acc, hex) =>
    relativeLuminance(hex) > relativeLuminance(acc) ? hex : acc,
  );

  const fgMuted = ensureContrast(
    { l: 0.94, c: isMonochrome ? 0.006 : 0.016, h: domHue },
    lightestBg,
    4.5,
  );

  const tintedAccent = oklchToHex(
    0.92,
    isMonochrome ? 0.008 : clamp(domC * 0.45, 0.035, 0.08),
    domHue,
  );
  const accentBg =
    contrastRatio(tintedAccent, solid) >= 4.5 &&
    contrastRatio(tintedAccent, '#111318') >= 4.5
      ? tintedAccent
      : fg;
  const accentFg =
    contrastRatio(solid, accentBg) >= 4.5
      ? solid
      : contrastRatio(deep, accentBg) >= 4.5
        ? deep
        : '#111318';

  return {
    polarity: 'light-text',
    dominant,
    vibrant,
    highlight,
    deep,
    solid,
    fg,
    fgMuted,
    textShadow: '0 2px 16px rgba(0, 0, 0, 0.28)',
    surfaceCard: 'rgba(255, 255, 255, 0.14)',
    surfaceCardHover: 'rgba(255, 255, 255, 0.22)',
    pillBg: 'rgba(255, 255, 255, 0.18)',
    pillBgHover: 'rgba(255, 255, 255, 0.28)',
    accentBg,
    accentFg,
    borderTint: 'rgba(255, 255, 255, 0.20)',
  };
}

function sampleFourColorsFromImage(img: HTMLImageElement): {
  dominant: string;
  vibrant: string;
  highlight: string;
  deep: string;
} {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      dominant: '#2b3e5e',
      vibrant: '#8c3b68',
      highlight: '#4d7cb8',
      deep: '#141e30',
    };
  }

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const buckets = new Map<
    number,
    { count: number; rSum: number; gSum: number; bSum: number }
  >();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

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

  const candidates: Array<{
    hex: string;
    count: number;
    l: number;
    c: number;
    h: number;
  }> = [];

  for (const bucket of buckets.values()) {
    const r = bucket.rSum / bucket.count;
    const g = bucket.gSum / bucket.count;
    const b = bucket.bSum / bucket.count;
    const lch = rgbToOklch(r, g, b);
    candidates.push({
      hex: rgbToHex(r, g, b),
      count: bucket.count,
      ...lch,
    });
  }

  if (candidates.length === 0) {
    return {
      dominant: '#2b3e5e',
      vibrant: '#8c3b68',
      highlight: '#4d7cb8',
      deep: '#141e30',
    };
  }

  // Dominant: prefer colorful midtone buckets so bright sky/white pixels don't wash out saturated covers
  const colorfulPool = candidates.filter(
    (c) => c.c >= 0.04 && c.l >= 0.16 && c.l <= 0.88,
  );
  const nonExtreme = candidates.filter((c) => c.l >= 0.14 && c.l <= 0.94);
  const domPool =
    colorfulPool.length > 0
      ? colorfulPool
      : nonExtreme.length > 0
        ? nonExtreme
        : candidates;

  let dominant = domPool[0];
  let bestDomScore = -1;
  for (const cand of domPool) {
    const score = cand.count * (0.45 + cand.c * 6.5);
    if (score > bestDomScore) {
      bestDomScore = score;
      dominant = cand;
    }
  }

  // Vibrant: secondary warm/cool accent separated by >= 28 deg from dominant
  let vibrant = dominant;
  let bestVibScore = -1;
  for (const cand of domPool) {
    if (cand.c < 0.03) continue;
    const sep = hueDistance(cand.h, dominant.h);
    const sepBonus = sep >= 28 ? 2.1 : 0.35;
    const score = cand.count * (cand.c ** 1.4 * 18) * sepBonus;
    if (score > bestVibScore) {
      bestVibScore = score;
      vibrant = cand;
    }
  }

  // Highlight: brightest populated chroma bucket, preferring hue distinct from dominant
  const hiPool = candidates.filter(
    (c) => c.l >= 0.42 && c.l <= 0.9 && c.c >= 0.035,
  );
  let highlightHex: string;
  if (hiPool.length > 0) {
    let bestHi = hiPool[0];
    let bestHiScore = -1;
    for (const cand of hiPool) {
      const sep = hueDistance(cand.h, dominant.h);
      const sepBonus = sep >= 20 ? 1.5 : 0.7;
      const score = cand.count * (cand.l * (0.4 + cand.c * 5)) * sepBonus;
      if (score > bestHiScore) {
        bestHiScore = score;
        bestHi = cand;
      }
    }
    highlightHex = bestHi.hex;
  } else {
    highlightHex = oklchToHex(
      clamp(vibrant.l + 0.14, 0.48, 0.78),
      clamp(vibrant.c * 1.15, 0.08, 0.24),
      normalizeHue(vibrant.h + 16),
    );
  }

  // Deep: darkest populated bucket in [0.06, 0.42], or darkened dominant
  const darkPool = candidates.filter((c) => c.l >= 0.06 && c.l <= 0.42);
  let deepHex: string;
  if (darkPool.length > 0) {
    darkPool.sort((a, b) => a.l - b.l || b.count - a.count);
    deepHex = darkPool[0].hex;
  } else {
    deepHex = oklchToHex(
      clamp(dominant.l * 0.42, 0.12, 0.72),
      dominant.c * 0.85,
      dominant.h,
    );
  }

  return {
    dominant: dominant.hex,
    vibrant: vibrant.hex,
    highlight: highlightHex,
    deep: deepHex,
  };
}

/**
 * Pre-bakes two small offscreen blurred cover textures once per image URL so
 * multi-band progressive blur renders at 0 ms per frame during playback/scroll.
 */
export async function bakeProgressiveBlur(
  coverUrl: string,
): Promise<ProgressiveBlurTextures | null> {
  if (blurCache.has(coverUrl)) {
    return getLru(blurCache, coverUrl) ?? null;
  }

  const inflight = inflightBlurs.get(coverUrl);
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

      const [softUrl, deepUrl] = await Promise.all([
        renderBlurPass(img, 192, 5, 1.16, 0.82),
        renderBlurPass(img, 128, 18, 1.32, 0.8),
      ]);

      if (!softUrl || !deepUrl) {
        revokeObjectUrl(softUrl);
        revokeObjectUrl(deepUrl);
        setBoundedCache(blurCache, coverUrl, null, disposeBlurEntry);
        return null;
      }

      const result: ProgressiveBlurTextures = { softUrl, deepUrl };
      setBoundedCache(blurCache, coverUrl, result, disposeBlurEntry);
      return result;
    } catch {
      setBoundedCache(blurCache, coverUrl, null, disposeBlurEntry);
      return null;
    } finally {
      inflightBlurs.delete(coverUrl);
    }
  })();

  inflightBlurs.set(coverUrl, promise);
  return promise;
}

/**
 * Bakes the 32x32 ambient cloud texture and extracts 4 chromatic wash
 * colors + contrast-guarded UI tokens for the fullscreen stage.
 */
export async function bakeStageAtmosphere(
  coverUrl: string,
): Promise<StageAtmosphere | null> {
  if (atmosphereCache.has(coverUrl)) {
    return getLru(atmosphereCache, coverUrl) ?? null;
  }

  const inflight = inflightAtmospheres.get(coverUrl);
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

      const ambientUrl = await renderAmbientCloud32(img);
      const rawColors = sampleFourColorsFromImage(img);
      const derived = deriveStageAtmosphereFromColors(rawColors);

      const result: StageAtmosphere = {
        ambientUrl,
        ...derived,
      };
      setBoundedCache(
        atmosphereCache,
        coverUrl,
        result,
        disposeAtmosphereEntry,
      );
      return result;
    } catch {
      setBoundedCache(atmosphereCache, coverUrl, null, disposeAtmosphereEntry);
      return null;
    } finally {
      inflightAtmospheres.delete(coverUrl);
    }
  })();

  inflightAtmospheres.set(coverUrl, promise);
  return promise;
}
