# Features

One file per feature. Copy `../templates/feature.md` to add one.

| ID  | Feature                                        | Milestone | Status      |
| --- | ---------------------------------------------- | --------- | ----------- |
| F01 | [Library scan and search](F01-library-scan.md) | M1        | in-progress |
| F02 | [Metadata](F02-metadata.md)                    | M1        | in-progress |
| F03 | [Playback engine](F03-playback.md)             | M2        | partial     |
| F04 | [Audio quality](F04-audio-quality.md)          | M3        | planned     |
| F05 | [Covers and palette](F05-covers-palette.md)    | M3        | partial     |
| F06 | [Collections](F06-collections.md)              | M4        | partial     |
| F07 | [Listening analytics](F07-analytics.md)        | M5        | planned     |
| F08 | [Lyrics](F08-lyrics.md)                        | M5        | planned     |
| F09 | [Settings and backup](F09-settings-backup.md)  | M6        | partial     |
| F10 | [Windows shell](F10-windows-shell.md)          | M6        | partial     |
| F11 | [Vocal stage and cast](F11-vocal-stage.md)     | M7        | in-progress |

## Rules for a feature file

- Requirements are testable. "Good performance" is not a requirement.
  "Search answers in under 100 ms for 100 000 rows" is.
- Every requirement has at least one acceptance criterion.
- Write what the user does, not which function to call.
- Technical detail goes in the same file under `## Technical notes`.
- No feature file lists a task that is not in `../TASKLIST.md`.
