# Architecture

Status: `active`

## Layers

```
React routes ──► components ──► hooks ──► src/lib/bridge-*.ts
                                             │  (Tauri invoke / events)
                                             ▼
                                    src-tauri/src/plugins/*
                                             │
                                             ▼
                                    src-tauri/src/libs/*
                                        (db, track, playlist)
                                             │
                                             ▼
                                         SQLite
```

## Rules

- A route owns data fetching. Components receive it.
- A hook wraps one concern (`usePlayer`, `useAllTracks`).
- A bridge file is the only place that calls `invoke`. One bridge per domain:
  `bridge-settings`, `bridge-library`, `bridge-player`, `bridge-stats`,
  `bridge-lyrics`.
- The player is a single module (`src/lib/player.ts`). It emits events. It does
  not import React.
- Rust plugins receive commands. Libs hold logic and know nothing about Tauri.
- The DB is opened once. All queries go through `libs/database.rs`.

## Events

- Backend to frontend: `LibraryScanProgress`, `PlaybackStart`, player events,
  toast and error events.
- Frontend to backend: commands only.
- Event names are a shared type in `src/generated`. Do not write a string twice.

## State

| Kind                    | Where                               |
| ----------------------- | ----------------------------------- |
| Server truth            | SQLite, read through TanStack Query |
| Settings                | Rust config, generated types        |
| Ephemeral UI            | URL or local state                  |
| Cross-screen, persisted | Zustand                             |

URL first. A view that can be linked gets its state in the URL.

## Adding a command

1. Write it in `src-tauri/src/plugins/<domain>.rs`.
2. Register it in `build.rs`.
3. Allow it in `capabilities/main.json`.
4. Expose it through the matching `src/lib/bridge-*.ts`.
5. Regenerate types with `vp run gen:types` when a struct crosses the boundary.
6. `cargo test` in `src-tauri`, `vp check` for the bridge.
