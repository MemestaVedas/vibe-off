import { info, warn } from '@tauri-apps/plugin-log';

import { registerCacheReset } from './cache-registry';
import {
  getArtHashForCoverUrl,
  getCover,
  getUpscaledCoverPath,
  isAlreadyUpscaledCoverUrl,
  saveUpscaledCover,
} from './cover';
import {
  computeDefaultTargetDim,
  computeNeuralOutputSize,
  computeUpscalePlan,
  type UpscalePlan,
} from './cover-upscaler-math';
import type { WorkerRequest, WorkerResponse } from './cover-upscaler.worker';

export * from './cover-upscaler-math';

export type UpscaleOptions = {
  trackPath?: string | null;
  targetMinDim?: number;
  priority?: 'high' | 'low';
};

const CACHE_LIMIT = 32;
const WORKER_TILE_TIMEOUT_MS = 20_000;
const WORKER_IDLE_HIBERNATE_MS = 90_000;

type CachedUpscaleEntry = {
  url: string;
  isObjectUrl: boolean;
};

const upscaleCache = new Map<string, CachedUpscaleEntry>();
const inflightUpscales = new Map<string, Promise<string>>();

function safeLog(level: 'info' | 'warn', message: string): void {
  try {
    if (level === 'warn') {
      warn(message);
    } else {
      info(message);
    }
  } catch {
    // Ignore logger failure outside Tauri runtime
  }
}

function makeCacheKey(coverUrl: string): string {
  return getArtHashForCoverUrl(coverUrl) ?? coverUrl;
}

function evictEntry(entry: CachedUpscaleEntry): void {
  if (entry.isObjectUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(entry.url);
  }
}

function setBoundedUpscaleCache(key: string, entry: CachedUpscaleEntry): void {
  const existing = upscaleCache.get(key);
  if (existing) {
    if (existing.url !== entry.url) {
      evictEntry(existing);
    }
    upscaleCache.delete(key);
  } else if (upscaleCache.size >= CACHE_LIMIT) {
    const oldestKey = upscaleCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = upscaleCache.get(oldestKey);
      upscaleCache.delete(oldestKey);
      if (oldest) {
        evictEntry(oldest);
      }
    }
  }
  upscaleCache.set(key, entry);
}

/**
 * Returns a cached upscaled (or passthrough) URL synchronously if available.
 */
export function getCachedUpscaledCover(
  coverUrl: string,
  _targetMinDim = computeDefaultTargetDim(),
): string | undefined {
  const key = makeCacheKey(coverUrl);
  const hit = upscaleCache.get(key);
  if (!hit) return undefined;
  upscaleCache.delete(key);
  upscaleCache.set(key, hit);
  return hit.url;
}

/**
 * Clears all cached upscaled cover blob URLs and revokes their object URLs.
 */
export function clearUpscaledCoverCache(): void {
  for (const entry of upscaleCache.values()) {
    evictEntry(entry);
  }
  upscaleCache.clear();
}

registerCacheReset(clearUpscaledCoverCache);

// =============================================================================
// Dedicated Web Worker Bridge for RealESR-AnimeVideo-v3 x4 (WebGPU)
// =============================================================================

type NeuralPassResult = {
  blob: Blob;
  ext: 'webp' | 'png';
  width: number;
  height: number;
  provider: 'webgpu';
  elapsedMs: number;
};

type NeuralJobOutcome =
  | { status: 'done'; result: NeuralPassResult }
  | { status: 'cancelled' }
  | { status: 'failed' };

type ActiveWorkerJob = {
  jobId: number;
  priority: 'high' | 'low';
  srcW: number;
  srcH: number;
  timerId: number;
  resolve: (outcome: NeuralJobOutcome) => void;
};

let upscaleWorker: Worker | null = null;
let nextJobId = 1;
let activeWorkerJob: ActiveWorkerJob | null = null;
let workerIdleTimerId: number | null = null;

