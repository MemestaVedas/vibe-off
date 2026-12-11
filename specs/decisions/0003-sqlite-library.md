# ADR-0003 — SQLite for the library, FTS5 for search

Date: 2026-12-11 · Status: accepted

## Context

The library can hold 100 000 tracks. It must be searched fast, survive
restarts, and hold user data (ratings, plays) that a file rescan must not lose.
Sosu uses the same approach: SQLite plus FTS5.

## Decision

1. One SQLite database through `sqlx`.
2. A `tracks` table with one row per file, `path` unique.
3. FTS5 virtual table for title, artist and album, kept in sync with triggers.
4. User data in separate tables, keyed on a stable track identity.
5. Migrations are append-only files. New columns use `DEFAULT`.

## Consequences

- We write SQL and keep query plans in mind. Anything used on the library screen
  gets an EXPLAIN check.
- Search is a query, not an in-memory filter. No loading the whole library into
  the webview.
- Backup is a file copy plus a manifest, which keeps F09 simple.
- We must handle a schema version and refuse a newer backup.
