# F01 — Library scan and search

Status: `in-progress` · Milestone M1 · Owner: backend
Related: F02 metadata, ADR-0003. Views: `../ui/library-views.md`,
captures in `../references/sosu/`.

## Problem

The user points the app at music folders. The app must list every playable file,
notice changes without a full rescan, and find a track by typing part of a name.

## Scope

In: folder roots, recursive scan, incremental rescan, one SQLite row per track,
full-text search, scan progress, folder watch.

Out: tag writing, duplicate merging, cloud folders, network drives beyond a
normal path, cover download.

## Requirements

- R-01 The user can add and remove library folders. Roots persist in config.
- R-02 The scan reads these extensions: `.mp3`, `.m4a`, `.aac`, `.flac`, `.ogg`,
  `.opus`, `.wav`, `.wma`, `.ape`, `.alac`, `.aiff`.
- R-03 A file is re-read only if its mtime, its size, or its row changed.
- R-04 A file that no longer exists is removed from the library, and its
  ratings, favourites and play counts are kept in a separate table.
- R-05 Scan runs off the UI thread. The UI stays responsive and shows progress.
- R-06 The user can cancel a scan. Completed rows stay.
- R-07 Search matches title, artist and album, ignores case and diacritics, and
  ranks exact prefix first.
- R-08 Search answers in under 100 ms for 100 000 rows.
- R-09 A scan of 5 000 files finishes in under 30 s on an SSD.
- R-10 Scan may be triggered on start, on demand, or by a watched change,
  according to settings.
- R-11 The library is five views: Songs, Albums, Artists, Folders and Liked.
  Songs is a table; the other three browse views are grids; Liked is a fixed
  playlist. Shape and rules: `../ui/library-views.md`.
- R-12 Every view shows its name and its filtered count in the page header,
  and a filter menu at the left. Songs and albums also show a quality menu at
  the right.

## Acceptance criteria

- AC-01 Add a folder with 3 albums. Every playable file appears in the library.
- AC-02 Rescan with no change adds and reads no row (log shows 0 reads).
- AC-03 Touch one file's mtime. Rescan reads exactly one file.
- AC-04 Delete a file. Rescan removes the row and keeps its rating.
- AC-05 Type "kimi" in search. Tracks with "Kimi" in title or artist appear
  before tracks that only contain the letters later in a word.
- AC-06 Cancel at 50 %. The list shows the rows already found.

## Technical notes

- Tables: `tracks`, `tracks_fts` (FTS5 over title, artists, album), `scan_cache`.
- FTS5 external content table with triggers, or a manual sync after each batch.
  Choose once, record in the feature file.
- Search query: sanitise input, append `*` to the last token, order by `bm25`.
- Reference shape from Sosu: `tracks`, `tracks_fts`, `scan_cache`, 2 996 rows.

## Technical notes on the search build (2026-12-11)

- Index: `tracks_fts`, an FTS5 external-content table over `tracks` with
  `content_rowid='rowid'` and `tokenize="unicode61 remove_diacritics 2"`.
- Sync: three triggers (insert, update, delete) keep the index in step. No
  application code writes to the index.
- Rank: `bm25(tracks_fts, 10, 5, 2)` (title, artists, album), then title.
- Query: each word becomes a quoted prefix term (`"kimi"*`), so partial words
  match. Punctuation-only input returns no rows.
- Route: `/search?q=...` holds the query in the URL. Results render in the
  normal `TrackList`, so playing, selecting and the context menu work as in the
  library.
- Verified on the real library: 2 992 tracks indexed, 2 992 rows in the index.

## Tasks

- T-104 FTS5 index — done
- T-105 Search route — done
- T-106 Progress and cancel — in-progress
- T-107 Folder watch — open
- T-108 Songs table: number, cover, badge, title, artist, album, duration — open
- T-109 Albums, Artists and Folders browse grids — done
- T-110 Sidebar counts per library section — done

## Open questions

- Do we support UNC paths and long paths above 260 characters? Default: yes,
  via the `\\?\` prefix.
- Watch on network shares? Default: no, poll only on manual rescan.

## Blockers

None.
