# Design Direction

Status: `active` · Applies to every screen.

## Intent

Material 3 Expressive, made quiet. The cover art is the only loud element. The
rest is a calm surface with clear type and generous spacing.

We borrow Sosu's capability, not Sosu's look.

## Shape and depth

- Corner radius: 8 px for rows and inputs, 12 px for cards, 16 px for panels,
  20 px for dialogs. Never mix two radii in one group.
- Depth comes from one soft shadow level plus a surface tint, not from borders.
- No 1 px outlines on cards. Use a surface colour step.

## Type

| Role                        | Size / line | Weight                    |
| --------------------------- | ----------- | ------------------------- |
| Display (now playing title) | 22 / 28     | 600                       |
| Title (screen heading)      | 18 / 24     | 600                       |
| Body                        | 13 / 20     | 400                       |
| Label (buttons, tabs)       | 12 / 16     | 500                       |
| Meta (format badge, counts) | 11 / 14     | 500, letter-spaced 0.02em |

Numbers use tabular figures so durations do not shift while playing.

## Space

4 px base. Steps: 4, 8, 12, 16, 24, 32, 48.

Row height: 40 px normal, 32 px compact. Header: 48 px. Title bar: 40 px.

## Colour

- Roles, not values: `surface`, `surface-container`, `on-surface`,
  `on-surface-variant`, `primary`, `primary-container`, `outline`,
  `error`.
- One accent for selection and for the play action. Nothing else is coloured.
- Semantic colour beats album tint. Error and warning never take the tint.

## Density

- Density is a setting: normal or compact. It changes row height and padding
  only, never type size.
- Lists are virtualised. A change that breaks virtualisation is refused.

## Iconography

- One family, 20 px, 1.5 px stroke. Filled when active, outlined when not.
- Icons do not sit alone in a clickable area smaller than 28 px.
- No icon without a tooltip unless the meaning is universal (play, close).

## What to avoid

- Gradients as backgrounds. Glass blur. Neon glow.
- Cards inside cards.
- More than two accent colours on one screen.
- Animation that delays an action.
