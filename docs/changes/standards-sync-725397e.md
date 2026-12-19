# Central standards sync 725397e: refresh the lockfile

The sync raised `@sirloinbh/auth-client` to 1.2.0 and `eslint-plugin-jsx-a11y-x` to 0.2.1 in `package.json`, but the lockfile still pinned 1.1.1 and 0.2.0, so `npm ci` failed.

## Change

| File | Content |
| --- | --- |
| `package-lock.json` | Regenerated with `npm install --ignore-scripts --package-lock-only` |

## Checks

- Local run: lockfile only. CI runs the full checks.
