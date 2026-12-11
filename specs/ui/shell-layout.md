# Shell Layout

Status: `active`, partly built · Owner: frontend
Related: F10 windows shell, ADR-0002.

## The window

```
┌──────────────────────────────────────────────────────────────┐
│ TitleBar 40px: menu · app name · (drag) · min max close      │
├───────────┬──────────────────────────────────┬───────────────┤
│ Sidebar   │ Header 48px: title · actions     │ Now Playing   │
│ 220px     ├──────────────────────────────────┤ 320px         │
│           │                                  │ ┌───────────┐ │
│ Library   │ Content (virtualised list)       │ │  Cover    │ │
│ Artists   │                                  │ └───────────┘ │
│ Playlists │                                  │ Title         │
│ Search    │                                  │ Artist        │
│ Stats     │                                  │ Format badge  │
│ Settings  │                                  │ Lyrics / Queue│
├───────────┴──────────────────────────────────┴───────────────┤
│ PlayingBar 72px: prev play next · progress · time · volume   │
└──────────────────────────────────────────────────────────────┘
```

## Rules

- The title bar spans the full width and sits above all columns. It is the only
  drag region together with the empty space around the window title.
- Sidebar is fixed 220 px. It can collapse to 64 px (icons only) below 1100 px
  of width.
- Now-playing panel is 320 px, and can be closed. Below 900 px it becomes an
  overlay opened from the playing bar.
- Playing bar is always visible. It never scrolls away.
- The content column is the only scrolling region. Sidebar and panel scroll
  inside themselves.
- Minimum window size: 780 x 520. Below that, the panel closes first, then the
  sidebar collapses.
- All sizes are tokens in `src/m3-tokens.css`: `--shell-titlebar-height: 40px`,
  `--shell-sidebar-width`, `--shell-panel-width`, `--shell-playingbar-height`.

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
