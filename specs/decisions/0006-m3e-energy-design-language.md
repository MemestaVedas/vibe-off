# ADR-0006 — Material 3 Expressive + Google Energy language

Date: 2026-12-12 · Status: accepted · Supersedes the flat-surface, no-blur,
no-spring, and `Unbounded` font rules of [ADR-0005](0005-sosu-design-language.md)
while keeping the floating shell layout and calm lists.

## Context

Flat solid tinting misses Material 3 Expressive craft (dynamic M3 tokens,
shape morphing, spring physics) and Google's luminous blur/noise "Energy" look.

## Decision

1. Drive the entire UI via standard Material 3 dynamic tokens
   (`--md-sys-color-*`) generated from the playing cover, plus hue-shifted
   Energy glow tokens ("1 + 1 = 3").
2. Use atmospheric blur, micro-noise grain, and boundary-dissolved cover art on
   macro chrome (canvas, hero, panel, playing dock, titlebar pills); keep
   virtualized list rows opaque for 60 fps.
3. Bundle self-hosted **Google Sans Flex** (SIL OFL 1.1, 6 variable axes) as
   the single UI and display face, replacing `Unbounded`.
4. Adopt M3E shape morphing, Spatial/Effects springs, and a floating M3E
   window-controls pill with a directional hover energy ripple.

## Consequences

- Contrast guard (`>= 4.5:1`), `prefers-reduced-motion`, AMOLED pure-black
  mode, and 60 fps scroll budgets stay mandatory.
- Constitution 5.5 allows up to 600 ms for non-blocking ambient palette fades.
