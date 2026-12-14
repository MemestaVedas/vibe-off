# Motion and Theming

Status: `active` · Related: F05 covers and palette, ADR-0006.

## Tokens (`src/m3-tokens.css` — single source)

- **M3 Color Roles**: `--md-sys-color-primary*`, `secondary*`, `tertiary*`,
  `surface`, `surface-container-{lowest,low,default,high,highest}`,
  `on-surface*`, `outline*`, `error`, plus `--canvas`.
- **Energy & Materials**: `--md-sys-color-energy-start`,
  `--md-sys-color-energy-end`, `--md-sys-color-energy-intersection`,
  `--md-sys-color-energy-wash`, `--surface-blur`, `--noise-opacity`.
- **Shape & Shell**: `--radius-{sm,md,lg,xl,pill}` (8, 12, 20, 28, 9999 px),
  `--shell-{titlebar-height,sidebar-width,panel-width,playingbar-height,gap}`.
- **M3E Motion**: `--motion-spring-spatial-{fast,default}`,
  `--motion-spring-effects-{fast,default}`, `--motion-duration-ambient`.

A component never hard-codes a colour, radius, blur, or duration; add missing
tokens in the same change.

## Themes & Whole-UI Dynamic Colour

- Light, Dark, Dark Pure Black (AMOLED), and System (default). Changing theme
  never reloads the window. Zoom scales 50-200 % (`Ctrl +`, `Ctrl -`, `Ctrl 0`).
- **Whole-UI Cover Palette**: the playing cover drives **all** `--md-sys-color-*`
  and `--md-sys-color-energy-*` tokens across the whole window (F05) by default.
  Settings lets the user lock to one of 8 App seed colours instead. Nothing
  playing or greyscale covers route through the App seed via the same generator.
- **Window Controls & Guard**: Minimize (`tertiary`) and Maximize/Restore
  (`secondary`) follow the live M3 cover scheme; Close (`error`) and semantic
  warnings stay fixed. Text/surface pairs enforce `>= 4.5:1` (`>= 3:1` large).

## M3E Motion Physics

| Action                          | Token / Curve             | Duration |
| ------------------------------- | ------------------------- | -------- |
| Hover, `GRAD` optical lift      | Effects fast (no bounce)  | 100 ms   |
| Shape morph, Play/Pause toggle  | Spatial fast (overshoot)  | ~220 ms  |
| Window-pill hover energy ripple | Effects default (radial)  | ~240 ms  |
| Panel / lightbox open-close     | Spatial default           | ~300 ms  |
| Route change                    | Ease-out opacity fade     | 160 ms   |
| Whole-UI M3 & aura cross-fade   | Non-blocking ambient fade | 450 ms   |
| Grounded bar breathing glow     | Non-blocking ambient loop | 6 s      |

Rules: interactive transitions <= 400 ms, ambient fades <= 600 ms.
`prefers-reduced-motion` disables transforms, spring overshoot, wave motion,
breathing loops, and ripples, keeping only a 60 ms fade. Never block input.
