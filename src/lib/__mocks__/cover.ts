export type CoverSize = 'thumb' | 'full' | 'stage';

export function getCachedCover(): string | null | undefined {
  return undefined;
}

export async function getCover(): Promise<string | null> {
  return null;
}

export async function precacheCovers(): Promise<number> {
  return 0;
}

export function getArtHashForCoverUrl(): string | undefined {
  return undefined;
}

export async function clearCoverCache(): Promise<void> {
  return;
}
