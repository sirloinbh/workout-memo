# 803. Update five development packages in the lockfile

[Issue #803](https://github.com/sirloinbh/workout-memo/issues/803). The owner confirmed these packages and versions on 2026-12-30.

| Package       | From   | To      | Copies | Published  | Used by                   |
| ------------- | ------ | ------- | ------ | ---------- | ------------------------- |
| `cross-spawn` | 7.0.6  | 7.1.2   | 1      | 2026-11-29 | ESLint                    |
| `minimatch`   | 11.0.9 | 11.0.13 | 3      | 2026-12-12 | ESLint, typescript-eslint |
| `semver`      | 6.3.1  | 6.3.2   | 2      | 2026-11-02 | Babel (build tools)       |
| `parse5`      | 8.0.1  | 8.1.1   | 1      | 2026-11-07 | jsdom (screen tests)      |
| `entities`    | 8.1.0  | 9.0.0   | 1      | 2026-10-29 | `parse5` only             |

- Only the version, address and checksum of these eight entries changed, and the `entities` range that `parse5` asks for.
  None has an install script, and all were published at least 14 days ago.
- The update fixes the four open Dependabot alerts, one of them critical (`cross-spawn`).
- `parse5` 8.1.1 needs `entities` 9, so the two move together. The owner confirmed `entities` separately, on the same day.
