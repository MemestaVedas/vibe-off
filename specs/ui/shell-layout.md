# Shell Layout

Status: `active` · Owner: frontend
Related: F10 windows shell, ADR-0002, ADR-0008.

## The window

```
+----------------------------------------------------------------------+
| [vibe-off]        [<|>] (Search songs, artists or albums)   [P][S]-[]x|
+----------------------------------------------------------------------+
| Sidebar   | Rounded Content Card               | Rounded Right Panel |
| 220, flat | hero (dissolved) or page header    | [Info|Lyrics|Queue] |
| Library   | calm row cards or grid, scrolls    | Square art + WxH    |
| Playlists | cleanly inside card bounds         | About / Lyrics / Q  |
+----------------------------------------------------------------------+
| [Art Title/Artist ♥ |   Shuffle Prev Play Next Repeat + Wavy   | Controls] |
+----------------------------------------------------------------------+
```

## Rules

- **Title Bar (48 px)**: full-width drag region on `--canvas`, holding left
  `[vibe-off]` menu trigger, center `< | >` history circles + flat Search pill
  (with `/` curtain shortcut), and right `[Panel] [Settings] [- | □ | ×]`.
  In **Fullscreen Stage mode**, floats over the stage with `[vibe-off]` +
  exit-fullscreen pill and window controls.
- **`/` Quick Search Curtain**: pressing `/` drops a top-anchored Living Flow
  search curtain over the shell with optional speech mic and Songs → Artists →
  Albums cascade.
- **Sidebar**: 220 px flat on `--canvas`, collapsible `Library` (Songs, Albums,
  Artists, Folders, Playlists, Liked) and `Playlists`; collapses to 64 px below
  1100 px.
- **Content & Right Panel Cards**: rounded (`--radius-lg`, 20 px) cards over
  `--canvas` with `8 px` gaps. Right panel is 320 px default, resizable via left
  handle, closed by default, overlay below 900 px.
- **Playing Bar**: full-width rounded card (`--radius-lg`, 76 px) tinted from
  the playing cover (`--tint-bar-bg`), always visible and directly clickable.
- **Scrolling & Sizing**: content and panel scroll cleanly inside their own
  cards without chrome overlap. Min `780 x 520`. Tokens in `src/m3-tokens.css`.

## States & Focus

| Region      | Empty                        | Loading                   | Error              |
| ----------- | ---------------------------- | ------------------------- | ------------------ |
| Content     | Short hint plus main action  | Skeleton rows, no spinner | Message plus retry |
| Now playing | "Nothing playing" and a hint | —                         | —                  |
| Playing bar | Disabled controls, 0:00      | —                         | Disabled controls  |

Focus follows visual order: Title bar -> sidebar -> header actions -> list ->
now-playing panel -> playing bar.

## Checklist for a shell change

- [ ] Fits at `780 x 520`, `1280 x 800`, `1920 x 1080`
- [ ] Title bar drags cleanly; all pills and window controls click & focus
- [ ] No native frame after restart; content scrolls alone; `vp check` passes
