# Audio Pipeline

Status: `proposed` · Related: F03, F04, F05.

## Today

The webview decodes the file and the Web Audio API plays it. The player module
is `src/lib/player.ts`. It is an event emitter and the only owner of the audio
element.

## Target chain

```
file ─► decode ─► ReplayGain ─► preamp ─► EQ (10 biquads) ─► peak limit
      ─► volume ─► output device ─► speaker
```

- Gapless: the next track is decoded and buffered before the current one ends.
- Crossfade: a second chain is created for the incoming track and both gain
  nodes ramp over the fade time.
- AutoMix: a shorter fade with a tempo match when both tracks have analysis.
- The analyser sits after the peak limit, only when a visualiser is open.

## Decisions still open

| Topic            | Options                                               | Default if undecided                               |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------- |
| Output path      | Web Audio in the webview, or Rust with cpal/WASAPI    | Web Audio first, Rust when exclusive mode is built |
| Gapless method   | Two audio elements, or one decoder with a ring buffer | Two elements if it is truly gapless                |
| EQ location      | `BiquadFilterNode` chain, or Rust filter              | Web Audio in the same release as the EQ            |
| ReplayGain apply | At decode, or in the filter chain                     | Pre-gain node before the EQ                        |

An option that leaves the table gets an ADR. Bit-perfect output is the one
requirement that forces the Rust path.

## Runtime rules

- Never more than one audible source, except during a fade.
- Changing EQ, gain or device ramps over 20 ms. No click.
- A device unplug pauses playback and shows a toast. It does not crash.
- Track change resets the chain. No filter carries over to the next file.
- On error, skip to the next track after one retry, then stop with a message.

## Numbers

- Buffering: aim for 250 ms ahead, never less than 100 ms.
- Crossfade default: off. Range 0-12 s.
- EQ range: -12 to +12 dB, 0.1 dB step.
- Peak limit: -1 dBFS.

## Tests

- Null test: EQ off and gain 0 must give the same samples as the source.
- Gap test: a seamless album has no silence longer than 10 ms between tracks.
- Fade test: measured overlap is within 100 ms of the setting.
