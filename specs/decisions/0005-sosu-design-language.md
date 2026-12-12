# ADR-0005 — Adopt the Sosu design language

Date: 2026-12-12 · Status: accepted · Supersedes the "not Sosu's look" stance
in `ui/design-direction.md` and `product/vision.md`.

## Context

The owner chose the look of the new reference captures
(`references/sosu/shell-*.jpg`, `references/ytmusic/home.jpg`) as the target.
The old direction rejected gradients, text on art and nested cards. Those rules
forbid what the captures show.

## Decision

1. Copy the look: floating rounded panels, a whole-window cover tint, hero
   headers, pill controls, a wavy progress bar. Rules are in
   `ui/design-direction.md`.
2. Keep our own name, icon, strings and sidebar entries. Social, Premium and
   Spots stay out of scope (parity matrix).
3. Bundle one display typeface for hero titles. It must be OFL-licensed,
   subset to Latin, self-hosted, under 60 KB. Body text stays on the system
   font. The face is picked in T-801.

## Consequences

- The constitution still holds. Colour, radius and duration stay tokens.
- A tint on every surface raises the contrast risk. The guard in
  `ui/motion-and-theming.md` is mandatory.
- Old rules that conflict were edited in place, not kept as history.
