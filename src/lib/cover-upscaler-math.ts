export type UpscalePlan = {
  shouldUpscale: boolean;
  dstWidth: number;
  dstHeight: number;
  scale: number;
  rcasSharpness: number;
};

export type TileSpec = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  px0: number;
  py0: number;
  px1: number;
  py1: number;
};

export const UPSCALE_MIN_SOURCE_DIM = 1000;
export const UPSCALE_MAX_FACTOR = 3.0;
export const UPSCALE_DEFAULT_TARGET_DIM = 1200;
export const UPSCALE_MAX_OUTPUT_DIM = 2048;

export const NEURAL_MODEL_SCALE = 4;
export const NEURAL_TILE_SIZE = 200;
export const NEURAL_TILE_PAD = 12;
export const NEURAL_FIXED_TILE_DIM = NEURAL_TILE_SIZE + NEURAL_TILE_PAD * 2;
export const NEURAL_MAX_OUTPUT_DIM = 1600;

/**
 * Computes a sensible fullscreen target dimension based on viewport height and DPR,
 * keeping 1080p sharp while capping memory/GPU cost on high-DPI displays.
 */
export function computeDefaultTargetDim(): number {
  if (typeof window === 'undefined') {
    return UPSCALE_DEFAULT_TARGET_DIM;
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const baseHeight = Math.max(window.innerHeight || 1080, 1080);
  return Math.round(Math.min(baseHeight * dpr, 1620));
}

/**
 * Determines whether a cover image needs upscaling and calculates output
 * dimensions plus adaptive RCAS sharpness.
 */
export function computeUpscalePlan(
  srcWidth: number,
  srcHeight: number,
  targetMinDim = computeDefaultTargetDim(),
): UpscalePlan {
  if (
    !Number.isFinite(srcWidth) ||
    !Number.isFinite(srcHeight) ||
    !Number.isFinite(targetMinDim) ||
    srcWidth <= 16 ||
    srcHeight <= 16 ||
    targetMinDim <= 0
  ) {
    return {
      shouldUpscale: false,
      dstWidth: srcWidth,
      dstHeight: srcHeight,
      scale: 1,
      rcasSharpness: 0,
    };
  }

  const minDim = Math.min(srcWidth, srcHeight);
  if (minDim >= UPSCALE_MIN_SOURCE_DIM || minDim >= targetMinDim * 0.92) {
    return {
      shouldUpscale: false,
      dstWidth: srcWidth,
      dstHeight: srcHeight,
      scale: 1,
      rcasSharpness: 0,
    };
  }

  let scale = Math.min(targetMinDim / minDim, UPSCALE_MAX_FACTOR);
  const maxSrcDim = Math.max(srcWidth, srcHeight);
  if (maxSrcDim * scale > UPSCALE_MAX_OUTPUT_DIM) {
    scale = UPSCALE_MAX_OUTPUT_DIM / maxSrcDim;
  }
  if (scale <= 1.08) {
    return {
      shouldUpscale: false,
      dstWidth: srcWidth,
      dstHeight: srcHeight,
      scale: 1,
      rcasSharpness: 0,
    };
  }

  const dstWidth = Math.round(srcWidth * scale);
  const dstHeight = Math.round(srcHeight * scale);

  let rcasSharpness: number;
  if (scale <= 2.0) {
    rcasSharpness = 0.72;
  } else if (scale >= 2.5) {
    rcasSharpness = 0.52;
  } else {
    const t = (scale - 2.0) / 0.5;
    rcasSharpness = 0.72 + (0.52 - 0.72) * t;
  }

  return {
    shouldUpscale: true,
    dstWidth,
    dstHeight,
    scale,
    rcasSharpness,
  };
}

/**
 * Splits an image into overlapping tiles so neural SR runs within tight VRAM/RAM
 * budgets without visible tile seams.
 */
export function computeTileGrid(
  srcWidth: number,
  srcHeight: number,
  tileSize = NEURAL_TILE_SIZE,
  pad = NEURAL_TILE_PAD,
): TileSpec[] {
  if (srcWidth <= 0 || srcHeight <= 0 || tileSize <= 0) {
    return [];
  }
  const tiles: TileSpec[] = [];
  for (let y0 = 0; y0 < srcHeight; y0 += tileSize) {
    const y1 = Math.min(srcHeight, y0 + tileSize);
    const py0 = Math.max(0, y0 - pad);
    const py1 = Math.min(srcHeight, y1 + pad);
    for (let x0 = 0; x0 < srcWidth; x0 += tileSize) {
      const x1 = Math.min(srcWidth, x0 + tileSize);
      const px0 = Math.max(0, x0 - pad);
      const px1 = Math.min(srcWidth, x1 + pad);
      tiles.push({ x0, y0, x1, y1, px0, py0, px1, py1 });
    }
  }
  return tiles;
}

/**
 * Computes the final cached dimensions after 4x neural SR, capping oversized
 * outputs proportionally to keep disk cache and GPU uploads snappy.
 */
export type PreloadTrackLike = {
  path: string;
  album: string;
  album_artist: string;
  artists: string[];
};

export type PreloadCandidate = {
  path: string;
  priority: 'high' | 'low';
};

export function computeNeuralOutputSize(
  srcWidth: number,
  srcHeight: number,
  modelScale = NEURAL_MODEL_SCALE,
  maxOutputDim = NEURAL_MAX_OUTPUT_DIM,
): { width: number; height: number } {
  const rawW = Math.round(srcWidth * modelScale);
  const rawH = Math.round(srcHeight * modelScale);
  const maxRaw = Math.max(rawW, rawH);
  if (maxRaw <= maxOutputDim || maxOutputDim <= 0) {
    return { width: rawW, height: rawH };
  }
  const ratio = maxOutputDim / maxRaw;
  return {
    width: Math.max(1, Math.round(rawW * ratio)),
    height: Math.max(1, Math.round(rawH * ratio)),
  };
}

function getTrackAlbumDedupKey(track: PreloadTrackLike): string {
  const album = track.album.trim().toLowerCase();
  if (!album) {
    return `path:${track.path}`;
  }
  const artist = (track.album_artist || track.artists[0] || '')
    .trim()
    .toLowerCase();
  return `album:${album}|${artist}`;
}

/**
 * Selects the current playing track (high priority) and up to `lookahead`
 * distinct-album upcoming tracks (low priority) for optimistic HD preloading.
 */
export function selectPreloadCandidates(
  currentTrack: PreloadTrackLike | null,
  queue: readonly PreloadTrackLike[],
  queueCursor: number | null,
  lookahead = 2,
): PreloadCandidate[] {
  const candidates: PreloadCandidate[] = [];
  const seenPaths = new Set<string>();
  const seenAlbums = new Set<string>();

  if (currentTrack) {
    seenPaths.add(currentTrack.path);
    seenAlbums.add(getTrackAlbumDedupKey(currentTrack));
    candidates.push({ path: currentTrack.path, priority: 'high' });
  }

  if (queue.length === 0 || lookahead <= 0) {
    return candidates;
  }

  const startIdx =
    queueCursor != null && queueCursor >= 0 ? queueCursor + 1 : 0;
  let queuedLow = 0;

  for (let i = startIdx; i < queue.length && queuedLow < lookahead; i += 1) {
    const track = queue[i];
    if (!track || seenPaths.has(track.path)) {
      continue;
    }
    const albumKey = getTrackAlbumDedupKey(track);
    if (seenAlbums.has(albumKey)) {
      continue;
    }
    seenPaths.add(track.path);
    seenAlbums.add(albumKey);
    candidates.push({ path: track.path, priority: 'low' });
    queuedLow += 1;
  }

  return candidates;
}