function clearWorkerIdleTimer(): void {
  if (workerIdleTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(workerIdleTimerId);
    workerIdleTimerId = null;
  }
}

function scheduleWorkerHibernation(): void {
  if (typeof window === 'undefined') return;
  clearWorkerIdleTimer();
  workerIdleTimerId = window.setTimeout(() => {
    workerIdleTimerId = null;
    if (activeWorkerJob === null && upscaleWorker !== null) {
      resetWorker();
      safeLog(
        'info',
        '[CoverUpscaler] Hibernated idle WebGPU worker after 90s to release VRAM',
      );
    }
  }, WORKER_IDLE_HIBERNATE_MS);
}

function getBaseAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normBase = base.endsWith('/') ? base : `${base}/`;
  return `${normBase}${relativePath.replace(/^\/+/, '')}`;
}

function encodeCanvasImage(
  canvas: HTMLCanvasElement,
): Promise<{ blob: Blob; ext: 'webp' | 'png' } | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob) {
          resolve({ blob: webpBlob, ext: 'webp' });
          return;
        }
        canvas.toBlob((pngBlob) => {
          resolve(pngBlob ? { blob: pngBlob, ext: 'png' } : null);
        }, 'image/png');
      },
      'image/webp',
      0.93,
    );
  });
}

async function finalizeWorkerOutput(
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  rgbaBuffer: ArrayBuffer,
  provider: 'webgpu',
  elapsedMs: number,
): Promise<NeuralPassResult | null> {
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = outW;
  fullCanvas.height = outH;
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) return null;

  const stitched = new Uint8ClampedArray(rgbaBuffer);
  fullCtx.putImageData(new ImageData(stitched, outW, outH), 0, 0);

  const targetSize = computeNeuralOutputSize(srcW, srcH);
  let exportCanvas = fullCanvas;

  if (targetSize.width !== outW || targetSize.height !== outH) {
    const scaledCanvas = document.createElement('canvas');
    scaledCanvas.width = targetSize.width;
    scaledCanvas.height = targetSize.height;
    const scaledCtx = scaledCanvas.getContext('2d');
    if (scaledCtx) {
      scaledCtx.imageSmoothingEnabled = true;
      scaledCtx.imageSmoothingQuality = 'high';
      scaledCtx.drawImage(
        fullCanvas,
        0,
        0,
        targetSize.width,
        targetSize.height,
      );
      exportCanvas = scaledCanvas;
    }
  }

  const encoded = await encodeCanvasImage(exportCanvas);
  if (!encoded) return null;

  return {
    blob: encoded.blob,
    ext: encoded.ext,
    width: exportCanvas.width,
    height: exportCanvas.height,
    provider,
    elapsedMs,
  };
}

function resetWorker(): void {
  clearWorkerIdleTimer();
  if (upscaleWorker) {
    upscaleWorker.terminate();
    upscaleWorker = null;
  }
}

export function terminateUpscaleWorker(): void {
  if (activeWorkerJob) {
    const job = activeWorkerJob;
    activeWorkerJob = null;
    window.clearTimeout(job.timerId);
    job.resolve({ status: 'cancelled' });
  }
  resetWorker();
  clearUpscaledCoverCache();
}

