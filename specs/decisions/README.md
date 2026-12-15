# Decisions (ADR)

One decision per file, <= 30 lines, never edited once accepted. To reverse a
decision, write a new ADR that says `Supersedes ADR-nnnn`.

## Index

| ADR                                                    | Title                                                          | Status                        |
| ------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------- |
| [0001](0001-windows-only.md)                           | Windows-only target                                            | accepted                      |
| [0002](0002-custom-titlebar.md)                        | Frameless window with our own title bar                        | accepted                      |
| [0003](0003-sqlite-library.md)                         | SQLite for the library, FTS5 for search                        | accepted                      |
| 0004                                                   | Audio engine for bit-perfect output                            | open, needed before F04 T-302 |
| [0005](0005-sosu-design-language.md)                   | Adopt the Sosu design language                                 | accepted                      |
| [0006](0006-m3e-energy-design-language.md)             | Material 3 Expressive + Google Energy language                 | accepted                      |
| [0007](0007-vocal-stage-companion-worker.md)           | External companion worker for vocal separation and voiceprints | accepted                      |
| [0008](0008-sosu-1to1-ui-and-rant-features.md)         | Sosu 1-to-1 main UI, `/` curtain, font axes, app cache         | accepted                      |
| [0009](0009-local-neural-cover-upscaler.md)            | Local neural cover upscaler (RealESRGAN-AnimeVideo-v3)         | accepted                      |
| [0010](0010-tiered-cover-cache-and-lanes.md)           | Tiered content-addressed cover cache and bounded lanes         | accepted                      |
| [0011](0011-lyrics-romaji-translation-and-song-dna.md) | Lyrics providers, JP romaji/translation, and Song DNA          | accepted                      |
| [0011](0011-lyrics-romaji-translation-and-song-dna.md) | Lyrics providers, JP romaji/translation, and Song DNA          | accepted                      |

## Template

Copy `../templates/decision.md`.

## When an ADR is needed

- A new dependency, a constitution change, a hard-to-undo choice (storage,
  audio path, backup format), or a parity drop.
- Not needed for local refactors, token/spacing/copy tweaks, or bug fixes.
