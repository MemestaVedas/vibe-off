# Shell Layout

Status: `active`, partly built · Owner: frontend
Related: F10 windows shell, ADR-0002.

## The window

```
+--------------------------------------------------------------------+
| TitleBar 40: back fwd  (search pill)  panel-toggle   min max close |
+-----------+----------------------------------+---------------------+
| Sidebar   | Content card (radius 28)         | Panel card (28)     |
| 220, flat | hero or page header              | tabs: Info Lyrics   |
| on canvas | row cards or grid, scrolls       |       Queue         |
|           |                                  | art, About list     |
+-----------+----------------------------------+---------------------+
|   PlayingBar card 72 (20): track | transport + wavy progress | vol |
+--------------------------------------------------------------------+
```

## Rules

- The title bar spans the full width, is the drag region, and holds back,
  forward, the search pill and the panel toggle (ADR-0002 still holds).
  Search results open the `/search` route; the pill does not drop a menu.
- Sidebar is 220 px, flat on the canvas. It collapses to 64 px (icons only)
  below 1100 px. Order: Home, Statistics, then a Library group with counts
  (Songs, Albums, Artists, Folders, Playlists, Liked), then user playlists.
  Settings opens the dialog from the bottom of the sidebar.
- The panel card is 320 px, closed by default, opened from the title bar. Tabs:
  Info, Lyrics, Queue. Below 900 px it is an overlay.
- The playing bar is always visible, tinted by the cover, never scrolls away.
- The content card is the only scrolling region. Sidebar and panel scroll
  inside themselves.
- Minimum window size: 780 x 520. Below that, the panel closes first, then the
  sidebar collapses.
- All sizes are tokens in `src/m3-tokens.css`: `--shell-titlebar-height`,
  `--shell-sidebar-width`, `--shell-panel-width`, `--shell-playingbar-height`,
  `--shell-gap`.

## States

| Region      | Empty                           | Loading                   | Error              |
| ----------- | ------------------------------- | ------------------------- | ------------------ |
| Content     | Short hint plus the main action | Skeleton rows, no spinner | Message plus retry |
| Now playing | "Nothing playing" and a hint    | —                         | —                  |
| Playing bar | Disabled controls, 0:00         | —                         | Disabled controls  |
| Sidebar     | Always shows all entries        | —                         | —                  |

## Focus order

Title bar buttons → sidebar → header actions → list → now-playing panel →
playing bar. Tab never jumps from the list into the panel before the bar; order
follows the visual order, left to right, top to bottom.

## Checklist for a shell change

- [ ] Fits at 780 x 520, 1280 x 800, 1920 x 1080
- [ ] Title bar still drags, and buttons still click
- [ ] No native frame appears after a restart
- [ ] Content scrolls alone; the bar stays put
- [ ] Focus ring visible on every control
- [ ] `vp check` passes
