# Toolchain Gotchas

Status: `active` · Last reviewed 2026-12-11.

Two problems hit every session on this machine. Read this before running a check.

## 1. Node 22.15 cannot load `vite.config.ts`

`vp check` and `vp fmt` stop at start with:

```
TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for vite.config.ts
TypeScript config files require Node.js ^20.19.0 || >=22.18.0.
Detected Node.js v22.15.0.
```

The project pins Node 24.14.0 in `.node-version`. The installed Node is 22.15.0,
which is below 22.18.0, so it cannot strip types from a config file.

### Workaround (no install)

```bash
export PATH="$PWD/node_modules/.bin:$PATH"
export NODE_OPTIONS=--experimental-strip-types
vp check
```

Put both lines in front of every `vp` command. The command prints an
`ExperimentalWarning`; that is expected.

### Real fix

Install Node 24.14.0, then drop the `NODE_OPTIONS` line.

## 2. Lint runs out of memory on 8 GB

The lint step of `vp check` uses the type-aware rules. It allocates a fixed-size
pool and fails before it reads a file:

```
thread 'tokio-rt-worker' panicked at crates\oxc_allocator\src\pool\fixed_size.rs:170:
Insufficient memory to create fixed-size allocator pool
```

This is not a code error. With 1.8 GB of 7.85 GB free it fails even for one
file, and `--threads=1` does not help.

### Workarounds

1. Free memory, then run `vp check` again. Close browsers and editors. Nothing
   else is needed.
2. Split the check so the parts that do run still run:

```bash
export NODE_OPTIONS=--experimental-strip-types
vp check --no-fmt --fix        # format only, when lint cannot start
./node_modules/.bin/tsc --noEmit -p tsconfig.json
```

`tsc` is a stand-in for the type check only. AGENTS.md says to use `vp check`
for types; use `tsc` only while the lint step cannot start, and say so in the
report.

### What to report

- Say that lint did not run, and why.
- Say which check replaced it.
- Do not tick a task in `TASKLIST.md` that needs lint, unless the replacement
  check passed.

## 3. Line endings

`.gitattributes` sets `* text eol=lf`. Windows checkouts must stay LF. If files
come back as CRLF, the formatter reports every file as unformatted. Fix the
checkout, not the files:

```bash
git config core.autocrlf false
git rm --cached -r . && git reset --hard
```

## 4. Window capture

`PrintWindow` with `PW_RENDERFULLCONTENT` shows the webview only, so a native
frame would not appear. To check the shell, take a screen capture of the window
rect and bring the window to the top with `SetWindowPos(HWND_TOPMOST)` first.

## Checks this machine can run

| Check           | Command                                 | Works         |
| --------------- | --------------------------------------- | ------------- |
| Format          | `vp check --no-lint` with the Node flag | yes           |
| Types           | `vp check --no-fmt` with the Node flag  | no (lint OOM) |
| Types, stand-in | `./node_modules/.bin/tsc --noEmit`      | yes           |
| Rust tests      | `cargo test` in `src-tauri`             | yes           |
| Route tree      | `vp build` with the Node flag           | yes           |
