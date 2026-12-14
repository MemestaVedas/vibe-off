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
- **Edge-to-Edge Shell & 2-Tier Progressive Edge Blurs**: content and right panel
  run flush edge-to-edge from top (`0`) to bottom (`0`) beneath a 2-tier top
  progressive blur veil (`6 px` wide feather + `20 px` deep core) and a 2-tier
  bottom progressive blur mist, with subtle hairline separators instead of outer
  card frames. Floating frosted titlebar pills (`vibe-off` app pill, `< >`
  history pill, Search pill, Window Controls pill) and the floating bottom
  playing dock sit cleanly above those progressive blurs.
- **Zero-Cost 2-Band Pre-Baked Progressive Blur**: `src/lib/progressive-blur.ts`
  and `useProgressiveBlur` bake `softUrl` (`192x192`, `5 px`) and `deepUrl`
  (`128x128`, `18 px`) once per cover URL and cache them in memory, giving
  smooth multi-band transitions on the Fullscreen Stage, Right Panel cover hero,
  and Collection/Artist heroes with zero per-frame blur cost.
- **Android Auto Right Panel**: edge-to-edge square cover hero with title and
  artist overlaid on softened lower art via the 2-band pre-baked progressive
  blur, hover artwork detail overlay, click-to-enlarge cover lightbox, slim
  progress + format badge, inline lyrics card (`RO` / synced actions), floating
  frosted tabs (`Info | Lyrics | Queue`), and About rows.
- **Fullscreen Stage**: edge-to-edge album artwork layered beneath the 2-band
  bottom-centered hemisphere/dome progressive cover blur and cosine-eased
  `--md-sys-color-primary` mist (low at the left/right edges, peaking in the
  middle), with all foreground text, badges, scrubber, and transport icons
  rendered in `--md-sys-color-on-primary` to maintain `>= 4.6:1` contrast.
  Default view centers the artist pill, hero title, transport/panel toggles
  (`Lyrics`, `Queue`, `Shuffle`, `Previous`, `Play/Pause`, `Next`, `Repeat`,
  `Volume`), and scrubber over the lower mist; opening **Lyrics** or **Queue**
  reserves the left `50 %` for the seamless compressed artwork + controls while
  feathering cleanly into solid `--md-sys-color-primary` on the right so the
  Lyrics/Queue pane never overlaps the album art.
- **GPU Rule**: no `backdrop-filter` or micro-noise on virtualized track rows.

## Whole-UI M3 Dynamic Colour

- Playing cover generates the full `--md-sys-color-*` role set (`primary`,
  `secondary`, `tertiary`, `surface-container-*`, `on-surface`, `outline`) plus
  hue-shifted Energy stops (`energy-start`, `energy-end`, `energy-intersection`).
  Contrast guard (`>= 4.5:1`) applies everywhere, including art overlays.
- Semantic error/warning colours never take the cover palette.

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
