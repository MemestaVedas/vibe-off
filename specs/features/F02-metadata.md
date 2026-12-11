# F02 — Metadata

Status: `in-progress` · Milestone M1 · Owner: backend
Related: F01, F04 (ReplayGain fields), F05 (cover path), F08 (lyrics).
Badge in the row: `../ui/library-views.md` (Songs), capture
`../references/sosu/songs-table.webp`.

## Problem

A player is only as good as its tags. The user must see true format and quality
facts, and the app must store what playback and lyrics need.

## Scope

In: read tags on scan, store them, show them, sort and filter by them.

Out: writing tags back to files, MusicBrainz lookup, acoustic fingerprinting.

## Field list

| Field               | Type      | Source      | Today |
| ------------------- | --------- | ----------- | ----- |
| title               | text      | tag         | done  |
| artists             | text[]    | tag         | done  |
| album               | text      | tag         | done  |
| album_artist        | text      | tag         | done  |
| genres              | text[]    | tag         | done  |
| year                | int?      | tag         | done  |
| track_no / track_of | int?      | tag         | done  |
| disc_no / disc_of   | int?      | tag         | done  |
| is_compilation      | bool      | tag         | done  |
| duration            | seconds   | decoded     | done  |
| sample_rate         | int? Hz   | stream info | open  |
| bit_depth           | int?      | stream info | open  |
| bitrate             | int? kbps | stream info | open  |
| format_label        | text      | derived     | open  |
| is_lossless         | bool      | codec       | open  |
| is_hires            | bool      | derived     | open  |
| isrc                | text?     | tag         | open  |
| lyrics              | text?     | tag         | open  |
| cover_path          | text?     | cache       | open  |
| cover_palette       | json?     | F05         | open  |

## Requirements

- R-01 Every field in the list is available on a track after scan.
- R-02 `format_label` reads "FLAC · 24-bit / 48.0 kHz". Unknown parts are left
  out, never shown as "0" or "null".
- R-03 `is_lossless` is true for FLAC, ALAC, WAV, AIFF and APE. False for MP3,
  AAC, OGG Vorbis and Opus.
- R-04 `is_hires` is true when `is_lossless` and (bit depth above 16 or sample
  rate above 48 kHz).
- R-05 Sample rate and bit depth come from the stream, not from a guessed value.
- R-06 The track list can show, hide and sort by sample rate, bit depth and
  format.
- R-07 A missing field shows "—". The row is still playable.
- R-08 Metadata from a file that fails to parse does not block the whole scan.
  The file is counted as a failure and listed in the scan result.
- R-09 The song row shows at most one quality badge, from `is_hires` or
  `is_lossless`, and the badge is text, not colour alone. The row keeps the
  full `format_label` in its tooltip.

## Acceptance criteria

- AC-01 Scan a 24-bit FLAC. Its row shows "FLAC · 24-bit / 48.0 kHz" and the
  hi-res mark.
- AC-02 Scan a 320 kbps MP3. It shows "MP3 · 320 kbps" and no lossless mark.
- AC-03 Sort by sample rate puts 44.1 kHz below 96 kHz.
- AC-04 A file with no album shows "—" in the album column, and it plays.
- AC-05 A corrupt file increments the failure count and does not stop the scan.

## Technical notes

- New columns get `DEFAULT` values in a new migration. No backfill query.
- Derivation lives in Rust (`libs/track.rs`), not in React.
- The TS type comes from `vp run gen:types`. Do not hand-edit it.

## Tasks

- T-124 sample rate, bit depth, bitrate — open
- T-125 format label — open
- T-126 lossless, hi-res — open
- T-127 ISRC — open
- T-128 embedded lyrics — open
- T-129 cover cache path — open
- T-130 new track-list columns — open

## Open questions

- Do we store one row per artist, or an array? Default: array, as today.
