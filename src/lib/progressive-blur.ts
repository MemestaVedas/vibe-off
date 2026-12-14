export type ProgressiveBlurTextures = {
  softUrl: string;
  deepUrl: string;
};

const CACHE_LIMIT = 40;
const blurCache = new Map<string, ProgressiveBlurTextures | null>();

function setCache(key: string, value: ProgressiveBlurTextures | null): void {
  if (blurCache.size >= CACHE_LIMIT) {
    const oldest = blurCache.keys().next().value;
    if (oldest !== undefined) {
      blurCache.delete(oldest);
    }
  }
  blurCache.set(key, value);
}

function renderBlurPass(
  img: HTMLImageElement,
  size: number,
  blurPx: number,
  saturate: number,
  quality: number,
): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.filter = `blur(${blurPx}px) saturate(${saturate})`;
  ctx.drawImage(img, -blurPx, -blurPx, size + blurPx * 2, size + blurPx * 2);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Pre-bakes two small offscreen blurred cover textures once per image URL so
 * multi-band progressive blur renders at 0 ms per frame during playback/scroll.
 */
export async function bakeProgressiveBlur(
  coverUrl: string,
): Promise<ProgressiveBlurTextures | null> {
  if (blurCache.has(coverUrl)) {
    return blurCache.get(coverUrl) ?? null;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode cover image'));
      el.src = coverUrl;
    });

    const softUrl = renderBlurPass(img, 192, 5, 1.16, 0.82);
    const deepUrl = renderBlurPass(img, 128, 18, 1.32, 0.8);

    if (!softUrl || !deepUrl) {
      setCache(coverUrl, null);
      return null;
    }

    const result: ProgressiveBlurTextures = { softUrl, deepUrl };
    setCache(coverUrl, result);
    return result;
  } catch {
    setCache(coverUrl, null);
    return null;
  }
}
