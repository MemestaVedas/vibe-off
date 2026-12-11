# F03 — Playback engine

Status: `partial` · Milestone M2 · Owner: frontend + Rust
Related: F04 audio quality, F05 covers, F07 analytics.

## Problem

Playing an album must sound continuous, and the queue must behave the way the
user expects across shuffle, repeat and a restart.

## Scope

In: gapless, queue, shuffle, repeat, seek, volume, rate, crossfade, AutoMix,
queue restore.

Out: video, radio streams, casting, remote control.

## Requirements

- R-01 The next track is prepared before the current one ends. A track that
  follows on the same album starts with no silence and no click.
- R-02 Queue holds the play order and the origin (library, playlist, artist).
- R-03 Shuffle is a stable permutation. Turning it off restores the original
  order and keeps the current track playing.
- R-04 Repeat is off, all or one. Repeat one with gapless still advances the
  internal position, so seeking works.
- R-05 The user can seek anywhere in the track by click and by keyboard.
- R-06 Volume is 0-100 %, mute keeps the previous value.
- R-07 Playback rate is 0.5x to 5x, pitch unchanged.
- R-08 Crossfade is off by default. Range 0-12 s. One track fades out while the
  next fades in.
- R-09 Crossfade does not apply inside a gapless album when gapless is on.
- R-10 AutoMix matches tempo and key, and never mixes tracks that are more than
  8 % apart in tempo unless the user turns the limit off.
- R-11 On exit, the queue and position are saved. On start, the user can
  continue where they stopped.
- R-12 The player never leaves two tracks audible at once, except during a
  crossfade.
- R-13 End of queue with repeat off stops cleanly and releases the device.

## Acceptance criteria

- AC-01 Play a live album with seamless transitions. No gap is heard between
  tracks.
- AC-02 Shuffle on, next 10 times, shuffle off. The upcoming order matches the
  order before shuffle.
- AC-03 Seek to 90 % during a crossfade. Playback continues from 90 % of the
  incoming track.
- AC-04 Close the app mid-track, open it. The same track is loaded at the same
  position, paused.
- AC-05 Set crossfade to 4 s. The overlap is 4 s within 100 ms.
- AC-06 Repeat one plus next moves to the next track. Repeat one plus wait
  repeats the track.

## Technical notes

- Keep `src/lib/player.ts` as the single player module. It is an event emitter.
- Gapless needs a second audio element or a queue-aware backend. Choose the
  cheaper option for the current Tauri audio path and record it.
- AutoMix needs tempo and key analysis. Cache the result per track in SQL. If
  analysis is missing, fall back to a plain crossfade.
- Analyser node feeds the optional visualiser. Keep it off by default to save
  battery.

## Tasks

- T-206 gapless — open
- T-207 crossfade — open
- T-208 AutoMix — open
- T-209 queue restore — open
- T-210 now-playing details — open

## Open questions

- AutoMix in v1, or after the EQ? Default: after the EQ (M3).
