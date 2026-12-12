# F05 — Covers and palette

Status: `partial` · Milestone M3 · Owner: frontend + Rust
Related: F02 metadata, UI `../ui/motion-and-theming.md`, ADR-0006.
Grid shapes: `../ui/library-views.md` (Albums, Artists).

## Problem

Cover art anchors the visual identity. The playing cover must drive the entire
UI's Material 3 color palette and atmospheric Energy without breaking contrast
or flickering.

## Scope

In: cover resolution order, thumbnails, M3 Expressive scheme + Energy palette
extraction, cached palette, whole-UI dynamic theme, fallback.
Out: cover download from internet, user cover upload, animated art.

## Requirements

- R-01 Cover lookup: embedded art, `cover.*`/`folder.*`, cache, placeholder.
- R-02 Thumbnails are generated once and cached at 96, 256 and 640 px.
- R-03 Missing cover shows the placeholder (not an error).
- R-04 Extract a Material 3 Expressive dynamic scheme (full `--md-sys-color-*`
  roles for dark, dark AMOLED, and light: primary/secondary/tertiary containers
  and tinted surface ladder) plus hue-shifted Energy stops (`energy-start`,
  `energy-end`, `energy-intersection` "1+1=3", `energy-wash`).
- R-05 Compute once per cover and store alongside the cache / DB.
- R-06 Apply full M3 token set within 120 ms of track change with a smooth
  non-blocking cross-fade; no flash or stale palette.
- R-07 Contrast guard enforces `>= 4.5:1` for text pairs and `>= 3:1` for large
  text/icons, including text over blurred or dissolved art.
- R-08 Greyscale or missing covers fall back to the App seed colour via the same
  M3 scheme generator.
- R-09 Whole-UI cover palette is **on by default**, with a Settings toggle to
  lock to the user's chosen App seed colour.
- R-10 Theme switches (Light/Dark/AMOLED) re-apply the active seed immediately;
  semantic error/warning and fixed window-control hover hues never tint.
- R-11 Artist tiles tint from their most common cover's M3 container role
  (fallback `surface-container`).

## Acceptance criteria

- AC-01 Play an album with art; the whole UI's M3 tokens and Energy aura shift.
- AC-02 Delete embedded art, keep `folder.jpg`; the same art and palette show.
- AC-03 Play a black-and-white cover; UI stays readable via App seed fallback.
- AC-04 Switch tracks 10 times quickly; no stale palette or drop below 60 fps.
- AC-05 Lock to App colour in Settings; UI returns to App seed M3 tokens at once.

## Technical notes

- Rust quantizes covers (e.g. 5-bit grid) and computes HCT / M3 Expressive
  tonal palettes plus hue-shifted Energy stops off the UI thread, returning
  typed JSON cached in SQLite and mapped directly onto `--md-sys-color-*`.
- Tasks: `T-323`, `T-324`, `T-325` (done), `T-326` (done) in `../TASKLIST.md`.
