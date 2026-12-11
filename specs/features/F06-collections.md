# F06 — Collections

Status: `partial` · Milestone M4 · Owner: frontend + Rust
Related: F01 search, F07 analytics. Liked page: `../ui/library-views.md`,
capture `../references/sosu/liked-page.webp`.

## Problem

The user needs a fast way to keep what they like: a heart, a star rating, plain
playlists and rule-based playlists.

## Scope

In: favourites, 5-star ratings, playlists, smart playlists, M3U and M3U8 import,
M3U8 export.

Out: sharing, collaborative playlists, folder-as-playlist views.

## Requirements

- R-01 Any track can be a favourite. One click toggles it, with an undo toast.
- R-02 Rating is 0 to 5 stars. 0 means unrated. Click the star, click again to
  clear.
- R-03 Favourites and ratings persist across rescan and restore. They key on
  track id plus file hash.
- R-04 The library can filter by favourite and by minimum rating.
- R-05 A playlist has a name, a list of tracks and an order. Create, rename,
  delete and reorder work.
- R-06 Dragging tracks into a playlist at a position inserts them there.
- R-07 A smart playlist has rules: field, operator, value, joined by AND or OR.
  Fields: artist, album, genre, year, rating, favourite, play count, date added,
  format, lossless, duration.
- R-08 A smart playlist updates itself when the library changes.
- R-09 A smart playlist shows a live count before saving.
- R-10 An empty smart playlist says which rule excluded everything.
- R-11 M3U import reads absolute and relative paths, `#EXTINF` durations and
  UTF-8 with or without BOM.
- R-12 Imported paths that do not exist are listed in a summary. The good
  entries are still imported.
- R-13 Export writes M3U8 with relative paths when the playlist came from a
  folder.
- R-14 `Liked` is a fixed playlist. It cannot be renamed or deleted, it sorts by
  date liked by default, and its header has Play, shuffle and a sort menu.
- R-15 An empty `Liked` page says what fills it: "You have no liked songs yet.
  Click the heart on a song to add it."

## Acceptance criteria

- AC-01 Favourite a track, rescan the library. It is still a favourite.
- AC-02 Rate 4 stars, filter "3 stars and up". The track appears.
- AC-03 Create "Jazz 2020s": genre is Jazz AND year is 2020-2029. Add a matching
  file, rescan, and it appears without editing the playlist.
- AC-04 Import a 40-line M3U where 3 files were deleted. 37 tracks are added and
  the summary names 3 missing paths.
- AC-05 Export a playlist, delete it, import the file. The order is the same.

## Technical notes

- Tables: `track_ratings`, `user_playlists`, `playlist_tracks`,
  `smart_playlists`. Use `position` as a float or renumber on insert.
- Store smart rules as JSON. Validate on save. Never build SQL by string join
  with user input; use bound parameters per known field.
- Favourites and ratings survive a rescan by keeping a `track_meta` table keyed
  by path and file size.

## Tasks

- T-404 favourites — open
- T-405 rating — open
- T-406 filters — open
- T-407 rule builder — open
- T-408 live preview — open
- T-409 M3U8 and relative paths — open
- T-410 export — open
- T-411 Liked page: header, play, shuffle, empty state — open

## Open questions

- Does an auto-generated mix count as a smart playlist? Default: no.
