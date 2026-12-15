# F11 — Vocal stage and cast

Status: `in-progress` · Milestone M7 · Owner: frontend + Rust
Related: [F03](F03-playback.md), [F08](F08-lyrics.md), [ADR-0007](../decisions/0007-vocal-stage-companion-worker.md), [ADR-0011](../decisions/0011-lyrics-romaji-translation-and-song-dna.md), [Idol Spec](../../docs/idol-song-support-spec.md).

## Problem

Multi-singer and idol tracks hide who is singing each line and treat groups as flat artist strings. Listeners cannot view live singer highlights in fullscreen, jump from a performer to their solo and group songs, or explore member and unit connections without heavy runtime cost.

## Scope

In: Single flat `.pack.json` (`schemaVersion: 1`, zero code/lyrics/official art) compiled into SQLite + FTS5 + category-split `graph_edges`, separate `voiceActor` credits, Work vs. Version split, `{ memberId, joined, left }` memberships (plus dual K-ON! units), 4-tier track binding, compact `.cast.json` (`v: 1` tuples flattened on load into non-overlapping `sliceIndex` slices, `offsetMs`, `.ttml`/Enhanced `.lrc` import), Bake-Once Vocal Stage + Tap-to-Tag (`1`-`9`/`0`/`-`/`=`/`A`/`Shift`), Oshi mode, track-level `base_pack_crc32` override conflict badge, and two-lane queue + sandboxed CLI agent bridge.

Out: Bundled audio ML runtimes in core app, cloud uploads, 60 fps rAF polling, live `backdrop-filter` over animating glows, syllable-level karaoke.

## Requirements

- R-01 Compile flat `.pack.json` into SQLite (`members`, `units`, `unit_memberships`, `works`, `versions`, `cast_entities_fts`, `graph_edges`, `graph_edge_works`, `user_overrides`); auto-upsert stub `franchise` parents, resolve multi-pack ID collisions via `pack_priority`, and auto-derive WCAG `>= 4.5:1` OKLCH `onDark`/`onLight` colours on import.
- R-02 Keep `voiceActor` separate from character `aliases`, separate Work (`originalVersionId` for graph) from Version, and prefer explicit credits over `{ joined, left }` date fallback.
- R-03 Bind tracks via 4-tier waterfall: embedded IDs -> FLAC `STREAMINFO` MD5 / `audioPayloadSize` + frame hash (excluding tag containers) -> Navidrome plural tags + LRCLIB duration (`+-2000 ms`) -> lazy `fpcalc` fallback.
- R-04 Parse/export compact `.cast.json` (`v: 1` `[startMs, endMs, memberIndices, role]` with `-1`=All, `0`=lead, `1`=bg, per-track `offsetMs`) plus `.ttml`/Enhanced `.lrc`; flatten overlapping segments on load into sorted non-overlapping `[startMs, endMs, leadIndices[], bgIndices[]]` slices.
- R-05 Render Fullscreen Stage "Bake Once, Render Cheap": edge-to-edge album cover beneath an offscreen-blurred cover mist and `--md-sys-color-primary` hemisphere/dome veil (low at edges, peaking in the center) with `--md-sys-color-on-primary` high-contrast typography/controls, centered hero transport that compresses seamlessly onto the left half while feathering into solid `--md-sys-color-primary` on the right when Lyrics or Queue is opened, GPU `transform`/`opacity` animations only, single `sliceIndex` pointer sync, flattened `leadIndices[]` gradient seek bar, Tap-to-Tag (`1`-`9`/`0`/`-`/`=` indices `0`-`11`, `A`=All, `Shift`=bg), and Oshi mode.
- R-06 Clicking a member opens their profile (solo/unit/group tracks); native SVG Song DNA graph renders in the Artist tab (`SongDnaGraph`) with Love Live! (`μ's`, `Aqours`, `Liella!`), BanG Dream!, and K-On! (`Ho-kago Tea Time` in `k-on`) starter packs, pack removal (`delete_pack`), cross-album duplicate consolidation by `songId`, member hover solo playback, conditional Voice Actor node (only when >= 1 local VA tracks exist; otherwise inline `Character (CV: VA)`), and cached MusicBrainz fallback (`song_dna_mb_cache`).
- R-07 Trust order `user > wiki > ai`; store track-level `.cast.json` overrides with a single 32-bit `base_pack_crc32` hash and surface a non-blocking inline conflict badge with 1-click "Reset to pack default".
- R-08 Two-lane background queue (`concurrency = 1`, JIT + low-priority idle trickle, `ETag` HTTP cache, 30-day `nextRetryAt`) sources MusicBrainz/LRCLIB/Fandom and pipes stripped lyrics via `stdin` to a sandboxed, tools-disabled external CLI agent (`45-60 s` timeout, bounds-checked `stdout` `.cast.json`, `0 MB` idle RAM).

## Acceptance criteria

- AC-01 Import flat `.pack.json`; FTS5 matches aliases, stub franchise roots upsert cleanly, `graph_edges` precomputes split `(w_group, w_subunit, w_duet)` weights once per work, and SQLite returns OKLCH contrast-safe colours.
- AC-02 Play a track with overlapping `lead`/`bg` segments and `offsetMs` shift; flattened `sliceIndex` sync, `leadIndices[]` seek-bar gradient, and Oshi jumps run without rAF polling.
- AC-03 Override or split a track via Tap-to-Tag; updating the pack never clobbers the track-level override and shows the inline conflict badge only when `base_pack_crc32` changed.
- AC-04 Run JIT/idle queue on a lyric page; tools-disabled CLI agent obeys timeout/bounds checks, emits valid lyric-free `.cast.json` (or falls back to Tap-to-Tag), and exits immediately.

## Technical notes

Full schemas and pipeline details live in [idol-song-support-spec.md](../../docs/idol-song-support-spec.md). Prototype starts in frontend (`src/lib/vocal-stage.ts`, `VocalStageOverlay.tsx`, `VocalStageEditor.tsx`, `localStorage`) before M7 SQLite migration, `plugins/cast.rs`, and `bridge-cast.ts`.

## Tasks

See [TASKLIST](../TASKLIST.md): `T-701`–`T-708`.

## Open questions

- Default CLI agent `stdin`/`stdout` adapter timeout and retry policy. Default: `45 s` timeout, `30 d` `nextRetryAt` on unresolvable tracks.
