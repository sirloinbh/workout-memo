# #604 Config for the CI-made README screenshots

## Why

The shared `screenshots` workflow (project-standards#1304) needs the app's list of screens. The README shows only the visual-test baselines today.

## Changes

- `e2e/readme-screenshots.config.ts`: five screens (journal, dashboard, goals, analysis, routines), dark only, opened through `openPage` of the existing e2e fixtures, so the images show the same fixed fake data as the visual tests.

## Next

Run the `screenshots` workflow, merge its PR, then point the README at `docs/screenshots/` (follow-up commit). One user step first: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests".

## Verification

`npm run check` (typecheck of `e2e/`, lint, knip).
