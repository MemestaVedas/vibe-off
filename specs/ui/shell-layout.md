# Shell Layout

Status: `active`, partly built · Owner: frontend
Related: F10 windows shell, ADR-0002, ADR-0006.

## The window

```
+----------------------------------------------------------------------+
| [App+Nav Pill]       (Energy Search Pill)      [Panel] [Min|Max|Cls] |
+-----------+------------------------------------+---------------------+
| Sidebar   | Content card (radius 28)           | Panel card (28)     |
| 220, flat | hero (dissolved) or page header    | [Info|Lyrics|Queue] |
| ~wavy~div | calm row cards or grid, scrolls    | Android Auto art +  |
| on canvas |                                    | lightbox, prog, lyr |
+-----------+------------------------------------+---------------------+
| Grounded PlayingBar (100% primary bottom -> 5% top fade + blur): bar |
+----------------------------------------------------------------------+
```

## Rules

- **Title Bar (44 px)**: full-width drag region holding three floating frosted
  capsules — `[App Menu + Back | Forward]`, center **Breathing Energy Search
  Pill** (`/search`), and right `[Panel toggle]` + **M3E Window Controls Pill**
  (`Minimize` tertiary / `Maximize` <-> `Restore` secondary / `Close` error).
- **Sidebar**: 220 px, flat directly on the living canvas with M3E wavy dividers
  between groups; collapses to 64 px below 1100 px.
- **Right Panel**: 320 px default, resizable via left handle (clamped so square
  art stays visible), closed by default, overlay below 900 px. Dedicated
  frosted top header (`Info | Lyrics | Queue`) sits above the content. `Info`
  holds a progressive-blur square art hero (hover details, click for cover
  lightbox), slim progress + format badge, inline lyrics, About.
- **Grounded Playing Bar**: flush to the bottom edge (always visible and
  directly clickable, no hover-only mini-pill). Seamless progressive-blur top
  fade from 100 % `primary` at the floor to 0-5 % at the top with breathing
  glow and micro-noise, morphing Play/Pause, and hue-shifted wavy progress.
- **Scrolling & Sizing**: content card is the main scroller; sidebar/panel
  scroll inside themselves. Min `780 x 520`. Tokens live in `src/m3-tokens.css`.

## States & Focus

| Region      | Empty                           | Loading                   | Error              |
| ----------- | ------------------------------- | ------------------------- | ------------------ |
| Content     | Short hint plus main action     | Skeleton rows, no spinner | Message plus retry |
| Now playing | "Nothing playing" and a hint    | —                         | —                  |
| Playing bar | Disabled controls, 0:00         | —                         | Disabled controls  |

Focus follows visual order: Title bar pills -> sidebar -> header actions ->
list -> now-playing panel -> playing bar.

## Checklist for a shell change

- [ ] Fits at `780 x 520`, `1280 x 800`, `1920 x 1080`
- [ ] Title bar drags cleanly; all pills and window controls click & focus
- [ ] No native frame after restart; content scrolls alone; `vp check` passes
