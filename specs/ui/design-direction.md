# Design Direction

Status: `active` · Applies to every screen · Decision: ADR-0006 (evolves ADR-0005).

## Intent

Material 3 Expressive paired with Google's AI-Era "Energy" craft. Playing cover
art drives the entire UI's Material 3 dynamic color tokens. Atmospheric blur and
micro-noise grain dissolve hard seams on macro chrome; track lists stay calm.

## References

| Capture                                                        | Take from it                                |
| -------------------------------------------------------------- | ------------------------------------------- |
| [M3E Energy shell](../references/concept/m3e-energy-shell.jpg) | Living canvas, dissolved hero, Energy pills |
| [Window pill](../references/concept/window-controls-pill.jpg)  | M3E window shapes, hover energy ripple      |
| [songs](../references/sosu/shell-songs.jpg)                    | List row density and quality badge          |
| [album + panel](../references/sosu/shell-album-panel.jpg)      | Album hero structure and info layout        |
| [settings](../references/sosu/shell-settings.jpg)              | Settings nav, theme, zoom, app colour       |
| [YT Music home](../references/ytmusic/home.jpg)                | Home shelves and mood chips only            |

## Materials & Surfaces

- **Living Canvas**: subtly blurred + micro-grained Borealis wash tinted by the
  playing cover's M3 surface/energy tokens (`#000000` in AMOLED). Sidebar is flat
  with M3E wavy horizontal dividers between groups.
- **Floating Cards & Grounded Dock**: content (28) and right panel (28), 8 px gap.
  The bottom playing bar is grounded flush to the bottom edge (no hover-only
  mini-pill), transitioning vertically from 100 % `primary` at the floor to 5 %
  at its top edge with backdrop blur, micro-noise, and a calm breathing glow.
- **Frosted Energy Capsules** (`backdrop-filter` + fine SVG micro-noise grain):
  titlebar pills, breathing search pill (directional luminous edge glow on
  focus/query), dialogs.
- **Android Auto Right Panel**: rounded cover card with title and artist
  overlaid on softened lower art, hover artwork detail overlay, click-to-enlarge
  cover lightbox, slim progress + format badge, inline lyrics card (`RO` / synced
  actions), floating frosted tabs (`Info | Lyrics | Queue`), and About rows.
- **GPU Rule**: no `backdrop-filter` or micro-noise on virtualized track rows.

## Whole-UI M3 Dynamic Colour

- Playing cover generates the full `--md-sys-color-*` role set (`primary`,
  `secondary`, `tertiary`, `surface-container-*`, `on-surface`, `outline`) plus
  hue-shifted Energy stops (`energy-start`, `energy-end`, `energy-intersection`).
  Contrast guard (`>= 4.5:1`) applies everywhere, including art overlays.
- Semantic error/warning colours never take the cover palette.

## Type — Google Sans Flex (single self-hosted OFL variable font)

6 axes: `wght`, `wdth`, `opsz`, `slnt`, `ROND`, `GRAD`. Tabular figures on numbers.

| Role           | Size / line | Axis profile                                   |
| -------------- | ----------- | ---------------------------------------------- |
| Hero           | 56 / 56     | `wght 800, wdth 130, ROND 40, opsz 72`         |
| Title (screen) | 28 / 36     | `wght 700, wdth 108, ROND 50, opsz 36`         |
| Display (panel)| 22 / 28     | `wght 650, wdth 100, ROND 40, opsz 24`         |
| Body / Row     | 13 / 20     | `wght 420, ROND 20; GRAD +40 on hover/playing` |
| Label / Meta   | 11-12/14-16 | `wght 550, ROND 60`                            |

## M3E Shape Morphing & Window Controls

- **Morphing controls**: Play/Pause morphs squircle (paused) <-> circle (playing);
  active toggles morph `pill <-> md`. Wavy progress glows in a hue-shifted
  gradient while playing and flattens smoothly when paused.
- **Window Controls Pill**: single frosted pill holding Minimize (inverted
  triangle, `--md-sys-color-tertiary`), Maximize/Restore (morphs **Very Sunny**
  <-> **Bun**, `--md-sys-color-secondary`), Close (**4-sided Cookie**,
  `--md-sys-color-error`). Hover ripples that M3 role across the whole pill.

## Avoid

Heavy 1 px borders, harsh neon outlines, chalky linear tints, per-row blur,
hover-gated transport buttons, emoji, Sosu name/logo/Spots/Premium.
