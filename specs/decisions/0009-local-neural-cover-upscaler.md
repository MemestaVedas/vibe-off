# ADR-0009 — Local Neural Cover Upscaler (RealESRGAN-AnimeVideo-v3)

Date: 2026-12-14 · Status: accepted

## Context

WebGL2 FSR 1.0 edge-adaptive sharpening improves scaling math on low-resolution
album art (`300–800 px`) in Fullscreen Vocal Stage, but cannot reconstruct lost
linework or clean up JPEG compression artifacts when stretched to 1080p+.

## Decision

1. Bundle the ~2.4 MB `RealESR-AnimeVideo-v3_x4.onnx` model in `public/models/`
   and run tiled local inference via `onnxruntime-web` (WebGPU on Windows
   WebView2 with single-threaded WASM fallback), keeping WebGL2 FSR 1.0 as a
   fallback if ONNX Runtime fails.
2. Cache upscaled covers persistently in the app-local `<cache_dir>/covers/`
   folder via `cover` plugin commands (`get_upscaled_cover`,
   `save_upscaled_cover`) so each cover is upscaled at most once and music
   folders are never touched.
3. Permit `'wasm-unsafe-eval'` and `blob:` in `tauri.conf.json` CSP so WebGPU
   and WASM execution work inside Tauri v2.

## Consequences

- Adds `onnxruntime-web` and a 2.4 MB bundled `.onnx` model asset.
- All inference stays 100% local on the user's GPU/CPU with zero network calls.
