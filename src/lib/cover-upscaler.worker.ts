import {
  computeTileGrid,
  NEURAL_FIXED_TILE_DIM,
  NEURAL_MODEL_SCALE,
  NEURAL_TILE_PAD,
  NEURAL_TILE_SIZE,
} from './cover-upscaler-math';

export type WorkerRequest =
  | {
      type: 'run';
      jobId: number;
      srcW: number;
      srcH: number;
      rgbaBuffer: ArrayBuffer;
      modelUrl: string;
      ortBaseUrl: string;
    }
  | {
      type: 'cancel';
      jobId: number;
    };

export type WorkerResponse =
  | {
      type: 'log';
      level: 'info' | 'warn';
      message: string;
    }
  | {
      type: 'progress';
      jobId: number;
      tileIndex: number;
      totalTiles: number;
      tileMs: number;
    }
  | {
      type: 'done';
      jobId: number;
      outW: number;
      outH: number;
      rgbaBuffer: ArrayBuffer;
      provider: 'webgpu';
      elapsedMs: number;
    }
  | {
      type: 'error';
      jobId: number;
      reason: string;
      cancelled?: boolean;
    };

type OrtModule = typeof import('onnxruntime-web/webgpu');
type WebGpuSessionState = {
  ort: OrtModule;
  session: import('onnxruntime-web').InferenceSession;
  inputName: string;
  outputName: string;
};

type NavigatorWithGpu = Navigator & {
  gpu?: {
    requestAdapter?: () => Promise<unknown | null>;
  };
};

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
};

let sessionPromise: Promise<WebGpuSessionState | null> | null = null;
let cachedModelBytes: Uint8Array | null = null;
let cancelledJobId = -1;
let jobChain: Promise<void> = Promise.resolve();

function postLog(level: 'info' | 'warn', message: string): void {
  workerScope.postMessage({ type: 'log', level, message });
}

const MODEL_CACHE_NAME = 'vibe-off-sr-model-v1';

