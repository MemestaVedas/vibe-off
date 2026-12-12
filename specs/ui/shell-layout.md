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
| on living | calm row cards or grid, scrolls    | full-bleed cover    |
| canvas    |                                    | melt + 2-3L lyrics  |
+-----------+------------------------------------+---------------------+
| Borealis Dock 72 (20): cover bleed | morph Play + wavy bar | vol     |
+----------------------------------------------------------------------+
```

## Rules

- **Title Bar (40 px)**: full-width drag region holding three floating frosted
  capsules — `[App Menu + Back | Forward]`, the center **Breathing Energy Search
  Pill** (glowing edge on focus/query; opens `/search`), and right `[Panel
toggle]` + **M3E Window Controls Pill** (`Minimize` triangle / `Maximize` Very
  Sunny <-> `Restore` Bun / `Close` 4-sided Cookie, with hover energy ripple).
- **Sidebar**: 220 px, flat directly on the living canvas; collapses to 64 px
  icons below 1100 px. Order: Home, Statistics, Library group with counts (Songs,
  Albums, Artists, Folders, Playlists, Liked), user playlists, bottom Settings.
- **Right Panel**: 320 px, closed by default, overlay below 900 px. Frosted tabs
  (`Info | Lyrics | Queue`) float over full-bleed dissolved cover art, 2-3 line
  live synced lyrics peek, and translucent tonal About rows.
- **Borealis Playing Dock**: 72 px, always visible, frosted micro-noise capsule
  lit by blurred cover bleed, morphing Play/Pause, hue-shifted wavy progress,
  and optional 2-3 line floating lyrics whisper when the right panel is closed.
- **Scrolling & Sizing**: content card is the main scroller; sidebar/panel
  scroll inside themselves. Min window `780 x 520` (panel closes, then sidebar
  collapses). Sizes live in `src/m3-tokens.css` (`--shell-*`).

## States & Focus

| Region      | Empty                        | Loading                   | Error              |
| ----------- | ---------------------------- | ------------------------- | ------------------ |
| Content     | Short hint plus main action  | Skeleton rows, no spinner | Message plus retry |
| Now playing | "Nothing playing" and a hint | —                         | —                  |
| Playing bar | Disabled controls, 0:00      | —                         | Disabled controls  |

Focus follows visual order: Title bar pills -> sidebar -> header actions ->
list -> now-playing panel -> playing dock.

## Checklist for a shell change

- [ ] Fits at `780 x 520`, `1280 x 800`, `1920 x 1080`
- [ ] Title bar drags cleanly; all pills and window controls click & focus
- [ ] No native frame after restart; content scrolls alone; `vp check` passes
