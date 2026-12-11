# Sosu Reference Captures

Screen captures of the installed reference app, Sosu Music 0.5.1, at 1600 x 900.
They are facts to read, not designs to copy. The rules that turn them into our
UI live in `../../ui/library-views.md`.

| File                                   | Screen  | Count in the capture |
| -------------------------------------- | ------- | -------------------- |
| [songs-table.webp](songs-table.webp)   | Songs   | 2 996                |
| [albums-grid.webp](albums-grid.webp)   | Albums  | 231                  |
| [artists-grid.webp](artists-grid.webp) | Artists | 236                  |
| [folders-grid.webp](folders-grid.webp) | Folders | 289                  |
| [liked-page.webp](liked-page.webp)     | Liked   | 0, empty state       |

All five share one shell: a 240 px sidebar with a logo, a few top entries, then
a `Library` group with a count per row, then a `Playlists` group. Across the top
is a bar with back and forward buttons, a search field that reads "Search songs,
artists or albums", and on the right three account or layout icons and the
window buttons.

The capture shows 2 996 songs, so it is the same library as on this machine.
That is why the numbers in the specs match the real library.

## How to use them

- Read a capture when a requirement is vague about what sits where.
- Do not copy the purple accent, the type scale or the account icons. Those are
  Sosu's look, and `../../ui/design-direction.md` rejects it.
- Do not add new files here. This folder holds only captures of the reference
  app, plus this index.