async function loadModelBytes(modelUrl: string): Promise<Uint8Array> {
  if (cachedModelBytes) {
    return cachedModelBytes;
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(modelUrl);
      if (cached && cached.ok) {
        const buffer = await cached.arrayBuffer();
        cachedModelBytes = new Uint8Array(buffer);
        return cachedModelBytes;
      }
      const response = await fetch(modelUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch neural SR model (${response.status})`);
      }
      void cache.put(modelUrl, response.clone()).catch(() => {});
      const buffer = await response.arrayBuffer();
      cachedModelBytes = new Uint8Array(buffer);
      return cachedModelBytes;
    } catch {
      // Fall through to plain fetch if Cache API is blocked in this origin
    }
  }

  const response = await fetch(modelUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch neural SR model (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  cachedModelBytes = new Uint8Array(buffer);
  return cachedModelBytes;
}

async function getOrCreateWebGpuSession(
  modelUrl: string,
  ortBaseUrl: string,
): Promise<WebGpuSessionState | null> {
  if (sessionPromise) {
    return sessionPromise;
  }

  sessionPromise = (async () => {
    const startMs = performance.now();
    try {
      const nav = (
        typeof navigator !== 'undefined' ? navigator : null
      ) as NavigatorWithGpu | null;
      if (!nav?.gpu?.requestAdapter) {
        postLog(
          'warn',
          '[CoverUpscaler] WebGPU unavailable in worker; falling back to FSR 1.0',
        );
        return null;
      }

      const adapter = await nav.gpu.requestAdapter();
      if (!adapter) {
        postLog(
          'warn',
          '[CoverUpscaler] No WebGPU adapter available; falling back to FSR 1.0',
        );
        return null;
      }

      const ort = await import('onnxruntime-web/webgpu');
      ort.env.wasm.wasmPaths = ortBaseUrl;
      ort.env.wasm.numThreads = 1;

      const modelBytes = await loadModelBytes(modelUrl);
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      });

      const inputName = session.inputNames[0] ?? 'input';
      const outputName = session.outputNames[0] ?? 'output';
      const initMs = Math.round(performance.now() - startMs);
      postLog(
        'info',
        `[CoverUpscaler] WebGPU ONNX session ready (${initMs}ms)`,
      );

      return { ort, session, inputName, outputName };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      postLog('warn', `[CoverUpscaler] WebGPU init failed: ${msg}`);
      sessionPromise = null;
      return null;
    }
  })();

  return sessionPromise;
}

async function processRunJob(
  req: Extract<WorkerRequest, { type: 'run' }>,
): Promise<void> {
  const { jobId, srcW, srcH, rgbaBuffer, modelUrl, ortBaseUrl } = req;
  if (cancelledJobId >= jobId) {
    workerScope.postMessage({
      type: 'error',
      jobId,
      reason: 'cancelled',
      cancelled: true,
    });
    return;
  }

  const startMs = performance.now();
  const state = await getOrCreateWebGpuSession(modelUrl, ortBaseUrl);
  if (cancelledJobId >= jobId) {
    workerScope.postMessage({
      type: 'error',
      jobId,
      reason: 'cancelled',
      cancelled: true,
    });
    return;
  }
  if (!state) {
    workerScope.postMessage({
      type: 'error',
      jobId,
      reason: 'WebGPU session unavailable',
    });
    return;
  }

  const tiles = computeTileGrid(srcW, srcH, NEURAL_TILE_SIZE, NEURAL_TILE_PAD);
  const inDim = NEURAL_FIXED_TILE_DIM;
  const planeSize = inDim * inDim;
  const tileOutDim = inDim * NEURAL_MODEL_SCALE;
  const outPlaneSize = tileOutDim * tileOutDim;
  const validOffset = NEURAL_TILE_PAD * NEURAL_MODEL_SCALE;

  postLog(
    'info',
    `[CoverUpscaler] Running WebGPU Neural SR on ${srcW}x${srcH} (${tiles.length} fixed ${inDim}x${inDim} tiles)`,
  );

  const srcData = new Uint8ClampedArray(rgbaBuffer);
  const outW = srcW * NEURAL_MODEL_SCALE;
  const outH = srcH * NEURAL_MODEL_SCALE;
  const stitched = new Uint8ClampedArray(outW * outH * 4);
  const { ort, session, inputName, outputName } = state;

  try {
    for (let idx = 0; idx < tiles.length; idx += 1) {
      const tile = tiles[idx];
      if (cancelledJobId >= jobId) {
        workerScope.postMessage({
          type: 'error',
          jobId,
          reason: 'cancelled',
          cancelled: true,
        });
        return;
      }

      const tileStartMs = performance.now();
      const inputData = new Float32Array(3 * planeSize);
      const originX = tile.x0 - NEURAL_TILE_PAD;
      const originY = tile.y0 - NEURAL_TILE_PAD;

      for (let ty = 0; ty < inDim; ty += 1) {
        const sy = Math.min(srcH - 1, Math.max(0, originY + ty));
        const srcRowOffset = sy * srcW * 4;
        const dstRowOffset = ty * inDim;
        for (let tx = 0; tx < inDim; tx += 1) {
          const sx = Math.min(srcW - 1, Math.max(0, originX + tx));
          const sIdx = srcRowOffset + sx * 4;
          const dIdx = dstRowOffset + tx;
          inputData[dIdx] = srcData[sIdx] / 255;
          inputData[planeSize + dIdx] = srcData[sIdx + 1] / 255;
          inputData[2 * planeSize + dIdx] = srcData[sIdx + 2] / 255;
        }
      }

      const inputTensor = new ort.Tensor('float32', inputData, [
        1,
        3,
        inDim,
        inDim,
      ]);
      let outputTensor: import('onnxruntime-web').Tensor | null = null;

      try {
        const results = await session.run({ [inputName]: inputTensor });
        const rawOut = results[outputName] ?? Object.values(results)[0];
        if (!rawOut) {
          workerScope.postMessage({
            type: 'error',
            jobId,
            reason: 'Empty ONNX output tensor',
          });
          return;
        }
        outputTensor = rawOut;
        const outData = (await outputTensor.getData(true)) as Float32Array;

        if (cancelledJobId >= jobId) {
          workerScope.postMessage({
            type: 'error',
            jobId,
            reason: 'cancelled',
            cancelled: true,
          });
          return;
        }

        const validW = (tile.x1 - tile.x0) * NEURAL_MODEL_SCALE;
        const validH = (tile.y1 - tile.y0) * NEURAL_MODEL_SCALE;
        const dstBaseX = tile.x0 * NEURAL_MODEL_SCALE;
        const dstBaseY = tile.y0 * NEURAL_MODEL_SCALE;

        for (let vy = 0; vy < validH; vy += 1) {
          const tileRow = (validOffset + vy) * tileOutDim;
          const outRow = (dstBaseY + vy) * outW;
          for (let vx = 0; vx < validW; vx += 1) {
            const tIdx = tileRow + (validOffset + vx);
            const oIdx = (outRow + (dstBaseX + vx)) * 4;
            const r = outData[tIdx];
            const g = outData[outPlaneSize + tIdx];
            const b = outData[2 * outPlaneSize + tIdx];
            stitched[oIdx] = r <= 0 ? 0 : r >= 1 ? 255 : Math.round(r * 255);
            stitched[oIdx + 1] =
              g <= 0 ? 0 : g >= 1 ? 255 : Math.round(g * 255);
            stitched[oIdx + 2] =
              b <= 0 ? 0 : b >= 1 ? 255 : Math.round(b * 255);
            stitched[oIdx + 3] = 255;
          }
        }
      } finally {
        inputTensor.dispose();
        outputTensor?.dispose();
      }

      const tileMs = Math.round(performance.now() - tileStartMs);
      if (idx === 0) {
        postLog(
          'info',
          `[CoverUpscaler] Tile 1/${tiles.length} compiled & finished in ${tileMs}ms`,
        );
      }
      workerScope.postMessage({
        type: 'progress',
        jobId,
        tileIndex: idx + 1,
        totalTiles: tiles.length,
        tileMs,
      });
    }

    const elapsedMs = Math.round(performance.now() - startMs);
    const outBuffer = stitched.buffer;
    workerScope.postMessage(
      {
        type: 'done',
        jobId,
        outW,
        outH,
        rgbaBuffer: outBuffer,
        provider: 'webgpu',
        elapsedMs,
      },
      [outBuffer],
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    postLog('warn', `[CoverUpscaler] Neural SR worker error: ${reason}`);
    workerScope.postMessage({
      type: 'error',
      jobId,
      reason,
    });
  }
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    if (msg.jobId > cancelledJobId) {
      cancelledJobId = msg.jobId;
    }
    return;
  }

  jobChain = jobChain.then(
    () => processRunJob(msg),
    () => processRunJob(msg),
  );
};
