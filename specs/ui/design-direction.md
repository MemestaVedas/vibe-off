# Design Direction

Status: `active` · Applies to every screen · Decision: ADR-0006 (evolves ADR-0005).

## Intent

Material 3 Expressive paired with Google's AI-Era "Energy" craft. Playing cover
art drives the entire UI's Material 3 dynamic color tokens. Atmospheric blur and
micro-noise grain dissolve hard seams on macro chrome; track lists stay calm.

## References

| Capture                                                        | Take from it                                  |
| -------------------------------------------------------------- | --------------------------------------------- |
| [M3E Energy shell](../references/concept/m3e-energy-shell.jpg) | Living canvas, dissolved panel, Borealis dock |
| [Window pill](../references/concept/window-controls-pill.jpg)  | M3E window shapes, hover energy ripple        |
| [songs](../references/sosu/shell-songs.jpg)                    | List row density and quality badge            |
| [album + panel](../references/sosu/shell-album-panel.jpg)      | Album hero structure and info layout          |
| [settings](../references/sosu/shell-settings.jpg)              | Settings nav, theme, zoom, app colour         |
| [YT Music home](../references/ytmusic/home.jpg)                | Home shelves and mood chips only              |

## Materials & Surfaces

- **Living Canvas**: subtly blurred + micro-grained Borealis wash tinted by the
  playing cover's M3 surface/energy tokens (`#000000` in AMOLED). Sidebar is flat.
- **Floating Cards**: content (28), right panel (28), playing dock (20), 8 px gap.
  Concentric nesting (`inner = max(outer - gap, 8)`). Depth uses M3 tonal steps
  and soft inner light sheen rather than harsh 1 px outlines.
- **Frosted Energy Capsules** (`backdrop-filter` + fine SVG micro-noise grain to
  prevent dark-mode banding): titlebar pills, breathing search pill (directional
  luminous edge glow on focus/query), playing dock (lit behind thumbnail), dialogs.
- **Boundary-Dissolved Art**: right-panel cover runs full-bleed at top and melts
  smoothly via multi-stop alpha mask + blurred/grained extension directly into
  the panel. Floating frosted tabs (`Info | Lyrics | Queue`) sit over top; 2-3
  lines of live synced lyrics float in the melt. Same dissolve on album/artist heroes.
- **GPU Rule**: no `backdrop-filter` or micro-noise on virtualized track rows.

## Whole-UI M3 Dynamic Colour

- Playing cover generates the full `--md-sys-color-*` role set (`primary`,
  `secondary`, `tertiary`, `surface-container-*`, `on-surface`, `outline`) plus
  hue-shifted Energy stops (`energy-start`, `energy-end`, `energy-intersection`
  "1+1=3" glow). Contrast guard (`>= 4.5:1`) applies everywhere, including art melts.
- Error/warning and fixed window-control hover hues never take the cover palette.

## Type — Google Sans Flex (single self-hosted OFL variable font)

6 axes: `wght`, `wdth`, `opsz`, `slnt`, `ROND`, `GRAD`. Tabular figures on numbers.

| Role            | Size / line | Axis profile                                   |
| --------------- | ----------- | ---------------------------------------------- |
| Hero            | 56 / 56     | `wght 800, wdth 130, ROND 40, opsz 72`         |
| Title (screen)  | 28 / 36     | `wght 700, wdth 108, ROND 50, opsz 36`         |
| Display (panel) | 22 / 28     | `wght 650, wdth 100, ROND 40, opsz 24`         |
| Body / Row      | 13 / 20     | `wght 420, ROND 20; GRAD +40 on hover/playing` |
| Label / Meta    | 11-12/14-16 | `wght 550, ROND 60`                            |

## M3E Shape Morphing & Window Controls

- **Morphing controls**: Play/Pause morphs squircle/4-sided cookie (paused) <->
  circle (playing); active toggles morph `pill <-> md`. Wavy progress glows in a
  hue-shifted two-stop gradient while playing and flattens smoothly when paused.
- **Window Controls Pill**: single frosted pill holding Minimize (M3E inverted
  triangle, emerald), Maximize/Restore (morphs **Very Sunny** amber <-> **Bun**
  terracotta), Close (**4-sided Cookie**, crimson). Hover triggers a translucent
  luminous energy ripple sweeping across the pill from the hovered icon + pill tooltip.

## Avoid

Heavy 1 px borders, harsh neon outlines, chalky linear tints, per-row blur,
emoji, Sosu name/logo/Spots/Premium.
