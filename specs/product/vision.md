# Vision

## One line

A calm Windows music player that does the serious audio work of Sosu Music,
with the simple shape of Museeks.

## Who it is for

A person with a large local library on a Windows PC. They care about sound
quality and their own files. They do not want an account, a cloud or a
subscription.

## What must be true

1. **Local first.** Files on disk are the library. No login, no upload.
2. **Correct sound.** Bit-perfect output where the device allows it. Gapless
   albums. No hidden resampling.
3. **Fast.** The app opens in under 2 s and never blocks on a scan.
4. **Expressive UI.** Material 3 Expressive + Google Energy, tinted across the
   whole UI by the playing cover. One clear action per screen; no upsell or feed.
5. **Honest data.** Play counts, ratings and history belong to the user and
   survive a rescan and a restore.

## What the app is not

- Not a store, not a social network, not a streaming client.
- No Spots, Friends, Recast, Premium tiers or extensions in the first release.
  These are Sosu features outside our scope. See `product/parity-matrix.md`.
- Not a tag editor for bulk work. Simple per-track edits only.
- Not a server. No remote control in v1.

## Success looks like

- A user drops a folder in, sees the right tags and format, and plays an album
  without a gap.
- A user finds any track in under a second by typing part of its name.
- A user sees what they listened to this week and trusts the numbers.
- A user backs up, reinstalls, restores, and loses nothing.

## Reference app

Sosu Music 0.5.1 (Flutter + Rust + mpv). We match its audio feature set, not
code. The visual language follows ADR-0006 (evolving ADR-0005).
