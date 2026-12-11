# UI Specs

The look and feel of the app, written before the code.

## Files

| File                                           | Covers                                 |
| ---------------------------------------------- | -------------------------------------- |
| [design-direction.md](design-direction.md)     | The visual language and its rules      |
| [shell-layout.md](shell-layout.md)             | The 3-column window and the title bar  |
| [component-rules.md](component-rules.md)       | How a component is built and behaves   |
| [motion-and-theming.md](motion-and-theming.md) | Tokens, colour, album tint, motion     |
| [library-views.md](library-views.md)           | Songs, Albums, Artists, Folders, Liked |

## When a UI change needs a spec

- A new screen, pane or route.
- A new component, or a new state on an existing one.
- A change to spacing, type, colour or motion that other screens inherit.
- A change to the shell.

A small fix (wrong padding, a missing hover state) needs no spec. Put it in the
tasklist under the feature it belongs to.

## How to write a UI spec

1. Copy `../templates/ui-change.md`.
2. Name the screen and the goal in one line.
3. Add an ASCII sketch of the layout with sizes.
4. List the states: empty, loading, error, hover, focus, selected, disabled.
5. List the tokens you use. If a token does not exist, say why you need it and
   add it to `src/m3-tokens.css`.
6. Name the check. For UI: `vp check`, plus a window screenshot for a shell
   change.

## Hard rules

- StyleX only. `rowGap` and `columnGap`, never `gap`.
- `@media` goes inside the property it changes.
- No hex colour in a component. Tokens only.
- Every string goes through Lingui.
- No emoji in the interface.
