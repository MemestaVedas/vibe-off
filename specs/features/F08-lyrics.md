# F08 — Lyrics

Status: `done` · Milestone M5 · Owner: frontend + Rust
Related: F02 metadata, F03 playback, [ADR-0011](../decisions/0011-lyrics-romaji-translation-and-song-dna.md).

## Problem

The user wants the words on screen, in time with the song, and wants to fix
wrong ones.

## Scope

In: embedded lyrics, sidecar `.ttml`/`.elrc`/`.lrc`, LRCLIB/NetEase/opt-in Fandom lookup, SQLite LRU caches (100 MB default), upcoming-track & playlist batch preloading, word & line synced highlight, online Japanese romaji & translation, edit and save.

Out: offline Chinese/Korean romanization, generating lyrics with a model, cloud sharing.

## Requirements

- R-01 Lyrics lookup order: user edit override (`track_lyrics_overrides`), embedded, sidecar (`<track>.ttml`, `<track>.elrc`, `<track>.lrc`), SQLite `lyrics_cache`, then configured online providers (`lrclib`, `netease`, opt-in `fandom`) rejecting duration delta > 3 s and preferring synced over plain.
- R-02 Plain text, LRC, Enhanced LRC (`.elrc` word tags), and TTML (`ttm:agent`, `x-bg`, `<span>` words) parse into one model. Synced formats scroll in time via binary search (`findActiveLineIndex`).
- R-03 Past, active, and upcoming lines are styled distinctly; manual scroll pauses auto-scroll and shows a "Return to live" button.
- R-04 The user can search LRCLIB/NetEase by title and artist, and pick a result when there are several.
- R-05 Network lookup is configurable per provider (4 s timeout, session circuit breaker) and can be switched off in settings.
- R-06 Edited lyrics and manual romaji fixes are saved to SQLite (`is_user_edited = 1`) and never overwritten by later lookups.
- R-07 An empty result shows "No lyrics found" and a search button, not a blank panel.
- R-08 Lyrics, romaji, and translation caches survive a rescan and a restart with LRU eviction.
- R-09 The lyrics view supports the full Lyrics pane (`Original`, `+ Romaji`, `+ Trans`, `All 3` for Japanese) and the fullscreen Vocal Stage.
- R-10 Upcoming 3 tracks preload at `min(60s, 25%)`, `min(120s, 50%)`, `min(150s, 75%)`, and playlists support batch precaching.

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

- T-521 embedded — done
- T-522 sidecar `.lrc` / `.elrc` / `.ttml` — done
- T-523 LRCLIB / NetEase / Fandom providers & SQLite LRU cache — done
- T-524 synced highlight (line + word sync, romaji/translation display modes) — done
- T-525 edit and save (lyrics & manual romaji) — done
- T-526 lyrics pane + preloader + playlist batch cache — done

## Open questions

- Do we support word-level timing? Yes: `.elrc` and TTML word-level spans highlight within the active line.
