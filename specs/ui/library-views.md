# Library Views

Status: `reference` · Applies to F01, F02, F05, F06.
Source: captures in `../references/sosu/`. Look rules: `design-direction.md`.

Library screens share one shape: a heading with a count, a filter menu at the
left, a quality menu at the right, then a list or a grid. Album and artist
pages open with a hero.

## Shared header

- Heading is the screen name; the count sits beside it, lighter and smaller.
  The count is the rows after the filter, from one `COUNT(*)`.
- Filter menu at the left, quality menu at the right. No chip rows.

## Songs

![Songs](../references/sosu/shell-songs.jpg)

- Columns: number, title with artist beneath, album, duration (tabular figures,
  clock icon in the header).
- One quality badge in the title cell (`Hi-Res`). F02 supplies the text.
- The playing row takes the cover tint and shows a playing mark in place of the
  number. It stays selectable.
- Rows are 40 px with 32 px art. Compact drops the art.

## Albums, Artists, Folders

![Albums](../references/sosu/albums-grid.webp)
![Artists](../references/sosu/artists-grid.webp)
![Folders](../references/sosu/folders-grid.webp)

- Albums: `repeat(auto-fill, minmax(168px, 1fr))`, square art, radius 12, the
  name and artist under the art. A long name ends in an ellipsis.
- Artists: a tinted rounded tile with a round inset cover; the tint is the
  palette of the artist's most common cover (F05). No tint if the palette fails.
  Name in bold, then "126 songs". The tile opens the artist; play shows on hover.
- Folders: wide cards at `minmax(280px, 1fr)`: 56 px cover, name, "4 songs ·
  4 Hi-Res", play at the right edge. The play button plays from the first track.
  One tab stop per card; Enter opens, Space plays.

## Album and artist pages

![Album](../references/sosu/shell-album-panel.jpg)
![Artist](../references/sosu/shell-artist.jpg)

- Hero (design-direction): album shows 200 px art, eyebrow, two-line display
  title, artist, a chip row (songs, minutes, Hi-Res), then Play, shuffle, Add and
  a more menu. Artist shows the display name over faded art, "6 albums · 30
  songs", then Play, shuffle and search.
- Below the hero: a small search field for this album or artist, then a
  column header and row cards. Album rows add a rating column (T-405).
- The playing row is one tint step lighter.

## Liked

![Liked](../references/sosu/liked-page.webp)

- The playlist header shape: 288 px art, eyebrow, title, count, Play, shuffle
  and a sort menu. A `Liked` column holds a heart per row and is the toggle.
- `Liked` is a fixed playlist. It cannot be renamed or deleted. Sort defaults to
  date liked, newest first.
- Empty state: "You have no liked songs yet. Click the heart on a song to add
  it."

## Home

![Home](../references/ytmusic/home.jpg)

- A row of mood chips, then shelves of cover tiles with a title, a "more" arrow
  and scroll arrows. Shelves come from F07 (T-506); until then Home shows
  "Recently added" and "Recently played".

## Do not borrow

- Create a Spot, Spots, Friends, Profile, Premium, and any Sosu logo or name.
- The title bar stays ours (ADR-0002) with the search pill added.

## Requirements

- R-01 Every library screen shows its name and its filtered count.
- R-02 A list screen has one filter menu and one quality menu. No chip rows.
- R-03 Albums, artists and folders are grids, not tables.
- R-04 An empty view says what fills it and gives the action.
- R-05 Album and artist art stays square at every width.

## Tasks

Tracked in `../TASKLIST.md`: T-108, T-109, T-110, T-411, T-806, T-809.
