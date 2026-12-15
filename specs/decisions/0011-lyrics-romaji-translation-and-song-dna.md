# ADR-0011 — Lyrics providers, online Japanese romaji/translation, and Song DNA

Date: 2026-12-15 · Status: `accepted`

## Context

Multi-provider lyrics (LRCLIB, NetEase, opt-in Fandom), Japanese kanji-to-romaji, translation, and MusicBrainz Song DNA fallback need reliable network fetching and offline caching without bloating the app bundle with large offline NLP/dictionary assets.

## Decision

1. Add `reqwest` (`rustls-tls`, `json`) in Rust for HTTP fetches (LRCLIB, NetEase, Fandom MediaWiki `action=query`, Google/LibreTranslate, MusicBrainz), keeping audio playback and UI webviews decoupled.
2. Scope romaji and translation to Japanese lyrics using online lookup + permanent SQLite LRU caches (100 MB default) and playlist batch caching; skip Chinese/Korean romanization to keep bundle size small.
3. Render Song DNA natively (React + SVG) without embedded webviews, keeping Voice Actor inline (`Character (CV: VA)`) unless local VA singles exist.

## Consequences

- Zero-bloat bundle; cached lyrics, romaji, translation, and MusicBrainz DNA work offline after first fetch.
- Online kanji romaji and translation require network on uncached tracks; manual per-line edits override and persist.
- Must enforce 4 s provider timeouts, ±3 s duration checks, and per-provider circuit breakers.

## Alternatives

| Option                        | Why not                                                               |
| ----------------------------- | --------------------------------------------------------------------- |
| Bundled Kuromoji + ICU4J      | Adds ~15–20 MB dictionary/runtime bloat to the Windows installer      |
| Embedded webview for Song DNA | Breaks offline-first native rendering and violates architecture rules |
