# Shell Layout

Status: `active`, partly built · Owner: frontend
Related: F10 windows shell, ADR-0002, ADR-0006.

## The window

```
+----------------------------------------------------------------------+
| [vibe-off] [<|>]     (Energy Search Pill)      [Panel] [Min|Max|Cls] |
| ~~~~~~~~~~~~~~~~ top progressive blur veil (64 px) ~~~~~~~~~~~~~~~~~ |
| Sidebar   | Edge-to-edge Content               | Edge-to-edge Panel  |
| 220, flat | hero (dissolved) or page header    | [Info|Lyrics|Queue] |
| ~wavy~div | calm row cards or grid, scrolls    | Android Auto art +  |
| on canvas | underneath top & bottom blurs      | lightbox, prog, lyr |
| ~~~~~~~~~~~~~~~~ bottom progressive blur mist ~~~~~~~~~~~~~~~~~~~~~~ |
|              [Floating PlayingBar capsule over bottom mist]          |
+----------------------------------------------------------------------+
```

## Rules

- **Title Bar (48 px, fixed floating)**: full-width transparent drag region
  floating over a top progressive blur veil (`64 px`), holding standalone
  frosted capsules — `[vibe-off]` app-name pill + sibling `[< | >]` history
  pill, center **Breathing Energy Search Pill** (`/search`), and right
  `[Panel toggle]` + **M3E Window Controls Pill** (`Minimize` tertiary /
  `Maximize` <-> `Restore` secondary / `Close` error). In **Fullscreen Stage
  mode**, the overlay extends edge-to-edge (`inset: 0`) under the same
  floating drag bar, keeping only the top-left `vibe-off` app-name pill +
  exit-fullscreen pill and the top-right M3E Window Controls pill (hiding
  `< >`, Search, and the right-panel toggle).
- **Sidebar**: 220 px, flat directly on the living canvas with M3E wavy dividers
  between groups and top/bottom clearance under the floating chrome; collapses
  to 64 px below 1100 px.
- **Right Panel**: 320 px default, flush edge-to-edge vertically, resizable via
  left handle (clamped so square art stays visible), closed by default, overlay
  below 900 px. Dedicated frosted top header (`Info | Lyrics | Queue`) floats
  below the top window controls above the edge-to-edge content. `Info` holds a
  progressive-blur square art hero (hover details, click for cover lightbox),
  slim progress + format badge, inline lyrics, About.
- **Floating Playing Bar**: anchored above the bottom edge over a seamless
  bottom progressive-blur mist (always visible and directly clickable, no
  hover-only mini-pill), with breathing bloom, cover bleed, micro-noise,
  morphing Play/Pause, and hue-shifted wavy progress.
- **Scrolling & Sizing**: edge-to-edge content and panel scroll cleanly beneath
  the top and bottom progressive blurs with safe top/bottom clearances; sidebar
  scrolls inside itself. Min `780 x 520`. Tokens live in `src/m3-tokens.css`.

## States & Focus

| Region      | Empty                        | Loading                   | Error              |
| ----------- | ---------------------------- | ------------------------- | ------------------ |
| Content     | Short hint plus main action  | Skeleton rows, no spinner | Message plus retry |
| Now playing | "Nothing playing" and a hint | —                         | —                  |
| Playing bar | Disabled controls, 0:00      | —                         | Disabled controls  |

Focus follows visual order: Title bar pills -> sidebar -> header actions ->
list -> now-playing panel -> playing bar.

## Checklist for a shell change

- [ ] Fits at `780 x 520`, `1280 x 800`, `1920 x 1080`
- [ ] Title bar drags cleanly; all pills and window controls click & focus
- [ ] No native frame after restart; content scrolls alone; `vp check` passes
