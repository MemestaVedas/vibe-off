# Constitution

Rules that no feature, task or pull request may break. A feature that needs an
exception writes an ADR first.

Last review: 2026-12-12.

## 1. Platform

1. Windows only (min Windows 10 1809, build 17763). No macOS/Linux build.
2. Windows-only paths must not break the web dev server; keep behind bridge.

## 2. Stack (do not replace)

- Frontend: React 19, TypeScript strict, StyleX, Lingui, TanStack Router,
  Zustand, Base UI, TanStack Query and Virtual.
- Backend: Rust, Tauri v2, SQLite through `sqlx`.
- Tooling: Vite+ (`vp`). Never call pnpm, npm, oxlint or vitest directly.

New libraries need an ADR. A library that only saves a few lines is refused.

## 3. Code shape

1. `src-tauri/src/plugins/` holds Tauri commands and desktop integration.
   `src-tauri/src/libs/` holds default Rust logic.
2. React never calls `invoke` directly. Add a typed helper in `src/lib/bridge-*.ts`.
3. `src/elements/` = business-agnostic primitives. `src/components/` and
   `src/routes/` = business logic.
4. Never edit `src/generated`. Regenerate with `vp run gen:types`.
5. Never edit an existing migration. Add a new one. Prefer `DEFAULT` over backfill.
6. New commands go in three places: the plugin, `build.rs`, and
   `capabilities/main.json`.
7. Prefer URL state over Zustand unless the value must persist.
8. One file per business concern. Readability beats line count.

## 4. StyleX rules

- Use `rowGap` and `columnGap`, not `gap`.
- Nest `@media` inside the property it changes.
- No inline `style` for colour, spacing or type. Tokens only.
- No conditional class strings. Use `stylex.props` with style objects.

## 5. UI

1. Material 3 Expressive + Google Energy. `--md-sys-color-*` and shape,
   motion, and material tokens in `src/m3-tokens.css` are the only source
   (dynamically driven by the playing cover's M3 scheme).
2. Frameless window with our own draggable title bar; keyboard-reachable controls.
3. Every interactive element has hover, focus-visible, active, selected and
   disabled states.
4. Minimum target size is 28x28 px for dense rows, 32x32 px elsewhere.
5. Respect `prefers-reduced-motion`. Interactive transitions <= 400 ms;
   non-blocking ambient palette/aura fades <= 600 ms.
6. Text comes from Lingui. No hard-coded user-visible string in a component.

## 6. Data

1. The library database is the only source of truth for tracks.
2. Scan must be incremental: a file is re-read only when its mtime or size
   changed, or its row is missing.
3. No data leaves the machine without a user action. Network use is limited to
   lyrics lookup and update check, both switchable off.
4. Ratings, favourites and play history survive a rescan. They key on track id,
   never on row position.

## 7. Performance budgets

- Cold start to a usable window: under 2 s on an SSD.
- Scroll: 60 fps with a 5 000-track library.
- Search: first result under 100 ms for 100 000 rows.
- Memory: under 400 MB with a 100 000-track library.

## 8. Quality gates

- UI change: `vp check` passes for touched files.
- Rust change: `cargo test` in `src-tauri` passes.
- No new warning in `cargo clippy`.
- A feature is not done while any acceptance criterion lacks a check.
