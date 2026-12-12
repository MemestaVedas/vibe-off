# Decisions (ADR)

One decision per file. Short. Written when the choice is made, not after.

A decision is never edited after it is accepted. To change it, write a new ADR
that says `Supersedes ADR-nnnn`.

## Index

| ADR                                  | Title                                   | Status                        |
| ------------------------------------ | --------------------------------------- | ----------------------------- |
| [0001](0001-windows-only.md)         | Windows-only target                     | accepted                      |
| [0002](0002-custom-titlebar.md)      | Frameless window with our own title bar | accepted                      |
| [0003](0003-sqlite-library.md)       | SQLite for the library, FTS5 for search | accepted                      |
| 0004                                 | Audio engine for bit-perfect output     | open, needed before F04 T-302 |
| [0005](0005-sosu-design-language.md) | Adopt the Sosu design language          | accepted                      |

## Template

Copy `../templates/decision.md`.

## When an ADR is needed

- A new dependency.
- A change to the constitution.
- A choice that is hard to undo (storage, audio path, backup format).
- A feature we drop from parity.

## When it is not

- A local refactor.
- A token, spacing or copy change.
- A bug fix.
