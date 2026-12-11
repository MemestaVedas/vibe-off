# F07 — Listening analytics

Status: `planned` · Milestone M5 · Owner: backend + frontend
Related: F03 playback, F06 collections, F02 metadata.

## Problem

The user wants to know what they actually listen to. Numbers must be honest:
a track counts as played only when it was really heard.

## Scope

In: play count, listen time, listen segments, history, stats page, generated
home mixes.

Out: social comparison, charts uploaded anywhere, scrobbling.

## Requirements

- R-01 Play count increases once a track passes 50 % or 4 minutes, whichever is
  smaller. Seeking past the mark does not count.
- R-02 A listen segment records start, end and seconds heard. Pauses split a
  segment.
- R-03 Total listen time sums the heard seconds, not the track duration.
- R-04 History keeps the last 1 000 events. Each event: track, time, seconds
  heard, skipped or completed.
- R-05 Stats page shows: total hours, plays this week, top 10 tracks, top 10
  artists, top 5 albums, a 7-day bar chart, and a listening streak.
- R-06 Every stat can be filtered by period: 7 days, 30 days, 1 year, all time.
- R-07 History rows can jump to the track and play it again.
- R-08 Home mixes: Daily Mix (30 tracks), "New for you" (tracks added in the
  last 30 days), "Because you listen to <artist>". Each is a playable list.
- R-09 Deleting history asks for confirmation and deletes it fully.
- R-10 Stats survive a rescan. A removed track keeps its history until the user
  clears it.

## Acceptance criteria

- AC-01 Play a track to 60 %. Play count is 1. Seek to 95 % on a fresh track:
  count stays 0.
- AC-02 Pause halfway, wait a minute, resume. Two segments are stored.
- AC-03 Listen 10 minutes total. The stats page shows 10 minutes, not the sum of
  full track lengths.
- AC-04 Rescan after a rename. Play counts are unchanged.
- AC-05 Clear history. Counters reset and the page shows an empty state.

## Technical notes

- Tables: `engagement` (track id, play count, seconds heard, last played),
  `listen_segments`, `play_events`.
- Write in batches during playback (every 10 s or on pause), not every tick.
- Index on `(played_at)` and `(track_id)`.
- Mixes are computed on demand and cached for the day (`daily_mix_history`).

## Tasks

- T-501 play count — open
- T-502 segments — open
- T-503 listen time — open
- T-504 stats page — open
- T-505 history — open
- T-506 home mixes — open

## Open questions

- Do we count a track played twice in a row as one or two? Default: two.
