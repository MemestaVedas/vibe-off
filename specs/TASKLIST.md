# Master Tasklist

One line per task. Tick a box only when its check passed.
Spec for each block: `features/Fnn-*.md`. Order: `roadmap.md`.

Legend: `[x]` done · `[ ]` open · `[~]` in progress · `[!]` blocked

---

## M0 — Foundation (done)

- [x] T-000 Windows-only build target and CI
- [x] T-001 Custom frameless title bar (drag, minimise, maximise, close)
- [x] T-002 App menu as popup on the title bar
- [x] T-003 3-column shell: sidebar, header, now-playing panel
- [x] T-004 M3 token palette and light theme
- [ ] T-005 Stop the window-state plugin from restoring a native frame
      (fix: exclude `StateFlags::DECORATIONS`) — `[!]` see Blockers

## M1 — Library truth (F01, F02)

### F01 Folder scan, SQLite library, search

- [x] T-101 Recursive folder scan
- [x] T-102 Incremental rescan by mtime and size
- [x] T-103 SQLite library with one row per track
- [x] T-104 FTS5 index over title, artist, album
- [x] T-105 Search route ranked by relevance
- [~] T-106 Scan progress with a cancel button
- [ ] T-107 Watch folders and rescan on change
- [~] T-108 Songs table: number, cover, quality badge, title, artist, album,
  duration (`ui/library-views.md`)
- [x] T-109 Albums, Artists and Folders browse grids
- [x] T-110 Sidebar counts per library section

### F02 Metadata

- [x] T-121 Title, artists, album, album artist, genres, year
- [x] T-122 Disc number, track number, disc total, track total
- [x] T-123 Duration
- [x] T-124 Sample rate, bit depth, bitrate
- [x] T-125 Format label ("FLAC · 24-bit / 48.0 kHz")
- [x] T-126 Lossless and hi-res flags
- [x] T-127 ISRC
- [x] T-128 Embedded lyrics capture
- [x] T-129 Cover cache path, stored per album (app-local cache dir)
- [ ] T-130 Column set for the new fields in the track list

## M2 — Playback core (F03)

- [x] T-201 Play, pause, stop, next, previous
- [x] T-202 Queue with origin tracking
- [x] T-203 Shuffle and repeat (off, all, one)
- [x] T-204 Volume, mute, seek
- [x] T-205 Playback rate
- [ ] T-206 Gapless playback (preload next track)
- [ ] T-207 Crossfade with a 0-12 s setting
- [ ] T-208 AutoMix: tempo and key aware transition
- [x] T-209 Restore queue and position on start
- [~] T-210 Now-playing panel: art, title, artist, album, format badge

## M3 — Sound (F04, F05)

### F04 Audio quality

- [ ] T-301 Output device picker
- [ ] T-302 Exclusive mode (WASAPI) where the device allows it
- [ ] T-303 10-band EQ with preamp
- [ ] T-304 EQ presets, save and rename
- [ ] T-305 ReplayGain: off, track, album
- [ ] T-306 ReplayGain preamp and peak limit
- [ ] T-307 Loudness scan with progress and a result column

### F05 Covers and palette

- [x] T-321 Read embedded cover art
- [x] T-322 Cover thumbnails and placeholder
- [ ] T-323 Album cover resolution order: embedded, folder image, cache
- [ ] T-324 Extract M3 Expressive scheme + hue-shifted Energy palette per cover
- [x] T-325 Apply whole-UI M3 cover tokens & aura, with contrast guard
- [x] T-326 Fallback palette when extraction fails

## M4 — Collections (F06)

- [x] T-401 Playlists with create, rename, delete
- [x] T-402 Drag tracks into a playlist
- [x] T-403 M3U import
- [x] T-404 Favourites with a heart toggle
- [ ] T-405 5-star rating in the row and the now-playing panel
- [ ] T-406 Favourites and rating filters
- [ ] T-407 Smart playlists: rule builder (field, operator, value)
- [ ] T-408 Smart playlist live preview and save
- [ ] T-409 M3U8 and relative path support
- [ ] T-410 Export a playlist to M3U8
- [x] T-411 Liked page: header, play, shuffle, empty state

## M5 — Insight (F07, F08)

### F07 Listening analytics

- [ ] T-501 Play count and last played per track
- [ ] T-502 Listen segments (start, end, seconds heard)
- [ ] T-503 Total listen time per track, artist, album, day
- [ ] T-504 Stats page: top tracks, top artists, hours, streak
- [ ] T-505 History list with a jump-to-track action
- [ ] T-506 "New for you" and "Because you listen to" mixes

### F08 Lyrics

- [x] T-521 Show embedded lyrics
- [x] T-522 Read a sidecar `.lrc` / `.elrc` / `.ttml` file
- [x] T-523 Fetch lyrics from LRCLIB (plus NetEase & opt-in Fandom with SQLite LRU cache)
- [x] T-524 Synced lyrics highlight with playback (binary search, word sync, romaji/translation)
- [x] T-525 Edit and save lyrics (plus manual romaji corrections)
- [x] T-526 Lyrics pane in the now-playing panel (plus preloader & playlist batch cache)