function ensureWorker(): Worker | null {
  if (upscaleWorker) {
    return upscaleWorker;
  }
  if (typeof Worker === 'undefined') {
    return null;
  }

  try {
    const worker = new Worker(
      new URL('./cover-upscaler.worker.ts', import.meta.url),
      { type: 'module' },
    );

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'log') {
        safeLog(msg.level, msg.message);
        return;
      }

      const job = activeWorkerJob;
      if (!job || msg.jobId !== job.jobId) {
        return;
      }

      if (msg.type === 'progress') {
        window.clearTimeout(job.timerId);
        job.timerId = window.setTimeout(() => {
          if (activeWorkerJob?.jobId !== job.jobId) {
            return;
          }
          activeWorkerJob = null;
          resetWorker();
          safeLog(
            'warn',
            `[CoverUpscaler] WebGPU worker stalled after tile ${msg.tileIndex}/${msg.totalTiles}; falling back to FSR 1.0`,
          );
          job.resolve({ status: 'failed' });
        }, WORKER_TILE_TIMEOUT_MS);
        return;
      }

      window.clearTimeout(job.timerId);
      activeWorkerJob = null;
      scheduleWorkerHibernation();

      if (msg.type === 'error') {
        job.resolve({ status: msg.cancelled ? 'cancelled' : 'failed' });
        return;
      }

      void finalizeWorkerOutput(
        job.srcW,
        job.srcH,
        msg.outW,
        msg.outH,
        msg.rgbaBuffer,
        msg.provider,
        msg.elapsedMs,
      ).then((result) => {
        if (result) {
          job.resolve({ status: 'done', result });
        } else {
          job.resolve({ status: 'failed' });
        }
      });
    };

    worker.onerror = (event) => {
      safeLog(
        'warn',
        `[CoverUpscaler] Worker crashed (${event.message || 'unknown error'}); falling back to FSR 1.0`,
      );
      resetWorker();
      const job = activeWorkerJob;
      if (job) {
        window.clearTimeout(job.timerId);
        activeWorkerJob = null;
        job.resolve({ status: 'failed' });
      }
    };

    upscaleWorker = worker;
    return worker;
  } catch {
    return null;
  }
}

function runWorkerNeuralSr(
  img: HTMLImageElement,
  priority: 'high' | 'low',
): Promise<NeuralJobOutcome> {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  if (priority === 'low' && activeWorkerJob?.priority === 'high') {
    return Promise.resolve({ status: 'cancelled' });
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) {
    return Promise.resolve({ status: 'failed' });
  }

  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const imageData = srcCtx.getImageData(0, 0, srcW, srcH);

  const worker = ensureWorker();
  if (!worker) {
    return Promise.resolve({ status: 'failed' });
  }
  clearWorkerIdleTimer();

  if (activeWorkerJob) {
    const prev = activeWorkerJob;
    activeWorkerJob = null;
    window.clearTimeout(prev.timerId);
    const cancelMsg: WorkerRequest = { type: 'cancel', jobId: prev.jobId };
    worker.postMessage(cancelMsg);
    prev.resolve({ status: 'cancelled' });
  }

  const jobId = nextJobId++;
  const modelUrl = new URL(
    getBaseAssetUrl('models/realesr-animevideov3-x4.onnx'),
    window.location.href,
  ).href;
  const ortBaseUrl = new URL(getBaseAssetUrl('ort/'), window.location.href)
    .href;

  return new Promise<NeuralJobOutcome>((resolve) => {
    const timerId = window.setTimeout(() => {
      if (activeWorkerJob?.jobId !== jobId) {
        return;
      }
      activeWorkerJob = null;
      resetWorker();
      safeLog(
        'warn',
        '[CoverUpscaler] WebGPU worker timed out on tile 1 (20s); falling back to FSR 1.0',
      );
      resolve({ status: 'failed' });
    }, WORKER_TILE_TIMEOUT_MS);

    activeWorkerJob = {
      jobId,
      priority,
      srcW,
      srcH,
      timerId,
      resolve,
    };

    const rgbaBuffer = imageData.data.buffer;
    const req: WorkerRequest = {
      type: 'run',
      jobId,
      srcW,
      srcH,
      rgbaBuffer,
      modelUrl,
      ortBaseUrl,
    };
    worker.postMessage(req, [rgbaBuffer]);
  });
}

// =============================================================================
// WebGL2 AMD FSR 1.0 (EASU + RCAS) Fallback
// =============================================================================

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const EASU_FRAGMENT_SRC = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform ivec2 uSrcSize;
uniform ivec2 uDstSize;

in vec2 vUv;
out vec4 fragColor;

