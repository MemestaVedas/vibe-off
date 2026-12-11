# F10 — Windows shell

Status: `partial` · Milestone M6 · Owner: Rust + frontend
Related: `../ui/shell-layout.md`, ADR-0002.

## Problem

The app must feel like a native Windows app: our title bar, a small player when
the window is out of the way, keys that work everywhere, and a sleep timer.

## Scope

In: custom title bar, in-app shortcuts, global hotkeys, mini player, tray icon,
taskbar buttons, sleep timer.

Out: custom Windows themes, jump lists, Windows widgets, multi-window library.

## Requirements

- R-01 The window is frameless. Our title bar is 40 px high and draggable.
  Double-click on it maximises and restores.
- R-02 Title bar buttons: minimise, maximise/restore, close. They follow the
  Windows placement on the right and are keyboard reachable.
- R-03 The app menu opens from the title bar, not as a native menu bar.
- R-04 Window position, size and maximised state persist. Restoring state must
  not restore a native frame.
- R-05 In-app keys: space play/pause, arrows seek, ctrl+arrows previous/next,
  ctrl+f search, ctrl+o add folder, F11 full screen.
- R-06 Global hotkeys are user editable and default to off.
- R-07 Mini player is a small always-on-top window: cover, title, play, next,
  close, and a click to restore the main window.
- R-08 Tray icon has play/pause, next, previous, show, quit. Close to tray is
  an option, off by default.
- R-09 Taskbar thumbnail buttons: play/pause and next.
- R-10 Sleep timer: 15, 30, 60 minutes, or end of track. It pauses playback and
  shows a toast. It is cancelled by the user or by a restart.
- R-11 The app never shows two windows with playback controls active at once.
- R-12 All shell actions work when the window is not focused.

## Acceptance criteria

- AC-01 Start the app. No native frame appears above our title bar.
- AC-02 Drag the title bar. The window moves. Double-click maximises.
- AC-03 Press space in the library. Playback toggles. Press space in a text
  field. A space character is typed instead.
- AC-04 Open the mini player, close the main window. Playback continues and the
  mini player controls work.
- AC-05 Set a 15-minute sleep timer. Playback pauses at the mark.
- AC-06 Move and resize the window, restart. Same size and place, no native
  frame.

## Technical notes

- Frameless window: `decorations(false)` in `src-tauri/src/main.rs`.
- Window state: exclude `StateFlags::DECORATIONS` when restoring.
- Dragging: `data-tauri-drag-region` on the bar, but not on its buttons.
- Tray and hotkeys need the Tauri tray and global-shortcut plugins, plus
  capability entries.
- Mini player: a second window with its own route.

## Tasks

- T-005 native frame fix — blocked
- T-623 mini player — open
- T-624 tray — open
- T-625 sleep timer — open
- T-626 global hotkeys — open
- T-627 taskbar buttons — open

## Open questions

- Should the mini player remember its own position? Default: yes.