## M6 — Desktop finish (F09, F10)

### F09 Settings and backup

- [x] T-601 Settings routes: audio, library, UI, about
- [ ] T-602 Backup to a single archive file
- [ ] T-603 Auto backup on a schedule, keep the last N
- [ ] T-604 Restore from a backup with a confirm step
- [x] T-605 Sleep blocker toggle

### F10 Windows shell

- [x] T-621 Custom title bar with menu
- [x] T-622 In-app keyboard shortcuts
- [ ] T-623 Mini player window
- [ ] T-624 Tray icon with play, next, previous, show
- [ ] T-625 Sleep timer (15, 30, 60 min, end of track)
- [ ] T-626 Global hotkeys, user editable
- [ ] T-627 Taskbar thumbnail buttons (play, next)

## M7 — Vocal stage & cast (F11)

- [x] T-701 SQLite cast/roster, timeline and voice_profiles schema + `bridge-cast`
- [x] T-702 Fullscreen Stage overlay: edge-to-edge `primary`/`on-primary` stage, split Lyrics/Queue push-to-left, and member icon strip with live active highlights (including off-vocal filter & reduced motion)
- [x] T-703 Color-coded synced lyrics with duet splits, mid-line segments, sub-unit and All badges (lead/bg, word sync, romaji/translation, gradient seek bar, Oshi)
- [x] T-704 Clickable member roster, member profile sheet, and native Song DNA graph (starter packs, pack removal, cached MusicBrainz, cross-album consolidation, solo hover)
- [x] T-705 Stage line/cast editor, LRC paste and `.cast.json` v1 import/export (Tap-to-Tag, `offsetMs`, `.ttml`/`.elrc`/`.lrc`/`.pack.json`)
- [ ] T-706 Phase 2: External local AI worker protocol (JSON-stdio, progress, cancel)
- [ ] T-707 Phase 2: Voiceprint matrix storage (`model_id`-versioned) and solo enrollment
- [ ] T-708 Phase 2: AI confidence badges and human-correction voiceprint learning loop

## UI restyle (ADR-0006, `ui/design-direction.md`)

Order matters. T-324/T-325 (whole-UI M3 + Energy palette, F05) feed the UI
tasks below.

- [x] T-801 Tokens: `--canvas`, radii 20 and 28, `--shell-gap`, display face
- [x] T-802 Floating shell: canvas, content card, title bar with search pill
- [x] T-803 Playing bar card: cover tint, round play button, wavy progress
- [x] T-804 Now-playing panel card with Info, Lyrics and Queue tabs
- [x] T-805 Songs table restyle: tinted playing row, quality badge
- [x] T-806 Album and artist pages: dissolved hero, row cards, in-page search
- [x] T-807 Settings dialog: left nav, settings search, grouped rows
- [x] T-808 Appearance: pure black, app colour, zoom, smooth scroll, remember position
- [ ] T-809 Home: mood chips and shelves
- [ ] T-810 Visual pass against concept & captures at 780x520, 1280x800, 1920x1080
- [x] T-811 Google Sans Flex (6 axes, self-hosted) + M3E spring, blur & noise tokens
- [x] T-812 Three-capsule TitleBar: Nav pill, Energy Search pill, M3E Window Controls pill
- [x] T-813 Borealis Playing Dock: frosted noise + cover bleed, morphing Play/Pause, wavy progress
- [x] T-814 Boundary-dissolved Right Panel: feathered cover melt, floating frosted tabs
- [x] T-815 Sosu 1-to-1 main UI restyle (ADR-0008: rounded cards, title bar, panel, playing bar)
- [x] T-816 `/` Living Flow search curtain (voice mic, fuzzy spaced match, Songs->Artists->Albums)
- [x] T-817 Dynamic Google Sans Flex mood & pack `fontAxes` (Printemps/BiBi/lily white)
- [x] T-818 App-local SQLite/disk cache & save-on-close session/palette/position restore
- [x] T-819 Favourite artists with one-click app-folder precache (covers, palettes, fonts, lyrics)

## Cross-cutting

- [ ] T-901 Theme: light, dark, system
- [x] T-902 Reduced motion pass
- [ ] T-903 Keyboard focus order audit on every route
- [ ] T-904 Empty, loading and error states on every route
- [ ] T-905 Performance check: 100 000 tracks, budgets in the constitution

---

## Blockers

- Toolchain: Node 22.15.0 here cannot load `vite.config.ts`, and the lint step
  of `vp check` runs out of memory on 8 GB. Both have written workarounds in
  `technical/toolchain.md`. Read it before you run a check.
- T-005 is done in code; the frame no longer appears. Verify on the next start.
