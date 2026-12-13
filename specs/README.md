# Spec-Driven Development

This folder holds the written plan for turning Museeks into a Windows-only,
Material 3 Expressive player with the feature set of Sosu Music.

Code follows the spec. The spec does not follow the code.

## Why

- We copy a known app. We must know what "same" means before we build it.
- Every feature gets a written goal and a test of "done".
- Work stays in small, ordered tasks. Any person can pick the next task.

## Folder map

- `constitution.md` rules no feature may break. `roadmap.md` milestones.
  `TASKLIST.md` the single source of progress.
- `product/` vision and parity matrix. `features/` one file per feature.
- `ui/` look, layout, components, theming. `technical/` architecture, data,
  audio, IPC, toolchain.
- `decisions/` ADRs. `references/` captures of the reference apps.
  `templates/` copy these when you add a spec.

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

IDs are never reused or renumbered. ADRs are append-only. Every other file is\nedited in place; history lives in git.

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
- Behaviour change: replace the requirement text. Add a new `R-nn` only for a
  new rule. Delete dead rules; do not mark them deprecated.
- Reversal of a decision: write a new ADR that supersedes the old one.

## Keep it small (budget)

Enforced by `vp run check:specs` (links plus these caps). It fails when a cap is
passed. Fix by cutting, not by raising the cap.

| Thing              | Cap         |
| ------------------ | ----------- |
| Any spec file      | 100 lines   |
| ADR                | 30 lines    |
| `TASKLIST.md`      | 220 lines   |
| All specs together | 2 500 lines |

Rules:

- One fact lives in one file. Link to it, never restate it.
- A rule must be checkable. If no test or review can fail it, delete it.
- A feature file holds requirements and acceptance criteria only. No history,
  no alternatives, no "why not". That goes in an ADR.
- Shipped features keep their ACs and drop their prose.
- A new spec file needs a reason a section in an existing file cannot serve.
- ASCII sketches only for layout. Captures are links, not copies of their text.
- A task is one commit. No task list inside a feature file that repeats
  `TASKLIST.md`; point to the task IDs.
