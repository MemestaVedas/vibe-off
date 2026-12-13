# ADR-0007 — External companion worker for vocal separation and voiceprints

Date: 2026-12-13 · Status: `accepted`

## Context

Auto-labeling multi-singer tracks needs Demucs vocal separation and singing-voice embedding models (e.g., VoicePalette / ECAPA-TDNN / WavLM). Bundling Python, PyTorch, or gigabyte model weights inside `vibe-off` breaks cold-start (< 2 s), memory (< 400 MB), and clean desktop install budgets.

## Decision

1. Keep vocal separation and embedding extraction in an optional local CLI worker configured by path, called on demand over JSON-stdio with `JobProgress` events.
2. Store compact `model_id`-versioned voiceprint vectors in `vibe-off`'s SQLite DB so human corrections update member centroids locally without retraining.
3. Do not bundle Python/ML runtimes in the Tauri binary or upload audio off-machine.

## Consequences

- Core player stays fast, lean, and cross-checkable even when no AI runtime is installed.
- Users wanting auto-labeling must point Settings to a local worker environment.
- Embedding vectors remain tied to `model_id` so model upgrades never mix spaces.

## Alternatives

| Option                            | Why not                                         |
| --------------------------------- | ----------------------------------------------- |
| Bundle Python/ONNX weights in app | Bloats installer by GBs and risks memory budget |
| Remote inference API              | Breaks local-first privacy rule in constitution |
