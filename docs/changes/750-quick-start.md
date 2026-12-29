# 750. A quick start that starts the app

[Issue #750](https://github.com/sirloinbh/workout-memo/issues/750)

- The README names the package token, the two networks, the migration step, and two ways to run: development without the
  sign-in, and the whole app in Docker with shared-auth.
- `.env.example` and `docs/deployment.md` explain `OWNER_USER_ID`; `.env.example` also names `AUTH_DISABLED`.
- `docs/deployment.md` now agrees with `database/README.md`: Docker creates an empty database, and the migration step
  creates the tables.

## Checks

- Each step was compared with `compose.yaml`, the start code, the migration runner and the compose file of shared-auth.
- `docs-commands.test.mjs` (3) passes; prettier passes.
- The steps were not run on a clean PC: Docker does not fit in the memory of this one.
