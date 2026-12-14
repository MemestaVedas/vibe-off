import { convertFileSrc, invoke } from '@tauri-apps/api/core';

const COVER_CACHE_LIMIT = 600;
const coverCache = new Map<string, string | null>();
const inflightCovers = new Map<string, Promise<string | null>>();

function setCoverCache(path: string, value: string | null): void {
  if (coverCache.size >= COVER_CACHE_LIMIT) {
    const oldest = coverCache.keys().next().value;
    if (oldest !== undefined) {
      coverCache.delete(oldest);
    }
  }
  coverCache.set(path, value);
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

export async function clearCoverCache(): Promise<void> {
  coverCache.clear();
  await invoke<void>('plugin:cover|clear_cover_cache');
}
