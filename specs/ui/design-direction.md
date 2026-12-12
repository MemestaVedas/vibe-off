# Design Direction

Status: `active` · Applies to every screen · Decision: ADR-0005.

## Intent

Material 3 Expressive on a dark canvas. The cover colours the whole window.
Panels float as rounded cards. Hero headers are big and loud, lists are calm.

## References

| Capture                                                   | Take from it                             |
| --------------------------------------------------------- | ---------------------------------------- |
| [songs](../references/sosu/shell-songs.jpg)               | Shell, tinted playing row, tinted bar    |
| [album + panel](../references/sosu/shell-album-panel.jpg) | Album hero, row cards, info panel        |
| [artist](../references/sosu/shell-artist.jpg)             | Artist hero with the wide display title  |
| [settings](../references/sosu/shell-settings.jpg)         | Settings dialog, theme, app colour, zoom |
| [YT Music home](../references/ytmusic/home.jpg)           | Home shelves and mood chips only         |

Library grids keep `library-views.md`. YT Music gives structure, not colour.

## Surfaces

- Canvas: the darkest layer. The sidebar sits flat on it, with no card.
- Floating cards on the canvas: content (radius 28), now-playing panel (28),
  playing bar (20). 8 px between cards.
- One nesting level only: a card may hold row cards (radius 12). Nothing deeper.
- Depth is a colour step, not a border. No 1 px outlines. One soft shadow.
- Dialogs: radius 28, scrim on the canvas, left nav plus grouped rows.

## Tint

- The playing cover sets the accent, the playing bar and the hero of the open
  album or artist. Rules and contrast guard: `motion-and-theming.md`.
- Hero: a fade from tint to the content surface over about 280 px. It is the
  only gradient allowed. Row cards below it use a tint step.
- Text over art is allowed in a hero only. The art fades to the tint before
  the text, and the contrast guard applies to the title.

## Type

| Role                | Size / line | Weight | Face    |
| ------------------- | ----------- | ------ | ------- |
| Hero (artist/album) | 56 / 56     | 800    | display |
| Title (screen)      | 28 / 36     | 700    | system  |
| Display (panel)     | 22 / 28     | 600    | system  |
| Body                | 13 / 20     | 400    | system  |
| Label               | 12 / 16     | 500    | system  |
| Meta (badge)        | 11 / 14     | 500    | system  |

Display face: wide, heavy, italic, uppercase, one or two lines. Numbers use
tabular figures. A count sits beside the title in a lighter weight.

## Shape and controls

- Radii: pill 999, card 28 or 20, row card 12, input 8, art 12.
- Search is a pill field. Back and forward are round buttons.
- The primary action is a tinted pill with a dark label. Secondary actions are
  round icon buttons. Play-pause is a filled circle in the accent.
- Progress is a thin track with a wavy played part while playing.
- Rating is five outlined circles. Quality is one small badge (Hi-Res).
- Space: 4 px base; steps 4, 8, 12, 16, 24, 32, 48. Rows: 40 normal, 32 compact.

## Colour and icons

- Roles, not values (`m3-tokens.css`). One accent. Nothing else is coloured.
- Error and warning never take the tint.
- Themes: light, dark, dark with pure black (AMOLED).
- One icon family, 20 px, filled when active. 28 px minimum hit area. A tooltip
  on every icon except play and close.

## Avoid

Glass blur, neon glow, more than two accents on a screen, motion that delays an
action, Sosu's name, logo, Spots and Premium entries.
