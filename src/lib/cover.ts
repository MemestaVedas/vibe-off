import { convertFileSrc, invoke } from '@tauri-apps/api/core';

const COVER_CACHE_LIMIT = 600;
const coverCache = new Map<string, string | null>();
const inflightCovers = new Map<string, Promise<string | null>>();
const coverListeners = new Map<string, Set<(url: string | null) => void>>();

function setCoverCache(path: string, value: string | null): void {
  if (coverCache.size >= COVER_CACHE_LIMIT) {
    const oldest = coverCache.keys().next().value;
    if (oldest !== undefined) {
      coverCache.delete(oldest);
    }
  }
  coverCache.set(path, value);
}

function notifyCoverListeners(path: string, value: string | null): void {
  const listeners = coverListeners.get(path);
  if (!listeners) return;
  for (const listener of listeners) {
    listener(value);
  }
}

export function subscribeCoverChange(
  path: string,
  listener: (url: string | null) => void,
): () => void {
  let set = coverListeners.get(path);
  if (!set) {
    set = new Set();
    coverListeners.set(path, set);
  }
  set.add(listener);
  return () => {
    const current = coverListeners.get(path);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      coverListeners.delete(path);
    }
  };
}

export function promoteCoverInCache(path: string, url: string): void {
  setCoverCache(path, url);
  notifyCoverListeners(path, url);
}

export function isAlreadyUpscaledCoverUrl(
  url: string | null | undefined,
): boolean {
  return Boolean(url && url.includes('sr_v1_'));
}

export function getCachedCover(path: string): string | null | undefined {
  return coverCache.get(path);
}

export async function getCover(path: string): Promise<string | null> {
  if (coverCache.has(path)) {
    return coverCache.get(path) ?? null;
  }

  const inflight = inflightCovers.get(path);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    try {
      const cover = await invoke<string | null>('plugin:cover|get_cover', {
        path,
      });

      const resolved =
        cover === null
          ? null
          : cover.startsWith('data:')
            ? cover
            : convertFileSrc(cover);

      setCoverCache(path, resolved);
      return resolved;
    } finally {
      inflightCovers.delete(path);
    }
  })();

  inflightCovers.set(path, promise);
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
  dataBase64: string,
): Promise<string | null> {
  try {
    const saved = await invoke<string>('plugin:cover|save_upscaled_cover', {
      path,
      ext,
      dataBase64,
    });
    const resolved = convertFileSrc(saved);
    promoteCoverInCache(path, resolved);
    return resolved;
  } catch {
    return null;
  }
}

export async function refreshInMemoryCovers(): Promise<void> {
  coverCache.clear();
  const paths = Array.from(coverListeners.keys());
  await Promise.all(
    paths.map(async (path) => {
      const nextUrl = await getCover(path);
      notifyCoverListeners(path, nextUrl);
    }),
  );
}

export async function clearCoverCache(): Promise<void> {
  coverCache.clear();
  await invoke<void>('plugin:cover|clear_cover_cache');
}
