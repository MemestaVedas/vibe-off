# ADR-0002 — Frameless window with our own title bar

Date: 2026-12-11 · Status: accepted

## Context

The app needs a seamless Material 3 surface. A native Windows title bar breaks
the colour and the layout. Tauri can run a window without decorations and let
the frontend draw the bar.

A frameless window cannot show a native menu bar.

## Decision

1. `decorations(false)` in `src-tauri/src/main.rs`.
2. Our own `src/components/TitleBar.tsx`, 40 px high, draggable, with minimise,
   maximise/restore and close.
3. The app menu opens as a popup from the title bar through a command, instead
   of a native menu bar.
4. The window-state plugin must not restore the `DECORATIONS` flag. Restoring it
   brings back a thin native frame above our bar.

## Consequences

- We own resize edges and drag behaviour. Both need testing on Windows.
- Keyboard access to the menu must be built by us.
- The app looks the same on every Windows theme.
