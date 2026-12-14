import { convertFileSrc, invoke } from '@tauri-apps/api/core';

import type { CoverInfo } from '../generated/typings';
import { registerCacheReset } from './cache-registry';
import { setHydratedSeed } from './m3-palette';

export type CoverSize = 'thumb' | 'full' | 'stage';

const COVER_CACHE_LIMIT = 1200;
const coverCache = new Map<string, string | null>();
const inflightCovers = new Map<string, Promise<string | null>>();
const coverListeners = new Map<string, Set<(url: string | null) => void>>();
const artHashByUrl = new Map<string, string>();

function makeCacheKey(path: string, size: CoverSize): string {
  return `${size}|${path}`;
}

function setCoverCache(key: string, value: string | null): void {
  if (coverCache.has(key)) {
    coverCache.delete(key);
  } else if (coverCache.size >= COVER_CACHE_LIMIT) {
    const oldest = coverCache.keys().next().value;
    if (oldest !== undefined) {
      coverCache.delete(oldest);
    }
  }
  coverCache.set(key, value);
}

function setArtHashForUrl(url: string, artHash: string): void {
  if (artHashByUrl.has(url)) {
    artHashByUrl.delete(url);
  } else if (artHashByUrl.size >= COVER_CACHE_LIMIT) {
    const oldest = artHashByUrl.keys().next().value;
    if (oldest !== undefined) {
      artHashByUrl.delete(oldest);
    }
  }
  artHashByUrl.set(url, artHash);
}

export function getArtHashForCoverUrl(url: string): string | undefined {
  const hit = artHashByUrl.get(url);
  if (hit !== undefined) {
    artHashByUrl.delete(url);
    artHashByUrl.set(url, hit);
  }
  return hit;
}

function notifyCoverListeners(key: string, value: string | null): void {
  const listeners = coverListeners.get(key);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(value);
  }
}

export function subscribeCoverChange(
  path: string,
  listener: (url: string | null) => void,
  size: CoverSize = 'thumb',
): () => void {
  const key = makeCacheKey(path, size);
  let set = coverListeners.get(key);
  if (!set) {
    set = new Set();
    coverListeners.set(key, set);
  }
  set.add(listener);
  return () => {
    const current = coverListeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      coverListeners.delete(key);
    }
  };
}

export function promoteCoverInCache(path: string, url: string): void {
  const stageKey = makeCacheKey(path, 'stage');
  setCoverCache(stageKey, url);
  notifyCoverListeners(stageKey, url);
}

export function isAlreadyUpscaledCoverUrl(
  url: string | null | undefined,
): boolean {
  if (!url) return false;
  return (
    url.includes('/sr_v1/') ||
    url.includes('\\sr_v1\\') ||
    url.includes('%5Csr_v1%5C') ||
    url.includes('%2Fsr_v1%2F') ||
    url.includes('sr_v1_')
  );
}

export function getCachedCover(
  path: string,
  size: CoverSize = 'thumb',
): string | null | undefined {
  const key = makeCacheKey(path, size);
  if (!coverCache.has(key)) {
    return undefined;
  }
  const hit = coverCache.get(key) ?? null;
  coverCache.delete(key);
  coverCache.set(key, hit);
  return hit;
}

export async function getCover(
  path: string,
  size: CoverSize = 'thumb',
): Promise<string | null> {
  const key = makeCacheKey(path, size);
  if (coverCache.has(key)) {
    const hit = coverCache.get(key) ?? null;
    coverCache.delete(key);
    coverCache.set(key, hit);
    return hit;
  }

  const inflight = inflightCovers.get(key);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    try {
      const info = await invoke<CoverInfo | null>('plugin:cover|get_cover', {
        path,
        size,
      });

      if (!info) {
        setCoverCache(key, null);
        return null;
      }

      const resolved = info.path.startsWith('data:')
        ? info.path
        : convertFileSrc(info.path);

      setCoverCache(key, resolved);
      setArtHashForUrl(resolved, info.art_hash);
      setHydratedSeed(resolved, info.seed_hex);
      return resolved;
    } finally {
      inflightCovers.delete(key);
    }
  })();

  inflightCovers.set(key, promise);
  return promise;
}

export async function precacheCovers(paths: string[]): Promise<number> {
  return invoke<number>('plugin:cover|precache_covers', { paths });
}

export async function getUpscaledCoverPath(
  path: string,
): Promise<string | null> {
  try {
    const cached = await invoke<string | null>(
      'plugin:cover|get_upscaled_cover',
      { path },
    );
    return cached ? convertFileSrc(cached) : null;
  } catch {
    return null;
  }
}

export async function saveUpscaledCover(
  path: string,
  ext: 'webp' | 'png',
  bytes: ArrayBuffer | Uint8Array,
): Promise<string | null> {
  try {
    const payload = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const saved = await invoke<string>(
      'plugin:cover|save_upscaled_cover',
      payload,
      {
        headers: {
          'x-track-path': encodeURIComponent(path),
          'x-ext': ext,
        },
      },
    );
    const resolved = convertFileSrc(saved);
    promoteCoverInCache(path, resolved);
    return resolved;
  } catch {
    return null;
  }
}

export function clearInMemoryCoverCaches(): void {
  coverCache.clear();
  artHashByUrl.clear();
}

registerCacheReset(clearInMemoryCoverCaches);

export async function refreshInMemoryCovers(): Promise<void> {
  clearInMemoryCoverCaches();
  const keys = Array.from(coverListeners.keys());
  await Promise.all(
    keys.map(async (key) => {
      const sepIdx = key.indexOf('|');
      if (sepIdx < 0) return;
      const size = key.slice(0, sepIdx) as CoverSize;
      const path = key.slice(sepIdx + 1);
      const nextUrl = await getCover(path, size);
      notifyCoverListeners(key, nextUrl);
    }),
  );
}

export async function clearCoverCache(): Promise<void> {
  clearInMemoryCoverCaches();
  await invoke<void>('plugin:cover|clear_cover_cache');
  await refreshInMemoryCovers();
}
