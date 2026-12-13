# F08 — Lyrics

Status: `in-progress` · Milestone M5 · Owner: frontend + Rust
Related: F02 metadata, F03 playback.

## Problem

The user wants the words on screen, in time with the song, and wants to fix
wrong ones.

## Scope

In: embedded lyrics, sidecar `.lrc`, LRCLIB lookup, synced highlight, edit and
save.

Out: karaoke mode, translation, generating lyrics with a model, sharing.

## Requirements

- R-01 Lyrics lookup order: embedded, then `<trackname>.lrc` beside the file,
  then the app cache, then LRCLIB.
- R-02 Plain text and LRC timestamps both render. Only LRC scrolls in time.
- R-03 The current line is highlighted and centred. Manual scroll pauses the
  auto-scroll for 5 s.
- R-04 The user can search LRCLIB by title and artist, and pick a result when
  there are several.
- R-05 Network lookup is a user action, and can be switched off in settings.
- R-06 Edited lyrics are saved to the app database and marked as edited, so a
  later lookup does not overwrite them.
- R-07 An empty result shows "No lyrics found" and a search button, not a blank
  panel.
- R-08 Lyrics survive a rescan and a restart.
- R-09 The lyrics view supports the full Lyrics pane, the **2-3 line live peek**
  under the dissolved cover in the right panel's `Info` tab, and an optional
  compact floating whisper above or inside the playing dock.
- R-10 Long lyrics scroll at 60 fps without re-rendering the whole list.

## Acceptance criteria

- AC-01 Play a file with embedded synced lyrics. The highlight follows playback.
- AC-02 Remove the tag, add `song.lrc`. The same lines show.
- AC-03 Search LRCLIB for a known song. At least one result is offered and can
  be applied.
- AC-04 Edit one line, restart. The edit is still there and no lookup overwrote
  it.
- AC-05 Turn off network lookup. The search button explains why it is disabled.
- AC-06 A song with no lyrics shows the empty state.

## Technical notes

- LRC parse: `[mm:ss.xx]` per line, optional metadata tags `[ar:]`, `[ti:]`.
- LRCLIB API: `https://lrclib.net/api/search?track_name=..&artist_name=..`.
  Cache the chosen lyrics in SQL with the source name.
- Keep lyrics in their own table so the track row stays small.

## Tasks

- T-521 embedded — in-progress
- T-522 sidecar `.lrc` — in-progress
- T-523 LRCLIB — open
- T-524 synced highlight — in-progress
- T-525 edit and save — open
- T-526 lyrics pane — open

## Open questions

- Do we support word-level timing? Default: no, line level only.
