# 803. Update three development packages in the lockfile

[Issue #803](https://github.com/sirloinbh/workout-memo/issues/803). The owner confirmed these packages and versions on 2026-12-30.

| Package       | From   | To      | Copies | Published  | Used by                   |
| ------------- | ------ | ------- | ------ | ---------- | ------------------------- |
| `cross-spawn` | 7.0.6  | 7.1.2   | 1      | 2026-11-29 | ESLint                    |
| `minimatch`   | 11.0.9 | 11.0.13 | 3      | 2026-12-12 | ESLint, typescript-eslint |
| `semver`      | 6.3.1  | 6.3.2   | 2      | 2026-11-02 | Babel (build tools)       |

- Only the version, address and checksum of these six entries changed. Their dependency lists are the same, none has an
  install script, and all were published at least 14 days ago.
- The update fixes the four open Dependabot alerts, one of them critical (`cross-spawn`).
- `parse5` 8.0.1 stays. Version 8.1.1 needs `entities` 9, which the owner's confirmation did not cover.
