# Component Rules

Status: `active`

## Where code goes

| Folder           | Holds                           | Example                     |
| ---------------- | ------------------------------- | --------------------------- |
| `src/elements`   | Business-agnostic primitives    | Button, Flexbox, Scrollable |
| `src/components` | App parts with business meaning | TrackList, PlayingBar       |
| `src/routes`     | Screens and their data wiring   | `library.tsx`               |

A primitive that knows what a track is does not belong in `elements`.

## Anatomy of a component

1. Props type named `Props`, exported only when a parent needs it.
2. Styles in a `styles` object at the top of the file; no style objects in JSX.
3. One default export; named exports for helpers and types.
4. Text through `t` from Lingui. Never call `invoke` directly (`bridge-*.ts`).
5. No `useEffect` to derive state that props already hold.

## Required states & M3E craft

Every interactive element handles default, hover, active, focus-visible,
selected, and disabled. A list row also handles playing.

- Focus ring: 2 px, offset 2 px, `primary` colour, never removed.
- Disabled: 38 % opacity, cursor default, no hover change.
- Selected: `primary-container` background, `on-primary-container` text.
- Playing: title in `primary`, `GRAD` optical lift, plus animated level mark.
- M3E states: interactive toggles and Play/Pause use shape morphing
  (`full <-> md`) with Spatial springs; text rows and nav items apply a subtle
  Google Sans Flex `GRAD` boost on hover/active/playing (zero reflow).

## List rows

- Height 40 px normal, 32 px compact; virtualised (60 fps budget).
- `backdrop-filter` blur and micro-noise are forbidden inside list rows.
- Double-click plays; single click selects; right-click opens context menu.
- Whole row is one tab stop group; arrow keys move, Enter plays.

## Empty, error & accessibility

- Empty: one icon, one sentence, one action. Error: summary, retry, log link.
- Never show raw error strings or stack traces. Every icon button needs
  `aria-label`. Headings stay ordered; colour is never the only signal.
- Contrast >= 4.5:1 for text, >= 3:1 for large text and icons.
