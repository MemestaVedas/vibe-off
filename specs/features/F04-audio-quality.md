# F04 — Audio quality

Status: `planned` · Milestone M3 · Owner: Rust audio
Related: F03 playback, F02 metadata, ADR-0004 (to be written).

## Problem

The user has lossless files and a good DAC. The app must not resample, must let
the user shape the sound, and must even out loudness between albums.

## Scope

In: device selection, exclusive mode where available, 10-band EQ, EQ presets,
ReplayGain track and album modes, preamp, peak limit, loudness scan.

Out: room correction, convolution, DSD, surround, VST hosting, streaming.

## Requirements

- R-01 The user can choose the output device from a list of active devices.
- R-02 The output sample rate follows the source. The app does not resample
  unless the device refuses the rate.
- R-03 Exclusive mode is offered when the device supports it, and is off by
  default. The settings page says what it does in one sentence.
- R-04 EQ has 10 bands: 31, 62, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz.
- R-05 Each band is a peaking filter, -12 dB to +12 dB, 0.1 dB steps.
- R-06 A preamp of -12 dB to +12 dB sits before the bands.
- R-07 At least these presets ship: Flat, Bass boost, Vocal, Rock, Electronic,
  Podcast, Loudness. The user can save a custom preset and rename it.
- R-08 EQ is off by default and the whole chain bypasses when off, with no
  extra latency.
- R-09 ReplayGain has three modes: off, track, album. Default: track.
- R-10 ReplayGain values come from the file. If missing, the user can scan.
- R-11 The scan writes gain and peak per track, shows progress, and can be
  cancelled. Scanned values are stored in SQL, not in the file.
- R-12 A peak limit of -1 dBFS is applied after gain, to stop clipping.
- R-13 Changing EQ or gain during playback does not click. Use a short ramp.
- R-14 All of this persists across restarts.

## Acceptance criteria

- AC-01 Select a 48 kHz device, play a 44.1 kHz file. The device runs at
  44.1 kHz, or the settings page explains the conversion.
- AC-02 Set 62 Hz to +6 dB and 1 kHz to -6 dB. The measured response matches
  within 0.5 dB.
- AC-03 Turn EQ off. The signal is bit-identical to the source (null test).
- AC-04 Turn on ReplayGain album mode. Two tracks from one album play at the
  same loudness within 1 LU.
- AC-05 Cancel a scan at 50 %. Half the tracks have a gain value.
- AC-06 Restart the app. Every EQ band, preset and gain setting is unchanged.

## Technical notes

- The current audio path is the Web Audio API inside the webview. Bit-perfect
  output and exclusive mode need a Rust path (cpal or WASAPI). That is a hard
  choice: write ADR-0004 before T-302 starts.
- Biquad filters: `BiquadFilterNode` type `peaking` if we stay in the webview.
- ReplayGain tag keys: `REPLAYGAIN_TRACK_GAIN`, `REPLAYGAIN_TRACK_PEAK`,
  `REPLAYGAIN_ALBUM_GAIN`, `REPLAYGAIN_ALBUM_PEAK`. Values read as "+3.21 dB".
- Store gain, peak and scan date in a `track_gain` table.

## Tasks

- T-301 device picker — open
- T-302 exclusive mode — open (needs ADR-0004)
- T-303 EQ and preamp — open
- T-304 presets — open
- T-305 ReplayGain modes — open
- T-306 preamp and peak limit — open
- T-307 loudness scan — open

## Open questions

- Do we offer a spectrum visualiser? Default: no, out of scope.
