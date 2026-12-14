# Design Direction

Status: `active` · Applies to every screen · Decision: ADR-0008 (evolves ADR-0005/0006).

## Intent

1-to-1 Sosu Music desktop craft paired with cover-driven Material 3 dynamic
colors and self-hosted **Google Sans Flex**. Main views sit in clean floating
rounded cards over a flat canvas; Fullscreen Vocal Stage keeps its M3 Stage.

## References

| Capture                                                        | Take from it                                |
| -------------------------------------------------------------- | ------------------------------------------- |
| [songs](../references/sosu/shell-songs.jpg)                    | Title bar, sidebar, list row density, bar   |
| [album + panel](../references/sosu/shell-album-panel.jpg)      | Album hero, right Info panel + About card   |
| [artist](../references/sosu/shell-artist.jpg)                  | Artist hero, faded art, action pills        |
| [settings](../references/sosu/shell-settings.jpg)              | Settings nav, theme, AMOLED, zoom, palette  |
| [liked](../references/sosu/liked-page.webp)                    | Liked header, empty state, heart column     |
| [YT Music home](../references/ytmusic/home.jpg)                | Home shelves and mood chips only            |

## Materials & Surfaces

- **Flat Canvas & Rounded Cards**: `--canvas` (`#16151a` dark, `#000000`
  AMOLED) holds the Sidebar, rounded Content card (`--radius-lg`), optional
  Right Panel card, and full-width cover-tinted Playing Bar card.
- **Sosu Right Panel**: `[Info | Lyrics | Queue]` header pills + close `×`.
  `Info` displays the rounded square cover with resolution pill (`W × H`),
  lightbox on click, and the `About` metadata card below.
- **Sosu Playing Bar**: solid cover-tinted bar (`--tint-bar-bg`), square art +
  title/artist + Heart toggle on left, circular primary Play/Pause + wavy
  primary scrubber in center, Stage/Lyrics/Queue/Volume on right.
- **`/` Living Flow Search Curtain**: top-anchored Gemini/Google Search curtain
  with voice mic input (configurable, on by default), first-run tip, fuzzy
  spaced-letter matching, and Songs → Artists → Albums cascade.
- **Fullscreen Stage (F11)**: keeps the 2-band pre-baked progressive blur dome
  (`src/lib/progressive-blur.ts`) and `--md-sys-color-primary` mist.
- **GPU Rule**: no `backdrop-filter` or micro-noise on virtualized track rows.

## Whole-UI M3 Dynamic Colour

- Playing cover drives `--md-sys-color-*` roles and `--tint-bar-bg` across the
  window (F05), or locks to one of 8 App seed colours in Settings.
- Text/surface pairs enforce `>= 4.5:1` (`>= 3:1` large); semantic error stays fixed.

## Type — Google Sans Flex (single self-hosted OFL variable font)

6 axes: `wght`, `wdth`, `opsz`, `slnt`, `ROND`, `GRAD`. Tabular figures on numbers.
`src/lib/font-expression.ts` adapts `ROND`, `wght`, `wdth`, and `slnt` on heroes
and cards by mood keywords or imported pack `fontAxes` (e.g., Printemps vs BiBi
vs lily white).

| Role            | Size / line | Axis profile                          |
| --------------- | ----------- | ------------------------------------- |
| Hero            | 44-56 / 1.05| Dynamic `wght/wdth/ROND/slnt` + `opsz`|
| Title (screen)  | 28 / 36     | `wght 700, wdth 108, ROND 50, opsz 36`|
| Display (panel) | 20 / 26     | `wght 650, wdth 100, ROND 40, opsz 24`|
| Body / Row      | 13 / 20     | `wght 420, ROND 20`                   |
| Label / Meta    | 11-12/14-16 | `wght 550, ROND 50`                   |

## Avoid

Heavy outer chrome blurs on main shell, Sosu name/logo/Spots/Premium, writing
caches into user music folders.
