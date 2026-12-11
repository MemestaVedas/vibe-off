# F09 — Settings and backup

Status: `partial` · Milestone M6 · Owner: full stack
Related: all features. Every setting must be reachable from here.

## Problem

The app must be understandable without reading a manual, and the user's data
must survive a reinstall or a new PC.

## Scope

In: one home for every option, searchable settings, backup, auto backup,
restore.

Out: cloud sync, sharing a backup link, encrypted export with a password (v1).

## Settings map

| Page       | Holds                                                 |
| ---------- | ----------------------------------------------------- |
| Library    | folders, rescan, watch folders, scan on start         |
| Playback   | crossfade, AutoMix, gapless, restore queue, speed     |
| Audio      | device, exclusive mode, EQ, ReplayGain, loudness scan |
| Appearance | theme, accent, album tint, density, font scale        |
| Lyrics     | network lookup, save path                             |
| Privacy    | network use, history, clear data                      |
| Advanced   | backup, restore, logs, cache size                     |
| About      | version, update check, licences                       |

## Requirements

- R-01 Every option in the app appears in exactly one settings page.
- R-02 A change applies immediately unless the page says a restart is needed.
- R-03 Settings can be searched by name. The result jumps to the row and
  highlights it.
- R-04 Reset to default exists per page, with a confirm step.
- R-05 Backup writes one file with library rows, playlists, ratings, history,
  settings and cover cache. Extension: `.museekbackup`.
- R-06 Backup shows a progress and a final size. A failed backup leaves the old
  file untouched.
- R-07 Auto backup runs on a schedule (default: weekly) and keeps the last 3.
- R-08 Restore validates the file version first. A file from a newer version is
  refused with a clear message.
- R-09 Restore takes a safety backup of the current state before it writes.
- R-10 Restore never deletes music files.
- R-11 The user can see the age and size of the last backup in Advanced.

## Acceptance criteria

- AC-01 Change the theme, restart. The theme is kept.
- AC-02 Search "crossfade". The playback page opens with the row highlighted.
- AC-03 Back up, wipe the app data folder, restore. Library, playlists, ratings
  and history match the backup counts.
- AC-04 Restore a file from a newer version. It is refused and nothing changes.
- AC-05 Cancel a backup midway. The previous backup file is still valid.

## Technical notes

- Backup format: a zip or a SQLite file plus a `manifest.json` with version and
  counts. A single SQLite copy is simpler and fast; prefer it and record the
  choice.
- Do the work on a worker thread with progress events.
- Settings live in `config` (Rust) with generated TS types.

## Tasks

- T-602 backup file — open
- T-603 auto backup — open
- T-604 restore with confirm — open

## Open questions

- Do we accept Sosu `.sosubackup` files? Default: no.
