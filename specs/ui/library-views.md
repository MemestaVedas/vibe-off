# Library Views

Status: `reference` · Applies to F01, F02, F05, F06.
Source: five captures of Sosu Music 0.5.1 in `../references/sosu/`.
Related: `design-direction.md`, `component-rules.md`, `shell-layout.md`.

Sosu's library is five screens: Songs, Albums, Artists, Folders and Liked. They
share one shape: a page heading with a count, a filter at the left, a quality
menu at the right, then a list or a grid. We take that shape. We do not take the
purple, the account icons or the 48 px song covers.

## Shared header

```
┌──────────────────────────────────────────────────────────────┐
│ Songs 2996                                  [export] [import]│
│ (Filter v)                              (Audio quality v)    │
├──────────────────────────────────────────────────────────────┤
```

- The heading is the screen name, with the count beside it in a lighter weight
  and a smaller size. The count is the number of rows after the filter, not the
  library total.
- The filter sits at the left, the quality control at the right. Both are
  menus. The capture has no chip row.
- The count comes from the query, so it costs one `COUNT(*)` per view, not a
  full read.

## Songs

![Songs](../references/sosu/songs-table.webp)

```
 #   TITLE                        ALBUM                    (clock)
 1   [art] title     [Hi-Res]     album                     3:29
       artist
 3   [art] 'S' The Way            'S' The Way/Sophie        3:47   <- playing
```

- Columns: number, title, album, duration. The artist sits under the title in
  the same cell.
- A small badge in the title cell shows the quality mark (`Hi-Res` in the
  capture). One badge only. F02 supplies the text.
- The playing row is tinted and its number becomes a playing mark. The row is
  still selectable.
- The duration is right-aligned with tabular figures, under a clock icon in the
  header.
- Rows are 64 px tall in the capture because the art is 48 px. We use 40 px
  rows with a 32 px art, and the compact setting drops the art.

## Albums

![Albums](../references/sosu/albums-grid.webp)

- Six columns at 1600 px, square art, about 16 px apart.
- The album name is drawn over the bottom of the art, on a dark scrim, and the
  artist line sits below the art.
- A long name ends in an ellipsis. The capture shortens "Amazing Travel DNA [...]".
- Cover art carries the view. There is no table here.

Our rule: `grid-template-columns: repeat(auto-fill, minmax(168px, 1fr))`, square
art, radius 12 px, and the name under the art, not on it. Text on a scrim fails
contrast on a bright cover (`design-direction.md`, "no text on art").

## Artists

![Artists](../references/sosu/artists-grid.webp)

- Seven columns at 1600 px. Each tile is a rounded square filled with a colour
  taken from the artist's cover, with a round inset cover in the middle.
- Under the cover: the artist name in bold, then the song count ("126 songs").

Our rule: keep the round cover inside a tinted tile, take the tint from the
artist's most common album cover (F05 palette), and skip the colour when the
palette fails. The tile is a link to the artist page; the play action stays on
hover.

## Folders

![Folders](../references/sosu/folders-grid.webp)

- Four columns of wide cards. Each card: a 56 px cover, a folder name cut with
  an ellipsis, then "4 songs · 4 Hi-Res", then a play button at the right edge.
- The play button plays the folder from the first track. It does not open it.
- Names in the capture are tagged with an id prefix (`[160427] Aqours 2n...`).
  That is the user's folder naming, not the app's.

Our rule: the same card at `minmax(280px, 1fr)`, and the row is one tab stop.
Enter opens the folder, Space plays it.

## Liked

![Liked](../references/sosu/liked-page.webp)

```
┌───────────────┐  PLAYLIST
│ 288x288 art   │  LIKED
│               │  0 songs
└───────────────┘  (Play) (shuffle) (Recent)
 #   TITLE        ALBUM      Liked     (clock)

        You have no liked songs yet. Tap the heart on a song to add it.
```

- The header uses the playlist header shape: big art at the left, eyebrow, big
  title, count, then Play, shuffle and a sort menu.
- The empty state is one centred sentence that names the action that fills the
  list.
- The `Liked` column holds a heart per row, so the list doubles as the toggle.

Our rule: `Liked` is a fixed playlist that cannot be renamed or deleted. Say
"click the heart" instead of "tap", because this is Windows. Sort defaults to
date liked, newest first.

## Do not borrow

- The purple accent, the "Create a Spot" button, and the Spots, Ratings and
  Home entries. Out of scope (`../product/parity-matrix.md`).
- Friends, profile and panel icons in the title bar. Our title bar is decided in
  ADR-0002 and stays as built.
- A search field in the title bar. Search is a route (`/search`). See the open
  question below.
- Per-tile brand colours on artists when the palette fails.

## Requirements this adds

- R-01 Every library screen shows its name and its filtered row count in the
  page header.
- R-02 A list screen has one filter menu at the left and one quality menu at the
  right of the header. No chip rows.
- R-03 The album, artist and folder views are grids. They are not tables.
- R-04 An empty library view states what fills it, in one sentence, with the
  action to do it.
- R-05 The album and artist grids keep the cover square at every window width.

## Tasks

- T-108 Songs table: number, cover, badge, title, artist, album, duration — open
- T-109 Albums, Artists and Folders browse grids — open
- T-110 Sidebar counts per library section — open
- T-411 Liked page: header, play, shuffle, empty state — open (F06)

## Open questions

- Should the search field move into the title bar, as in the capture, or stay a
  sidebar route? Default: keep the route; revisit if a user cannot find it.