vec3 fetchSrc(ivec2 coord) {
  return texelFetch(uTex, clamp(coord, ivec2(0), uSrcSize - 1), 0).rgb;
}

float fsrLuma(vec3 c) {
  return 0.5 * c.g + 0.25 * (c.r + c.b);
}

void fsrEasuSet(
  inout vec2 dir,
  inout float len,
  float w,
  float lA,
  float lB,
  float lC,
  float lD,
  float lE
) {
  float lenX = max(abs(lD - lC), abs(lC - lB));
  float dirX = lD - lB;
  dir.x += dirX * w;
  lenX = lenX > 1e-5 ? clamp(abs(dirX) / lenX, 0.0, 1.0) : 0.0;
  lenX *= lenX;

  float lenY = max(abs(lE - lC), abs(lC - lA));
  float dirY = lE - lA;
  dir.y += dirY * w;
  lenY = lenY > 1e-5 ? clamp(abs(dirY) / lenY, 0.0, 1.0) : 0.0;
  lenY *= lenY;

  len += (lenX + lenY) * w;
}

void fsrEasuTap(
  inout vec3 aC,
  inout float aW,
  vec2 off,
  vec2 dir,
  vec2 len2,
  float lob,
  float clp,
  vec3 c
) {
  vec2 v;
  v.x = (off.x * dir.x) + (off.y * dir.y);
  v.y = (off.x * (-dir.y)) + (off.y * dir.x);
  v *= len2;
  float d2 = min(dot(v, v), clp);
  float wB = (2.0 / 5.0) * d2 - 1.0;
  float wA = lob * d2 - 1.0;
  wB *= wB;
  wA *= wA;
  wB = (25.0 / 16.0) * wB - (25.0 / 16.0 - 1.0);
  float w = wB * wA;
  aC += c * w;
  aW += w;
}

