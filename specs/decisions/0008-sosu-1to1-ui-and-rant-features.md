# ADR-0008 — Sosu 1-to-1 Main UI & Quick Search Curtain

Date: 2026-12-14 · Status: accepted · Supersedes the Borealis aura, micro-noise,
edge-to-edge progressive blur chrome, Android Auto panel, and M3E colored window
shapes of [ADR-0006](0006-m3e-energy-design-language.md).

## Context

The experimental Borealis/Energy shell drifted too far from the Sosu reference
captures. The owner requested a 1-to-1 Sosu Music main UI alongside `/` quick
search with voice, mood/pack font axes, and app-local cache/session restore.

## Decision

1. Match Sosu Music 1-to-1 for the main shell: flat `#16151a` canvas, rounded
   sidebar/content/panel cards, Sosu title bar, Sosu cover-tinted bottom bar
   with heart toggle and wavy primary scrubber, Sosu Info/About right panel,
   Liked page, and Sosu Settings modal/nav.
2. Keep self-hosted **Google Sans Flex** (6 axes), **Fullscreen Vocal Stage**
   (F11), and cover-driven M3 dynamic colors (`--md-sys-color-*`).
3. Add `/` Living Flow search curtain (Songs → Artists → Albums cascade, speech
   mic toggle, fuzzy spaced-letter matching), mood/pack `fontAxes`, and
   app-local SQLite/disk cache + session restore saved on close.

## Consequences

- `ui/design-direction.md` and `ui/shell-layout.md` reflect the Sosu 1-to-1 look.
- App cache never writes into the user's music library folders.
