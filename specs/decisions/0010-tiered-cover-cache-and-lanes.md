# ADR-0010 — Tiered Content-Addressed Cover Cache and Bounded Concurrency Lanes

Date: 2026-12-14 · Status: accepted

## Context

Per-track raw cover files, a single-mutex SQLite connection, unvirtualized
collection grids, and unbounded work cause 15x album cache misses, slow sidebar
switching, and main-thread stalls on multi-thousand-track libraries.

## Decision

1. Add pure-Rust `image` (`default-features = false`, features
   `["jpeg", "png", "bmp", "gif", "webp"]`) for Rust-side 256x256 JPEG
   thumbnail generation and 48x48 OKLCH M3 seed extraction with zero C/C++
   build dependencies.
2. Add SQLite migration `08_cover_cache_index.sql` storing
   `(track_path, file_size, mtime) -> art_hash` (with negative-cache support)
   and `cover_art_meta(art_hash, width, height, seed_hex)`.
3. Organize work into four bounded lanes: UI/Render thread (virtualized grids,
   gated overlays), SQLite `SqlitePool` lane, bounded Rust cover pool plus
   hibernating WebGPU worker lane, and background LRU pruner plus debounced
   prefetch lane.

## Consequences

- Content-addressed `thumb/`, `raw/`, and `sr_v1/` cover tiers eliminate album
  duplication and allow instant grid scrolling.
- Concurrent SQLite reads no longer block behind library scans or session writes.