void main() {
  vec2 pp = gl_FragCoord.xy * (vec2(uSrcSize) / vec2(uDstSize)) - 0.5;
  vec2 fp = floor(pp);
  ivec2 ip = ivec2(fp);
  pp -= fp;

  vec3 b = fetchSrc(ip + ivec2(0, -1));
  vec3 c = fetchSrc(ip + ivec2(1, -1));
  vec3 e = fetchSrc(ip + ivec2(-1, 0));
  vec3 f = fetchSrc(ip + ivec2(0, 0));
  vec3 g = fetchSrc(ip + ivec2(1, 0));
  vec3 h = fetchSrc(ip + ivec2(2, 0));
  vec3 i = fetchSrc(ip + ivec2(-1, 1));
  vec3 j = fetchSrc(ip + ivec2(0, 1));
  vec3 k = fetchSrc(ip + ivec2(1, 1));
  vec3 l = fetchSrc(ip + ivec2(2, 1));
  vec3 n = fetchSrc(ip + ivec2(0, 2));
  vec3 o = fetchSrc(ip + ivec2(1, 2));

  float bL = fsrLuma(b);
  float cL = fsrLuma(c);
  float eL = fsrLuma(e);
  float fL = fsrLuma(f);
  float gL = fsrLuma(g);
  float hL = fsrLuma(h);
  float iL = fsrLuma(i);
  float jL = fsrLuma(j);
  float kL = fsrLuma(k);
  float lL = fsrLuma(l);
  float nL = fsrLuma(n);
  float oL = fsrLuma(o);

  vec2 dir = vec2(0.0);
  float len = 0.0;
  fsrEasuSet(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  fsrEasuSet(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
  fsrEasuSet(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  fsrEasuSet(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);

  float dirR = dot(dir, dir);
  bool zro = dirR < (1.0 / 32768.0);
  dir = zro ? vec2(1.0, 0.0) : dir * inversesqrt(max(dirR, 1e-8));
  len = zro ? 0.0 : len * 0.5;
  len *= len;

  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lob = 0.5 + ((1.0 / 4.0 - 0.04) - 0.5) * len;
  float clp = 1.0 / lob;

  vec3 min4 = min(min(f, g), min(j, k));
  vec3 max4 = max(max(f, g), max(j, k));

  vec3 aC = vec3(0.0);
  float aW = 0.0;
  fsrEasuTap(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b);
  fsrEasuTap(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
  fsrEasuTap(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i);
  fsrEasuTap(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
  fsrEasuTap(aC, aW, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f);
  fsrEasuTap(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k);
  fsrEasuTap(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
  fsrEasuTap(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
  fsrEasuTap(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
  fsrEasuTap(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o);
  fsrEasuTap(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h);
  fsrEasuTap(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);

  vec3 result = clamp(aC / max(aW, 1e-5), min4, max4);
  fragColor = vec4(result, 1.0);
}
`;

const RCAS_FRAGMENT_SRC = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform ivec2 uSize;
uniform float uSharpness;

in vec2 vUv;
out vec4 fragColor;

vec3 fetchTex(ivec2 coord) {
  return texelFetch(uTex, clamp(coord, ivec2(0), uSize - 1), 0).rgb;
}

float fsrLuma(vec3 c) {
  return 0.5 * c.g + 0.25 * (c.r + c.b);
}

void main() {
  ivec2 sp = ivec2(gl_FragCoord.xy);
  vec3 b = fetchTex(sp + ivec2(0, -1));
  vec3 d = fetchTex(sp + ivec2(-1, 0));
  vec3 e = fetchTex(sp);
  vec3 f = fetchTex(sp + ivec2(1, 0));
  vec3 h = fetchTex(sp + ivec2(0, 1));

  float bL = fsrLuma(b);
  float dL = fsrLuma(d);
  float eL = fsrLuma(e);
  float fL = fsrLuma(f);
  float hL = fsrLuma(h);

  float nz = 0.25 * (bL + dL + fL + hL) - eL;
  float maxL = max(max(bL, dL), max(fL, hL));
  float minL = min(min(bL, dL), min(fL, hL));
  float rngL = max(max(maxL, eL) - min(minL, eL), 1e-5);
  nz = clamp(abs(nz) / rngL, 0.0, 1.0);
  nz = -0.5 * nz + 1.0;

  vec3 mn4 = min(min(b, d), min(f, h));
  vec3 mx4 = max(max(b, d), max(f, h));

  vec3 hitMin = min(mn4, e) / max(4.0 * mx4, vec3(1e-4));
  vec3 hitMax =
    (vec3(1.0) - max(mx4, e)) / min(4.0 * mn4 - vec3(4.0), vec3(-1e-4));
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe =
    max(-0.1875, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) *
    uSharpness *
    nz;

  vec3 color = clamp(
    (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0),
    0.0,
    1.0
  );
  fragColor = vec4(color, 1.0);
}
`;

type FsrPipeline = {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  vao: WebGLVertexArrayObject;
  easuProgram: WebGLProgram;
  rcasProgram: WebGLProgram;
  easuUniforms: {
    tex: WebGLUniformLocation | null;
    srcSize: WebGLUniformLocation | null;
    dstSize: WebGLUniformLocation | null;
  };
  rcasUniforms: {
    tex: WebGLUniformLocation | null;
    size: WebGLUniformLocation | null;
    sharpness: WebGLUniformLocation | null;
  };
};

let pipeline: FsrPipeline | null = null;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to create WebGL shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const infoLog =
      gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(infoLog);
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSrc: string,
  fragmentSrc: string,
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to create WebGL program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const infoLog =
      gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(infoLog);
  }
  return program;
}

function getOrCreatePipeline(): FsrPipeline | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (pipeline && !pipeline.gl.isContextLost()) {
    return pipeline;
  }

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
  });
  if (!gl) {
    return null;
  }

  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      pipeline = null;
    },
    false,
  );

  try {
    const vao = gl.createVertexArray();
    if (!vao) {
      return null;
    }

    const easuProgram = linkProgram(gl, VERTEX_SHADER_SRC, EASU_FRAGMENT_SRC);
    const rcasProgram = linkProgram(gl, VERTEX_SHADER_SRC, RCAS_FRAGMENT_SRC);

    pipeline = {
      canvas,
      gl,
      vao,
      easuProgram,
      rcasProgram,
      easuUniforms: {
        tex: gl.getUniformLocation(easuProgram, 'uTex'),
        srcSize: gl.getUniformLocation(easuProgram, 'uSrcSize'),
        dstSize: gl.getUniformLocation(easuProgram, 'uDstSize'),
      },
      rcasUniforms: {
        tex: gl.getUniformLocation(rcasProgram, 'uTex'),
        size: gl.getUniformLocation(rcasProgram, 'uSize'),
        sharpness: gl.getUniformLocation(rcasProgram, 'uSharpness'),
      },
    };
    return pipeline;
  } catch {
    pipeline = null;
    return null;
  }
}

function createTexture2D(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    width,
    height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  return tex;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function runFsrPass(
  img: HTMLImageElement,
  plan: UpscalePlan,
): Promise<string | null> {
  const pipe = getOrCreatePipeline();
  if (!pipe) return null;

  const { canvas, gl, vao, easuProgram, rcasProgram } = pipe;
  const srcWidth = img.naturalWidth;
  const srcHeight = img.naturalHeight;
  const { dstWidth, dstHeight, rcasSharpness } = plan;

  canvas.width = dstWidth;
  canvas.height = dstHeight;

  let srcTex: WebGLTexture | null = null;
  let midTex: WebGLTexture | null = null;
  let fbo: WebGLFramebuffer | null = null;

  try {
    srcTex = gl.createTexture();
    if (!srcTex) return null;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

    midTex = createTexture2D(gl, dstWidth, dstHeight);
    fbo = gl.createFramebuffer();
    if (!midTex || !fbo) return null;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      midTex,
      0,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      return null;
    }

    gl.bindVertexArray(vao);

    gl.viewport(0, 0, dstWidth, dstHeight);
    gl.useProgram(easuProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(pipe.easuUniforms.tex, 0);
    gl.uniform2i(pipe.easuUniforms.srcSize, srcWidth, srcHeight);
    gl.uniform2i(pipe.easuUniforms.dstSize, dstWidth, dstHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, dstWidth, dstHeight);
    gl.useProgram(rcasProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, midTex);
    gl.uniform1i(pipe.rcasUniforms.tex, 0);
    gl.uniform2i(pipe.rcasUniforms.size, dstWidth, dstHeight);
    gl.uniform1f(pipe.rcasUniforms.sharpness, rcasSharpness);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);

    const blob =
      (await canvasToBlob(canvas, 'image/webp', 0.94)) ??
      (await canvasToBlob(canvas, 'image/png'));
    if (!blob || typeof URL === 'undefined') {
      return null;
    }
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    if (srcTex) gl.deleteTexture(srcTex);
    if (midTex) gl.deleteTexture(midTex);
    if (fbo) gl.deleteFramebuffer(fbo);
  }
}

function loadCoverImage(coverUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode cover image'));
    img.src = coverUrl;
  });
}

