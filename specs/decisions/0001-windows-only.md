# ADR-0001 — Windows-only target

Date: 2026-12-11 · Status: accepted

## Context

Museeks is a cross-platform app. Our product is a Windows player that copies the
feature set of Sosu Music, which itself is Windows-only. Every audio quality
feature (exclusive mode, WASAPI, device selection) is platform specific. Keeping
three platforms would slow the work and weaken the result.

## Decision

We build and test for Windows only. We keep the Tauri structure so a future
port is possible, but we do not spend time on it. Windows-only code sits behind
the bridge so the browser dev server still runs.

## Consequences

- CI builds one target.
- macOS and Linux code paths may be removed when they get in the way.
- Platform features (tray, taskbar buttons, hotkeys) are first class.
- Issue reports from other systems are out of scope.
