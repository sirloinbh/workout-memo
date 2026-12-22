# Central standards sync 725397e: refresh the lockfile

The sync raised `@sirloinbh/auth-client` to 1.2.0 and `eslint-plugin-jsx-a11y-x` to 0.2.1 in `package.json`, but the lockfile still pinned 1.1.1 and 0.2.0, so `npm ci` failed.

## Change

- `package-lock.json`: regenerated with `npm install --ignore-scripts --package-lock-only`.
- `backend/test/sign-in.test.ts`: the /me expectation includes the new auth-client 1.2.0 fields.
- `backend/src/standard/health.ts`: reads `env['APP_COMMIT']` (project-standards#1694), so `tsc` passes with `noPropertyAccessFromIndexSignature`.

## Checks

- Local run: lockfile only. CI runs the full checks.
