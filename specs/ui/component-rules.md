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
2. Styles in a `styles` object at the top of the file. No style object inside
   JSX.
3. One default export. Named exports for helpers and types.
4. Text through `t` from Lingui.
5. No `invoke`. Use a `src/lib/bridge-*.ts` helper.
6. No `useEffect` to derive state that props already hold.

## Required states

Every interactive element handles: default, hover, active, focus-visible,
selected, disabled. A list row also handles playing.

- Focus ring: 2 px, offset 2 px, `primary` colour, never removed.
- Disabled: 38 % opacity, cursor default, no hover change.
- Selected: `primary-container` background, `on-primary-container` text.
- Playing: title in `primary`, plus a small animated level mark.

## List rows

- Height 40 px normal, 32 px compact.
- Columns: index or art, title plus artist, album, format badge, duration.
- Double-click plays. Single click selects. Right-click opens the menu.
- The whole row is one tab stop group; arrow keys move, Enter plays.
- Virtualised. Any new row feature must keep the row cheap to render.

## Empty and error states

- Empty: one icon, one sentence, one action button.
- Error: what failed, one sentence, a retry button, and a link to the log.
- Never show a raw error string or a stack trace.

## Accessibility

- Every icon-only button has an `aria-label`.
- Headings follow order. No skipped level.
- Colour is never the only signal; add an icon or text.
- Contrast at least 4.5:1 for text, 3:1 for large text and icons.