function predecodeImage(url: string): void {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.src = url;
  if (typeof img.decode === 'function') {
    void img.decode().catch(() => {});
  }
}

/**
 * Upscales low-resolution cover artwork off the main thread in a dedicated
 * WebGPU worker using RealESR-AnimeVideo-v3, caching results persistently in
 * app-local disk cache and falling back to instant WebGL2 FSR 1.0 if needed.
 */
export async function upscaleCoverForStage(
  coverUrl: string,
  options: UpscaleOptions | number = {},
): Promise<string> {
  if (isAlreadyUpscaledCoverUrl(coverUrl)) {
    return coverUrl;
  }

  const normalized =
    typeof options === 'number' ? { targetMinDim: options } : options;
  const targetMinDim = normalized.targetMinDim ?? computeDefaultTargetDim();
  const trackPath = normalized.trackPath ?? null;
  const priority = normalized.priority ?? 'high';

  const cached = getCachedUpscaledCover(coverUrl, targetMinDim);
  if (cached !== undefined) {
    return cached;
  }

  const key = makeCacheKey(coverUrl);
  const inflight = inflightUpscales.get(key);
  if (inflight) {
    if (priority === 'high' && activeWorkerJob) {
      activeWorkerJob.priority = 'high';
    }
    return inflight;
  }

  const promise = (async () => {
    try {
      if (trackPath) {
        const diskCached = await getUpscaledCoverPath(trackPath);
        if (diskCached) {
          setBoundedUpscaleCache(key, { url: diskCached, isObjectUrl: false });
          return diskCached;
        }
      }

      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        setBoundedUpscaleCache(key, { url: coverUrl, isObjectUrl: false });
        return coverUrl;
      }

      const img = await loadCoverImage(coverUrl);
      const plan = computeUpscalePlan(
        img.naturalWidth,
        img.naturalHeight,
        targetMinDim,
      );

      if (!plan.shouldUpscale) {
        setBoundedUpscaleCache(key, { url: coverUrl, isObjectUrl: false });
        return coverUrl;
      }

      const outcome = await runWorkerNeuralSr(img, priority);
      if (outcome.status === 'cancelled') {
        return coverUrl;
      }

      if (outcome.status === 'done') {
        const neural = outcome.result;
        safeLog(
          'info',
          `[CoverUpscaler] Neural SR ${img.naturalWidth}x${img.naturalHeight} -> ${neural.width}x${neural.height} (${neural.provider}, ${neural.elapsedMs}ms)`,
        );

        if (trackPath) {
          const buffer = await neural.blob.arrayBuffer();
          const diskUrl = await saveUpscaledCover(
            trackPath,
            neural.ext,
            buffer,
          );
          if (diskUrl) {
            setBoundedUpscaleCache(key, { url: diskUrl, isObjectUrl: false });
            return diskUrl;
          }
        }

        if (typeof URL !== 'undefined') {
          const objectUrl = URL.createObjectURL(neural.blob);
          setBoundedUpscaleCache(key, { url: objectUrl, isObjectUrl: true });
          return objectUrl;
        }
      }

      // Fallback to instant WebGL2 FSR 1.0 if WebGPU worker is unavailable/timed out
      const fsrUrl = await runFsrPass(img, plan);
      if (fsrUrl) {
        safeLog(
          'info',
          `[CoverUpscaler] Used WebGL2 FSR 1.0 fallback for ${img.naturalWidth}x${img.naturalHeight}`,
        );
        setBoundedUpscaleCache(key, { url: fsrUrl, isObjectUrl: true });
        return fsrUrl;
      }

      setBoundedUpscaleCache(key, { url: coverUrl, isObjectUrl: false });
      return coverUrl;
    } catch {
      setBoundedUpscaleCache(key, { url: coverUrl, isObjectUrl: false });
      return coverUrl;
    } finally {
      inflightUpscales.delete(key);
    }
  })();

  inflightUpscales.set(key, promise);
  return promise;
}

/**
 * Optimistically resolves, upscales (if needed), persists, and pre-decodes a
 * track's cover art in the background so opening fullscreen or browsing is instant.
 */
export async function preloadTrackCover(
  trackPath: string,
  priority: 'high' | 'low' = 'low',
): Promise<string | null> {
  try {
    const coverUrl = await getCover(trackPath, 'stage');
    if (!coverUrl) {
      return null;
    }
    if (isAlreadyUpscaledCoverUrl(coverUrl)) {
      predecodeImage(coverUrl);
      return coverUrl;
    }
    const finalUrl = await upscaleCoverForStage(coverUrl, {
      trackPath,
      priority,
    });
    predecodeImage(finalUrl);
    return finalUrl;
  } catch {
    return null;
  }
}
