# vibe-off

![build](https://github.com/MemestaVedas/vibe-off/actions/workflows/build.yml/badge.svg?branch=master)
![GitHub Release](https://img.shields.io/github/v/release/MemestaVedas/vibe-off)

A calm, local-first Windows music player combining serious audiophile playback and library tools (inspired by Sosu Music's feature set) with a **Material 3 Expressive + Google Energy** UI — forked from [Museeks](https://github.com/martpie/museeks).

## Vision & Principles

- **Local first:** Files on disk are your library. No accounts, no cloud, no subscriptions, and no telemetry. Network use is strictly opt-in for lyrics lookup (LRCLIB) and update checks.
- **Serious sound:** Built toward gapless album playback, bit-perfect WASAPI exclusive output where hardware allows, 10-band EQ with presets, track/album ReplayGain, loudness scanning, crossfade, AutoMix, and lossless/hi-res metadata.
- **Built for large libraries:** Windows-only (`Windows 10 1809+`, build `17763+`), backed by SQLite + FTS5 instant search (`< 100 ms` target), incremental `mtime`/size folder scanning, 60 fps virtualized scrolling, and a `< 2 s` cold start target.
- **Material 3 Expressive + Google Energy UI:** Frameless custom title bar, floating-card 3-column shell, whole-UI dynamic Material 3 color tokens tinted from the playing cover, atmospheric blur and micro-noise grain on macro chrome, self-hosted Google Sans Flex variable typography, shape-morphing controls, and light/dark/AMOLED themes.
- **Honest data:** Play counts, listen history, ratings, favorites, and backups belong to you and survive rescans and restores.
- **Non-goals:** Not a streaming client, store, or social network. No paid tiers, feeds, bulk tagger workflows, or cloud lock-in.

## Features & Roadmap

### Available Today

- Windows-only desktop app built on Tauri v2 and React 19
- Custom frameless title bar and floating-card shell with tabbed Info / Lyrics / Queue now-playing panel and wavy progress bar
- Recursive and incremental SQLite library scanning (`mp3`, `mp4`, `m4a`/`aac`, `flac`, `wav`, `ogg`, `opus`, `3gp`, `weba`)
- FTS5 full-text search across tracks, artists, and albums
- Queue management, shuffle, repeat, and playback speed control
- Playlists and `.m3u` import
- Embedded cover art extraction and thumbnails
- Sleep mode blocker during playback
- Light and dark themes with Material 3 tokens
- Multi-language support via Lingui

### Roadmap

Work is tracked milestone-by-milestone in [`specs/roadmap.md`](specs/roadmap.md) and [`specs/TASKLIST.md`](specs/TASKLIST.md):

| Milestone               | Focus                                                                          | Status      |
| ----------------------- | ------------------------------------------------------------------------------ | ----------- |
| **M0 — Foundation**     | Windows-only build, custom title bar, 3-column shell, M3 tokens                | Done        |
| **M1 — Library truth**  | Incremental scan, FTS5 search, lossless/hi-res metadata, browse grids          | In progress |
| **M1b — UI restyle**    | Material 3 Expressive + Google Energy shell, Google Sans Flex, cover-tinted UI | In progress |
| **M2 — Playback core**  | Gapless playback, crossfade, AutoMix, queue persistence                        | Planned     |
| **M3 — Sound**          | WASAPI exclusive mode, 10-band EQ, ReplayGain, loudness scan, cover palettes   | Planned     |
| **M4 — Collections**    | Favorites, 5-star ratings, smart playlists, M3U8 export                        | Planned     |
| **M5 — Insight**        | Listen analytics, history, home mixes, embedded/`.lrc`/LRCLIB synced lyrics    | Planned     |
| **M6 — Desktop finish** | Backup & restore, mini player, tray controls, global hotkeys, sleep timer      | Planned     |

## Spec-Driven Development

All feature and UI work is specified in `specs/` before implementation:

- [`specs/README.md`](specs/README.md) — process, IDs, and definition of done
- [`specs/product/vision.md`](specs/product/vision.md) — product scope and non-goals
- [`specs/constitution.md`](specs/constitution.md) — architectural, UI, and performance invariants
- [`specs/roadmap.md`](specs/roadmap.md) — milestone sequence (`M0`–`M6`)
- [`specs/TASKLIST.md`](specs/TASKLIST.md) — single source of truth for task progress

## Installation & Releases

Windows installers (`NSIS`, x64 and ARM64) are published on the [Releases page](https://github.com/MemestaVedas/vibe-off/releases). While `vibe-off` is in active milestone development, building from source gives you the latest changes.

## Troubleshooting & Bugs

If you encounter freezes or crashes, you can reset local app data:

<details>
  <summary>Reset vibe-off storage</summary>

- Go to **Settings -> Open Storage Directory** (or open `%AppData%\museeks` on Windows — the storage folder name is preserved from upstream Museeks)
- Delete the contents of that folder
- Restart `vibe-off`

</details>

To report a bug, please [open an issue](https://github.com/MemestaVedas/vibe-off/issues) with your Windows version, `vibe-off` version, reproduction steps, and any relevant console output (`Alt` -> View -> Toggle Developer Tools).

## Development

### Stack

- **Backend:** [Tauri v2](https://v2.tauri.app/) / Rust, SQLite via `sqlx`
- **Frontend:** React 19, TypeScript (strict), StyleX, TanStack Router / Query / Virtual, Base UI, Zustand, Lingui, [Vite+ (`vp`)](https://viteplus.dev/guide/)

### Prerequisites

- Windows 10 1809+ (build 17763+)
- [Tauri v2 Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (Rust toolchain, MSVC build tools, WebView2)
- [`vp` (Vite+)](https://viteplus.dev/guide/) and Node.js `24.14.0` (see [`specs/technical/toolchain.md`](specs/technical/toolchain.md) if running on Node 22 locally)

### Setup & Commands

```bash
git clone https://github.com/MemestaVedas/vibe-off.git
cd vibe-off
vp install
```

```bash
vp run tauri dev          # Launch app in dev mode with hot reload
vp run tauri build        # Build Windows NSIS installer
vp check                  # Format, lint, and type-check frontend
vp test                   # Run unit + browser tests
vp run check:specs        # Validate spec links and line budgets
cargo test                # Run Rust tests (run inside src-tauri/)
```

### Translations

1. Add the language entry in `src/translations/languages.ts`
2. Run `vp run gen:translations` to generate or update the `.po` catalogs
3. Fill in translations in `src/translations/<language_code>.po` and open a pull request

<details>
  <summary>Pluralization Help</summary>

- [Lingui pluralization guide](https://lingui.dev/guides/plurals)
- [CLDR plural rules reference](https://www.unicode.org/cldr/charts/42/supplemental/language_plural_rules.html)

</details>

## Credits & License

`vibe-off` is forked from [Museeks](https://github.com/martpie/museeks), originally created by Pierre de la Martinière and contributors. Its audio feature targets draw inspiration from Sosu Music, and its visual system adapts Material 3 Expressive.

Licensed under the [MIT License](LICENSE).
