# Motion and Theming

Status: `partial` · Related: F05 covers and palette.

## Tokens

`src/m3-tokens.css` is the only source. Groups:

- `--surface`, `--surface-container`, `--surface-container-high`
- `--on-surface`, `--on-surface-variant`
- `--primary`, `--primary-container`, `--on-primary-container`
- `--outline`, `--error`, `--warning`
- `--radius-sm|md|lg|xl` = 8, 12, 16, 20 px
- `--elevation-1|2`
- `--shell-titlebar-height`, `--shell-sidebar-width`, `--shell-panel-width`,
  `--shell-playingbar-height`

A component may not hard-code a colour, radius or duration. If a value is
missing, add a token in the same change.

## Themes

- Light, dark and system. System is the default.
- Changing a theme does not reload the window.
- The album tint sits on top of a theme and must work in both.

## Album tint

- Source: the palette of the playing cover (F05).
- Only the now-playing panel by default; the whole window is a setting.
- The tint sets `--surface-container` and the accent. It never sets text or
  semantic colours.
- Contrast guard: if the resulting pair is under 4.5:1, step the surface until
  it passes.
- Transition: 200 ms cross-fade on colour only. No flash, no stale palette.

## Motion

| Action           | Duration | Curve               |
| ---------------- | -------- | ------------------- |
| Hover, focus     | 90 ms    | ease-out            |
| Panel open/close | 180 ms   | ease-in-out         |
| Route change     | 160 ms   | ease-out, fade only |
| Tint change      | 200 ms   | linear              |
| Toast in/out     | 150 ms   | ease-out            |

Rules:

- Nothing moves for longer than 400 ms.
- `prefers-reduced-motion` removes all transforms and keeps only a 60 ms fade.
- Animation never blocks input, and the result of an action shows at once.
- No parallax, no spring bounce on layout, no auto-playing video.
