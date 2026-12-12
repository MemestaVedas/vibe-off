# Motion and Theming

Status: `partial` · Related: F05 covers and palette.

## Tokens

`src/m3-tokens.css` is the only source. Groups:

- `--surface`, `--surface-container`, `--surface-container-high`, `--canvas`
- `--on-surface`, `--on-surface-variant`
- `--primary`, `--primary-container`, `--on-primary-container`
- `--outline`, `--error`, `--warning`
- `--radius-sm|md|lg|xl` = 8, 12, 20, 28 px
- `--elevation-1|2`
- `--shell-titlebar-height`, `--shell-sidebar-width`, `--shell-panel-width`,
  `--shell-playingbar-height`

A component may not hard-code a colour, radius or duration. If a value is
missing, add a token in the same change.

## Themes

- Light, dark and system. System is the default. Dark has a pure-black option.
- Changing a theme does not reload the window.
- App colour: a choice of 8 seed colours that sets the base scheme when no cover
  plays. A zoom setting scales the whole UI (50-200 %, Ctrl +, Ctrl -, Ctrl 0).

## Cover tint

- Source: the palette of the playing cover (F05). Fallback: the app colour.
- It tints the accent, the playing bar, the playing row, and the hero of the
  open album or artist. It works on top of every theme.
- It never sets text or semantic colours.
- Contrast guard: if a text pair is under 4.5:1, step the surface until it
  passes. Hero titles and the playing bar are checked the same way.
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
