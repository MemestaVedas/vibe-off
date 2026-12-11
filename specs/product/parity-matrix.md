# Parity Matrix

Sosu Music 0.5.1 is the reference. This table says where we stand.

Status: `done` · `partial` · `planned` · `out of scope`

| #   | Sosu capability | Sosu detail                                                                   | Museeks today                                                              | Our spec    | Status       |
| --- | --------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------- | ------------ |
| 1   | Library scan    | Folder roots, incremental scan cache, FTS5 search                             | Scan, rescan, FTS5 index and a search route; no cancel or folder watch yet | F01         | partial      |
| 2   | Metadata        | Format label, bit depth, sample rate, lossless, hi-res, ISRC, embedded lyrics | Basic tags only                                                            | F02         | partial      |
| 3   | Playback        | Gapless, queue, shuffle, repeat, speed, crossfade, AutoMix                    | Queue, shuffle, repeat, speed; no gapless, crossfade or AutoMix            | F03         | partial      |
| 4   | Audio quality   | 10-band EQ, presets, ReplayGain track/album, preamp, loudness scan            | None                                                                       | F04         | planned      |
| 5   | Cover art       | Embedded, cache, thumbnails, palette per cover, tinted UI                     | Embedded + thumbnail; no palette                                           | F05         | partial      |
| 6   | Collections     | Favourites, 5-star rating, playlists, smart playlists, M3U                    | Playlists and M3U; no favourites, rating or smart lists                    | F06         | partial      |
| 7   | Tracking        | Play count, listen time, listen segments, history, stats                      | None                                                                       | F07         | planned      |
| 8   | Lyrics          | Embedded, `.lrc`, LRCLIB, edit and save                                       | None                                                                       | F08         | planned      |
| 9   | Settings        | Every option in the app, backup and restore, auto backup                      | Settings routes, no backup                                                 | F09         | partial      |
| 10  | Windows shell   | Custom title bar, mini player, tray, hotkeys, sleep timer                     | Title bar and in-app keys; no mini player, tray, sleep timer               | F10         | partial      |
| 11  | Social: Spots   | Shared listening sessions, jam invites                                        | None                                                                       | —           | out of scope |
| 12  | Social: Friends | Friend list, shared stats                                                     | None                                                                       | —           | out of scope |
| 13  | Recast          | Remix and share clips                                                         | None                                                                       | —           | out of scope |
| 14  | Premium         | 3 USD/month tier, extra features                                              | None, and we stay free                                                     | —           | out of scope |
| 15  | Extensions      | Plugin surface inside the app                                                 | None                                                                       | —           | out of scope |
| 16  | Home mixes      | Daily Mix, "New for you", "Because you listen to"                             | None                                                                       | F07 (T-506) | planned      |

## Rules

- A row in this table must point to a feature file before work starts.
- Moving a row to `out of scope` needs an ADR.
- "Partial" must name the missing tasks in `TASKLIST.md`.

## Sources

- Installed app: `N:\Sosu Music` (Flutter UI, `sosu_core.dll`, media_kit/mpv).
- Library DB: `%APPDATA%\com.sosumusic\sosu_music\sosu_music_library_v1.db`.
- Settings: `%APPDATA%\com.sosumusic\sosu_music\shared_preferences.json`.
- UI strings: `N:\Sosu Music\data\app.so`.
- Screens: `specs/references/sosu/` holds captures of Songs, Albums, Artists,
  Folders and Liked. Layout rules from them are in `specs/ui/library-views.md`.
