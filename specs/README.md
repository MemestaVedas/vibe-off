# Spec-Driven Development

This folder holds the written plan for turning Museeks into a Windows-only,
Material 3 Expressive player with the feature set of Sosu Music.

Code follows the spec. The spec does not follow the code.

## Why

- We copy a known app. We must know what "same" means before we build it.
- Every feature gets a written goal and a test of "done".
- Work stays in small, ordered tasks. Any person can pick the next task.

## Folder map

```
specs/
├── README.md              This file. The process.
├── constitution.md        Rules that no feature may break.
├── roadmap.md             Milestones M0-M6 and their exit criteria.
├── TASKLIST.md            The master tasklist. The single source of progress.
├── product/
│   ├── vision.md          Who the app is for and what it must feel like.
│   └── parity-matrix.md   Sosu capability -> our status -> our spec.
├── features/              One file per feature (F01-F10).
├── ui/                    Look, layout, components, motion, theming.
├── references/            Captures of the reference app. Facts, not designs.
├── technical/             Architecture, data model, audio, IPC, toolchain gotchas.
├── decisions/             ADRs. One decision per file, never edited after accept.
└── templates/             Copy these when you add a spec.
```

## The loop

1. **Specify** — Copy `templates/feature.md` to `features/Fnn-name.md`. Fill
   goal, scope, requirements, acceptance criteria. No code yet.
2. **Plan** — Add the technical notes to the same file. Touch
   `technical/*.md` only if the design changes. Add an ADR for a hard choice.
3. **Task** — Break the feature into tasks `T-01`, `T-02` with a clear check
   each. Add them to `TASKLIST.md` in the same order.
4. **Implement** — Do one task. Keep the change small.
5. **Verify** — Run the check named in the task. Tick the box in both the
   feature file and `TASKLIST.md`. Change the feature `Status`.
6. **Close** — Set `Status: done` only when every acceptance criterion has a
   check that passed.

## IDs

| Prefix | Meaning                     | Example                     |
| ------ | --------------------------- | --------------------------- |
| Fnn    | Feature                     | F04-audio-quality           |
| R-nn   | Requirement (must hold)     | R-03                        |
| AC-nn  | Acceptance criterion (test) | AC-03                       |
| T-nn   | Task (one commit)           | T-03                        |
| ADR-nn | Decision record             | decisions/0004-eq-engine.md |

Never renumber. Remove nothing. Append only.

## Status values

`planned` → `in-progress` → `blocked` → `done`.
A blocked item says why, in one line, under `## Blockers`.

## Definition of done (every task)

- The named check passed. UI changes: `vp check`. Rust changes:
  `cargo test` in `src-tauri`. New types: `vp run gen:types`.
- No rule in `constitution.md` is broken.
- `TASKLIST.md` and the feature file are updated in the same change.

## How to change a plan

- Small change: edit the requirement, note the date.
- Behaviour change: add a new requirement `R-nn` and deprecate the old one in
  place with `(deprecated 2026-12-11)`. Keep history.
- Reversal of a decision: write a new ADR that supersedes the old one.

## Current state

Milestone M1 is in progress. See `roadmap.md` and `TASKLIST.md`.
