# Roadmap

Order matters. Each milestone leaves the app usable.

Status: `done` · `in-progress` · `planned`

## M0 — Foundation `done`

Windows-only build, custom title bar, 3-column shell, token palette, light theme.

Exit: app starts on Windows with our title bar, no native strip, no crash.

## M1 — Library truth `in-progress`

F01 scan and search · F02 metadata.

Exit: a 5 000-file folder scans in under 30 s, a rescan touches only changed
files, search returns in under 100 ms, and the track list shows format, bit
depth, sample rate and lossless flags.

## M1b — UI restyle `planned`

ADR-0005 look. Pulls T-324 and T-325 (palette and tint) forward from M3.

Exit: the shell, Songs, album and artist pages and Settings match the captures
in `ui/design-direction.md` at three window sizes, and `vp check` passes.

## M2 — Playback core `planned`

F03 playback engine.

Exit: gapless album playback, queue with shuffle and repeat, seek and speed,
crossfade, AutoMix, and a correct now-playing panel.

## M3 — Sound `planned`

F04 audio quality · F05 covers and palette.

Exit: 10-band EQ with presets, ReplayGain track and album modes, loudness scan,
and a UI tinted from the current cover.

## M4 — Collections `planned`

F06 favourites, ratings, playlists, smart playlists, M3U.

Exit: a user can rate, favourite, build a smart playlist by rule, and import an
M3U file that resolves to existing tracks.

## M5 — Insight `planned`

F07 listening analytics · F08 lyrics.

Exit: stats page with play counts, listen time and history; lyrics from
embedded, `.lrc` and LRCLIB, editable and saved.

## M6 — Desktop finish `planned`

F09 settings and backup · F10 shell extras.

Exit: backup and restore round-trip, mini player, tray, sleep timer, global
hotkeys, and a settings page for every option.

## M7 — Vocal stage & cast `in-progress`

F11 vocal stage and cast: Phase 1 (Cast/Roster, Fullscreen Stage, Editor, `.cast.json` v1); Phase 2 (local AI companion worker + voiceprint learning).

Exit: fullscreen stage highlights active singers in sync, member views link solo + group tracks, `.cast.json` round-trips, and Phase 2 learns from edits locally.

## After M6

- Sosu extras we have not planned: Spots (shared listening), Friends, Recast,
  Premium, extensions. Each needs a new feature file and an ADR before work.
- See `product/parity-matrix.md` for the full comparison.
