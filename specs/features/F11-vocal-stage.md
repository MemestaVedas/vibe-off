# F11 — Vocal stage and cast

Status: `in-progress` · Milestone M7 · Owner: frontend + Rust
Related: [F03](F03-playback.md), [F08](F08-lyrics.md), [ADR-0007](../decisions/0007-vocal-stage-companion-worker.md).

## Problem

Multi-singer and idol tracks hide who is singing each line and treat groups as flat artist strings. Listeners cannot view live singer highlights in fullscreen, jump from a performer to their solo and group songs, or refine singer timelines across a group's discography.

## Scope

In: Cast/Roster model (members with avatar, signature colour, aliases, voiceprint; groups and sub-units with era lineups), Fullscreen Stage mode (member icon strip, color-coded synced lyrics with duet/mid-line splits and All, sub-unit pills, clickable member list with solo + group tracks), stage line/cast editor, `.cast.json` v1 import/export, and Phase 2 local AI companion worker with voiceprint feedback.

Out: Bundled Python/PyTorch runtime in the installer, cloud uploads, syllable-level karaoke, live line-distribution bar charts.

## Requirements

- R-01 Store Cast/Roster in SQLite (`members`, `ensembles`, `ensemble_members`, `track_cast`, `singer_segments`, `voice_profiles`); survive rescans via stable track identity.
- R-02 Fullscreen Stage renders the track's member icon strip in signature colours; active singer(s) highlight and scale in real time while inactive members dim.
- R-03 Synced lyrics render colour-coded by active singer(s), supporting single singer, multi-singer gradients, mid-line timed segments, sub-unit pills, and "All"; clicking a line seeks playback.
- R-04 Individual members list under the strip; clicking one opens their member view with matching solo and group tracks in the library.
- R-05 Contrast guard (`>= 4.5:1`) applies to all member colour badges and text; transitions obey `prefers-reduced-motion`.
- R-06 Stage editor lets the user toggle 1+ members, sub-units, or "All" per line, split a line mid-line, paste `.lrc`, and edit cast members.
- R-07 Portable `<track>.cast.json` (schema v1) supports import and export without raw embeddings. Lookup order: user DB edits, then sidecar `.cast.json`, then unassigned.
- R-08 Phase 2 optional local AI companion worker runs externally via JSON-stdio + `JobProgress` events, returning draft tags, confidence (`0.0-1.0`), and compact embeddings; cancellable.
- R-09 Confirming or correcting an AI line (or enrolling a solo track) saves its embedding under the member's `voice_profiles` tagged by `model_id` and updates their centroid locally.
- R-10 Fullscreen Stage keeps the frameless title bar usable, closes on `Escape`, and adds zero idle cost when closed.

## Acceptance criteria

- AC-01 Play a 9-member timeline; active member icons glow and lyrics colour-code in sync across solo, duet, mid-line split, sub-unit, and "All" lines.
- AC-02 Click a member tile; their member view opens with matching solo and group tracks playable from the sheet.
- AC-03 Edit a line's singers, split a line mid-line, paste `.lrc`, and export/re-import `.cast.json` v1 with identical segments.
- AC-04 Run Phase 2 AI auto-label; draft lines show confidence scores and cancelling stops the worker cleanly.
- AC-05 Correct an AI line; its embedding updates the member's `model_id`-scoped voiceprint locally.

## Technical notes

Prototype starts in frontend (`src/lib/vocal-stage.ts`, `VocalStageOverlay.tsx`, `VocalStageEditor.tsx`, `localStorage`) before M7 SQLite migration, `plugins/cast.rs`, and `bridge-cast.ts`.

## Tasks

See [TASKLIST](../TASKLIST.md): `T-701`–`T-708`.

## Open questions

- Default solo-enrollment confidence threshold before auto-accepting AI lines. Default: `0.78`.
