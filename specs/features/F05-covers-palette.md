# F05 — Covers and palette

Status: `partial` · Milestone M3 · Owner: frontend + Rust
Related: F02 metadata, UI `../ui/motion-and-theming.md`.
Grid and tile shapes: `../ui/library-views.md` (Albums, Artists), captures in
`../references/sosu/`.

## Problem

Cover art is the main visual anchor. The shell must take its colour from the
current cover, the way Sosu does, without breaking contrast or flickering.

## Scope

In: cover resolution order, thumbnails, palette extraction, cached palette,
themed shell, fallback.

Out: cover download from the internet, user cover upload, animated art.

## Requirements

- R-01 Cover lookup order: embedded art, then `cover.*` or `folder.*` in the
  album folder, then an app cache file, then a placeholder.
- R-02 Thumbnails are generated once and cached at 96, 256 and 640 px.
- R-03 A missing cover shows the placeholder. It is not an error.
- R-04 The palette holds at least three colours: dominant, muted and accent.
- R-05 The palette is computed once per cover and stored next to the cache file.
- R-06 The shell applies the palette within 120 ms of the track change. No flash
  of the old palette.
- R-07 Text on a tinted surface keeps a contrast ratio of at least 4.5:1. The
  accent is darkened or lightened until it passes.
- R-08 A grey or single-colour cover falls back to the default theme palette.
- R-09 The tint follows the playing track only when the setting is on. Default:
  on for the now-playing panel, off for the whole app.
- R-10 Changing the theme restores default colours. The palette never overrides
  semantic colours such as error or warning.
- R-11 The artist tile takes its tint from the palette of the artist's most
  common album cover. If extraction fails, the tile uses `surface-container`,
  not a random colour.

## Acceptance criteria

- AC-01 Play an album with embedded art. The panel shows the art and the accent
  colour changes.
- AC-02 Delete the embedded art, keep `folder.jpg`. The same art shows.
- AC-03 Play a black-and-white cover. The UI stays readable and no colour is
  forced.
- AC-04 Change tracks 10 times quickly. No stale palette appears, and no frame
  drops below 60 fps.
- AC-05 Turn the tint off. Colours return to the theme at once.

## Technical notes

- Extraction runs in Rust, not on the UI thread, and returns the palette as
  JSON. Cache it in the DB so a repeat play is instant.
- Quantise to a small bucket grid (for example 5-bit per channel) before picking
  the dominant colour, so one bright pixel cannot win.
- Convert to OKLCH for the tint, then map back to our tokens.

## Tasks

- T-323 cover resolution order — open
- T-324 palette extraction — open
- T-325 shell tint and contrast guard — open
- T-326 fallback palette — open

## Open questions

- Should the whole window tint, or only the now-playing panel? Default: panel
  first, whole window as an option.
