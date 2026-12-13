# Idol Song Support & Vocal Stage — Detailed Specification

Status: `active` · Portable Pack Schema `v1` · Targets: `VIBE-ON` & `vibe-off`

---

## 1. Overview & Goals

In idol and multi-vocalist tracks (for example, Liella!'s _Mirai wa Kaze no You ni_), standard audio metadata flattens an entire ensemble into one artist string. Listeners cannot tell who is singing each line, jump to an individual performer's solo and group discography, or explore how units and members connect.

This specification defines a lightweight, low-RAM, low-CPU/GPU architecture: **flat JSON packs for distribution, compiled SQLite + FTS5 for runtime, compact indexed `.cast.json` tuples for timings, a zero-CPU 4-tier track matcher, an ephemeral CLI agent bridge, and a "Bake Once, Render Cheap" stage UI.**

### Non-Negotiable Core Principles

- **Progressive enhancement:** Unknown songs and unconfigured libraries play like normal tracks with zero extra setup.
- **Portable, data-only packs:** Franchise packs (Love Live! first, BanG Dream! and K-ON! later) are plain JSON (`schemaVersion: 1`) with **zero executable code**.
- **Copyright-safe sharing:** Official icons and copyrighted lyrics stay out of shareable packs and `.cast.json` sidecars. Local users can attach their own artwork; shareable files carry metadata, canonical colors, credits, and millisecond timing tuples without lyric text.
- **User-first trust order:** `User fixes > Wiki / Pack data > AI guesses`. Pack updates never overwrite manual user edits.

---

## 2. Storage & Runtime Engine (JSON for Sharing, SQLite for Runtime)

### 2.1 Single Flat `.pack.json` Distribution Format

Instead of multi-directory trees (`members/*.json`, `units/*.json`, `works/*.json`), each shareable pack is a **single flat `.pack.json` file** containing `members`, `units`, `works`, and `versions` arrays. This eliminates recursive file I/O on share/import while staying human-editable.

### 2.2 Compiled Local SQLite Runtime

On pack import, `VIBE-ON` / `vibe-off` compiles `.pack.json` into local SQLite tables—never keeping whole packs resident in JavaScript or Rust heap memory:

- **FTS5 Alias Index (`cast_entities_fts`):** Virtual FTS5 table over entity names and character `aliases` (Japanese, romaji, and formatting variants) for sub-millisecond matching across all installed packs.
- **SQL Dated-Membership Resolution:** Membership intervals (`joined`, `left`) live on `unit_memberships` in SQLite and resolve via SQL:
  ```sql
  WHERE unit_id = ?
    AND joined <= ?release_date
    AND (left IS NULL OR left >= ?release_date)
  ```
- **Materialized Split `graph_edges` & `graph_edge_works` Tables:** Precomputes pairwise connection weights $\Delta w = 1 / (n - 1)$ per Work (using `originalVersionId` credits only) on **pack import or library scan**—storing category-split weights `(member_a, member_b, w_group, w_subunit, w_duet)` in `graph_edges` plus a `graph_edge_works(member_a, member_b, work_id, category)` join table so toggling Group/Sub-unit/Duet filters and tapping edges for shared songs run instantly without rescanning works.
- **Franchise Roots & Multi-Pack Precedence:** When a pack's `units[]` references a `parentId` not declared in the pack, the SQLite compiler auto-upserts a stub `kind: "franchise"` parent row (`parent_id = NULL`) so foreign keys never fail. When multiple installed packs define the same entity `id`, an explicit `pack_priority` order determines precedence (`User overrides > highest pack_priority`), with a non-blocking warning surfaced in pack settings.
- **Standard External IDs:** Members, Units, Works, and Versions accept optional `mbid` (MusicBrainz UUID) and `isrc` fields for zero-ambiguity matching.
- **OKLCH Contrast Derivation on Import:** Packs only need to author `colors.canonical`. During import into SQLite, the compiler auto-derives `colors.onDark` and `colors.onLight` in OKLCH guarded to WCAG `>= 4.5:1` (fixing dark colors like Ren's `#0100A0` on dark surfaces and bright pastels like Keke's `#A0FFF6` or Sumire's `#74F467` on light surfaces), while honoring explicit `onDark`/`onLight` author overrides when provided.

### 2.3 Domain Rules Preserved

- **Fixed IDs + Aliases:** Every franchise, unit, member, work, and version keeps a stable slug ID (e.g., `ll-kanon`, `ll-liella`). Ambiguous local artist matches ask once and save the chosen mapping as a local alias.
- **Separate `voiceActor` Object:** Voice actor credits (`id`, `name`, `aliases`, optional `mbid`) live in `voiceActor` and are **never** mixed into character `aliases`, preventing cross-franchise or VA-solo miscredits. Match VA credits only when franchise/album context also matches.
- **Work vs. Version Split:** A **Work** (`workId`) represents the song itself and drives graph counts via `originalVersionId`. A **Version** (`versionId`) represents one recording (Original 5-member mix, Kanon solo, unit cut, remix, live) with its own cast and vocal timings.
- **Unified `Unit` Model + K-ON! Dual Units:** Units use `kind: "franchise" | "group" | "subunit" | "collab"` and nullable `parentId`. _Ho-kago Tea Time_ and _Sakurakou K-ON Bu_ remain **two separate units** sharing `memberId`s to preserve release credits accurately.
- **Explicit Credits Beat Date Guessing:** Explicit `version.memberIds` always win; `{ memberId, joined, left }` date expansion is a fallback only when a song lacks explicit credits.

### 2.4 Flat `.pack.json` Example (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "packId": "lovelive-superstar-starter",
  "name": "Love Live! Superstar!! Pack",
  "version": "1.1.0",
  "franchiseId": "love-live",
  "attribution": [
    "Structured credits via MusicBrainz; colors via Love Live! Wiki (CC-BY-SA)"
  ],
  "containsLyrics": false,
  "containsOfficialArt": false,
  "members": [
    {
      "id": "ll-kanon",
      "mbid": "00000000-0000-0000-0000-000000000001",
      "franchiseId": "love-live",
      "name": "Shibuya Kanon",
      "displayName": "Kanon",
      "aliases": ["澁谷かのん", "Kanon Shibuya"],
      "voiceActor": {
        "id": "va-date-sayuri",
        "mbid": "00000000-0000-0000-0000-000000000101",
        "name": "Date Sayuri",
        "aliases": ["伊達さゆり", "Sayuri Date"]
      },
      "colors": { "canonical": "#FF7E24" }
    },
    {
      "id": "ll-ren",
      "franchiseId": "love-live",
      "name": "Hazuki Ren",
      "displayName": "Ren",
      "aliases": ["葉月恋", "Ren Hazuki"],
      "voiceActor": {
        "id": "va-aoyama-nagisa",
        "name": "Aoyama Nagisa",
        "aliases": ["青山なぎさ", "Nagisa Aoyama"]
      },
      "colors": {
        "canonical": "#0100A0",
        "onDark": "#7D8BFF"
      }
    }
  ],
  "units": [
    {
      "id": "ll-liella",
      "mbid": "00000000-0000-0000-0000-000000000201",
      "kind": "group",
      "parentId": "love-live",
      "name": "Liella!",
      "aliases": ["リエラ"],
      "memberships": [
        { "memberId": "ll-kanon", "joined": "2020-12-14", "left": null },
        { "memberId": "ll-keke", "joined": "2020-12-14", "left": null },
        { "memberId": "ll-chisato", "joined": "2020-12-14", "left": null },
        { "memberId": "ll-sumire", "joined": "2020-12-14", "left": null },
        { "memberId": "ll-ren", "joined": "2020-12-14", "left": null },
        { "memberId": "ll-kinako", "joined": "2022-04-28", "left": null },
        { "memberId": "ll-mei", "joined": "2022-04-28", "left": null },
        { "memberId": "ll-shiki", "joined": "2022-04-28", "left": null },
        { "memberId": "ll-natsumi", "joined": "2022-04-28", "left": null },
        { "memberId": "ll-wien", "joined": "2023-04-28", "left": null },
        { "memberId": "ll-tomari", "joined": "2023-04-28", "left": null }
      ]
    },
    {
      "id": "ll-catchu",
      "kind": "subunit",
      "parentId": "ll-liella",
      "name": "CatChu!",
      "aliases": [],
      "colors": { "canonical": "#FF6F61" },
      "memberships": [
        { "memberId": "ll-kanon", "joined": "2023-04-28", "left": null },
        { "memberId": "ll-sumire", "joined": "2023-04-28", "left": null },
        { "memberId": "ll-mei", "joined": "2023-04-28", "left": null }
      ]
    },
    {
      "id": "kon-htt",
      "kind": "group",
      "parentId": "k-on",
      "name": "Ho-kago Tea Time",
      "aliases": ["放課後ティータイム", "HTT"],
      "memberships": [
        { "memberId": "kon-yui", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-mio", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-ritsu", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-tsumugi", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-azusa", "joined": "2009-06-05", "left": null }
      ]
    },
    {
      "id": "kon-bu",
      "kind": "group",
      "parentId": "k-on",
      "name": "Sakurakou K-ON Bu",
      "aliases": ["桜高軽音部"],
      "memberships": [
        { "memberId": "kon-yui", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-mio", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-ritsu", "joined": "2009-04-03", "left": null },
        { "memberId": "kon-tsumugi", "joined": "2009-04-03", "left": null }
      ]
    }
  ],
  "works": [
    {
      "id": "ll-mirai-wa-kaze-no-you-ni",
      "mbid": "00000000-0000-0000-0000-000000000301",
      "franchiseId": "love-live",
      "title": "Mirai wa Kaze no You ni",
      "aliases": ["未来は風のように"],
      "originalVersionId": "ll-mirai-wa-kaze-no-you-ni--orig-5"
    }
  ],
  "versions": [
    {
      "id": "ll-mirai-wa-kaze-no-you-ni--orig-5",
      "workId": "ll-mirai-wa-kaze-no-you-ni",
      "mbid": "00000000-0000-0000-0000-000000000401",
      "isrc": "JPLAY2100001",
      "kind": "original",
      "unitId": "ll-liella",
      "creditKind": "group",
      "memberIds": ["ll-kanon", "ll-keke", "ll-chisato", "ll-sumire", "ll-ren"],
      "releaseDate": "2021-08-04"
    },
    {
      "id": "ll-mirai-wa-kaze-no-you-ni--kanon-solo",
      "workId": "ll-mirai-wa-kaze-no-you-ni",
      "kind": "solo",
      "unitId": null,
      "creditKind": "solo",
      "memberIds": ["ll-kanon"],
      "releaseDate": "2022-03-02"
    }
  ]
}
```

---

## 3. Compact, Standards-Aligned `.cast.json` (`v: 1`)

To minimize file size and JSON parse overhead, `.cast.json` uses a cast header plus compact indexed tuples (inspired by Apple Music TTML `ttm:agent` and `x-bg`):

- **Header:** `v: 1`, `versionId`, `expectedDurationMs`, `durationToleranceMs`, `source` (`"user" | "wiki" | "cli-ai"`), `cast: string[]` (ordered `memberIds`), and optional `songParts` (`[startMs, endMs, label]`).
- **Tuple format:** `[startMs, endMs, memberIndices, role]`
  - `memberIndices`: integer indices into `cast[]` (`[-1]` denotes `ALL` unison).
  - `role`: `0` = `lead` (main vocals), `1` = `bg` (backing vocals, harmonies, ad-libs).
  - **Overlapping segments** are explicitly valid so a lead vocalist (`role: 0`) and backing vocalists (`role: 1`) can highlight simultaneously without inventing split dummy lines. On track load, the runtime flattens `segments` once into a sorted, non-overlapping **state-timeline array** `[startMs, endMs, leadIndices[], bgIndices[]]` (`< 0.2 ms` for 200 segments) so playback sync never drops an active `lead` singer when a `bg` vocal overlaps.
- **Zero lyric text:** Shareable `.cast.json` files store timestamps and cast indices only.
- **Per-Track `offsetMs`:** Stored in the local track binding table (default `0`). Shifts playback alignment (`effectiveMs = playbackMs - offsetMs`) across different CD/digital rips with leading-silence drift without duplicating `.cast.json`.
- **Native `.ttml` & Enhanced `.lrc` Import:** When a local track already has Apple Music `.ttml` (`ttm:agent` / `ttm:role="x-bg"`) or Enhanced `.lrc` (`v1:`, `v2:`, `bg:`) beside it, native parsers map voice tags directly to `cast[]` and `role` without network or AI calls.

### Compact `.cast.json` Example

```json
{
  "v": 1,
  "versionId": "ll-mirai-wa-kaze-no-you-ni--orig-5",
  "expectedDurationMs": 247000,
  "durationToleranceMs": 2000,
  "source": "wiki",
  "cast": ["ll-kanon", "ll-keke", "ll-chisato", "ll-sumire", "ll-ren"],
  "songParts": [
    [12400, 42000, "Verse 1"],
    [42000, 68500, "Chorus"]
  ],
  "segments": [
    [12400, 16800, [0], 0],
    [16800, 21200, [1, 2], 0],
    [18500, 21200, [0, 3], 1],
    [42000, 50500, [-1], 0]
  ]
}
```

---

## 4. Zero-CPU 4-Tier Audio & Track Binding Waterfall

Blanket acoustic fingerprinting during scans is replaced by a zero-decode-first waterfall:

1. **Tier 1 — Embedded Standard IDs (`0 ms`):** Check `MUSICBRAINZ_RECORDINGID`, `ISRC`, or `ACOUSTID_ID` tags first. Exact hit links directly to `versionId`.
2. **Tier 2 — Zero-Decode Stream Identity (`< 1 ms`):**
   - **FLAC:** Read the built-in 16-byte `STREAMINFO` audio MD5 directly from file headers (survives ID3/Vorbis tag edits!).
   - **MP3 / AAC / Opus:** Hash `audioPayloadSize` (exact byte length of audio frames excluding ID3v2/ID3v1/APEv2/MP4 metadata containers) + `first 64KB + last 64KB` of audio frames so re-tagging or embedding cover art never breaks track bindings.
3. **Tier 3 — Navidrome-Style Tags + LRCLIB Duration Match:** Prefer plural multi-valued tags (`ARTISTS`, `ALBUMARTISTS`) before splitting singular `ARTIST` strings; preserve `ArtistSplitExceptions` (e.g., `μ's`, `A-RISE`, `25時、ナイトコードで。`); match normalized `(title, artist, album)` against FTS5 guarded by `expectedDurationMs` (`±2000 ms`).
4. **Tier 4 — Lazy AcoustID (`fpcalc`) Fallback:** Executed only in the background for untagged or colliding tracks—never during full library scans.

---

## 5. Two-Lane Native Background Queue & Ephemeral CLI Agent Bridge

Audio ML diarization (Demucs / VoicePalette) is **removed from the core architecture**. Any audio-based diarization lives strictly as an optional, out-of-tree external plugin that simply drops valid `.cast.json` files into the sidecar directory.

### 5.1 Two-Lane Native Background Queue (`concurrency = 1`)

- **Lane 1 (JIT — Now Playing / Up Next):** Resolves the currently playing or next-queued track immediately and hot-swaps `.cast.json` into the active Vocal Stage as soon as it lands.
- **Lane 2 (Idle Trickle):** Processes unresolved library tracks slowly at low OS priority (`nice` / background I/O, AC-power aware, capped at 1 track every 15–30 seconds).
- **HTTP Caching & Cooldowns:** External metadata requests use disk-cached HTTP (`ETag` / `If-None-Match`). Non-idol or instrumental tracks that fail resolution record a `nextRetryAt` cooldown (default **30 days**) so background workers never spin repeatedly on unresolvable files.

### 5.2 Data Sourcing & Ephemeral CLI Agent Parsing Pipeline

- **Structured Credits:** **MusicBrainz REST API** (`/ws/2/...&fmt=json`) is the primary source for Works, Versions, Credits, and Dated Memberships.
- **Colors & Color-Coded Lyrics:** **Fandom Wikis** are queried only for canonical member hex colors and color-coded lyric pages.
- **Synced Timestamps:** Local embedded / `.lrc` files first, falling back to **LRCLIB API** (`/api/get` by track, artist, album, duration).
- **Ephemeral CLI Agent Alignment:** For tracks missing `.cast.json`:
  1. Native background code strips navigation/HTML boilerplate from the fetched color-coded lyric page.
  2. Pipes `[cast[] + .lrc timestamps + stripped color-coded text]` via `stdin` to a user-configured external CLI agent (for example, `gemini`, `claude`, or a local `ollama` wrapper) invoked in **strict non-agentic, tools-disabled mode** (no filesystem, shell, or network access; empty working directory) to block indirect prompt injection from publicly editable wiki pages.
  3. Enforces a hard process timeout (`45–60 s`, kill on timeout), strips optional code fences from `stdout`, and validates strict JSON schema + bounds-checks every `memberIndices` entry against `cast.length` plus `expectedDurationMs` (automatically falling back to Tap-to-Tag on validation failure).
  4. Saves `.cast.json`, immediately discards raw fetched lyrics from memory, and lets the CLI process exit (`0 MB` idle RAM).
- **In-App Tap-to-Tag Editor:** Lightweight keyboard-driven editor mapping `1`–`9`, `0`, `-`, `=` to cast indices `0`–`11` (supporting 11-member Liella! and 12-member casts), `A` to `ALL`, `Shift + key` to toggle `bg` (`role: 1`), plus `offsetMs` nudge controls for manual authoring or tracks lacking wiki pages.

---

## 6. Lightweight Override & Conflict Resolution

- **Immutable Pack Truth + Track-Level Override:** Imported pack `.cast.json` timelines stay immutable in SQLite. When a user edits a track in Tap-to-Tag, the app stores a **track-level local `.cast.json` override** paired with a single 32-bit `base_pack_crc32` hash of the upstream pack `.cast.json` it was forked from (covering both `memberIndices` and `role`, and cleanly supporting line splits, additions, and deletions).
- **Non-Blocking Inline Conflict UI:** When a pack update changes the upstream pack `.cast.json`'s 32-bit `base_pack_crc32` for an overridden track, show a non-blocking inline conflict badge on the track/editor (never a blocking modal) with a 1-click **"Reset to pack default"** action.

---

## 7. Low-CPU / Low-GPU UI Rendering ("Bake Once, Render Cheap")

- **Pre-Baked Frosted Member Capsule:** On track load, downsample and blur album art **once** into a `64×64` or `128×128` offscreen texture and composite it behind the capsule. Ban live `backdrop-filter: blur()` over animating singer glows; animate only GPU-composited `transform` and `opacity` (with `prefers-reduced-motion` support). Active singers highlight while inactive singers dim; sub-unit pills appear contextually in the header and on sub-unit lyric lines (never permanently under every member icon).
- **Baked Colored Seek Bar:** Compile the flattened state-timeline's `leadIndices[]` slices once on track load into a single CSS `linear-gradient()` or `<canvas>` texture—do not mount per-segment DOM nodes and eliminate overlap glitches.
- **Oshi Mode:** Pin one favorite member to jump (`Previous Oshi Line` / `Next Oshi Line`) directly between their segments, with optional seek-bar emphasis.
- **Event-Driven Sync:** Track a single `sliceIndex` pointer over the flattened non-overlapping state-timeline (`[startMs, endMs, leadIndices[], bgIndices[]]`), updated on `timeupdate` and/or a single scheduled timeout for `nextSliceStartMs - currentMs`—ban 60 fps `requestAnimationFrame` polling for singer highlights.
- **Cached Connection Graph Layout:** Materialize category-split `graph_edges` (`w_group`, `w_subunit`, `w_duet`, each $\Delta w = 1 / (n - 1)$ per work using `originalVersionId` credits only, solos add `0`) + `graph_edge_works`, and run the force-directed simulation to convergence once in a background worker on pack/library change. Cache `(x, y)` node coordinates in SQLite so panning, tapping edges for shared songs, and toggling **Group / Sub-unit / Duet** filters consume near-zero steady-state CPU.

---

## 8. Milestones & Open Questions

### Milestones

- **M1:** Flat Liella! starter `.pack.json` + SQLite/FTS5 compiler + 4-tier track matcher + compact `.cast.json` (with `role` & `offsetMs`) + pre-baked Vocal Stage UI + Tap-to-Tag editor.
- **M2:** Precomputed SQLite Connection Graph with cached `(x, y)` layout + Group/Sub-unit/Duet toggles, baked gradient seek bar, Oshi Mode, CRC32 inline conflict badge, and native `.ttml` / Enhanced `.lrc` import.
- **M3:** Two-lane JIT/idle background queue + MusicBrainz/LRCLIB fetchers + ephemeral CLI Agent `stdin`/`stdout` alignment bridge.

### Open / Unverified Items

- Exact CLI agent adapter contract (`stdin` prompt payload, `stdout` strict JSON schema validation, timeout/retry limits across `gemini` / `claude` / `ollama`).
- MusicBrainz vs. Fandom coverage check across Love Live! (Liella!, Aqours, Nijigasaki, μ's), BanG Dream!, and K-ON! (specifically sub-unit credits, dated membership completeness, and `STREAMINFO`/tag accuracy on real user libraries).
- Exact `love-live-color-coded-lyrics.fandom.com` page boilerplate patterns and hex palette audit for all 11 Liella! members (`onDark` / `onLight` overrides vs. OKLCH auto-derivation).
