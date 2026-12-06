# #589 Settings as a grouped settings list

## Why

Settings was a short page of cards and links, and the weekly summary switch gave no priming before the browser prompt and no way back after a "Block". The design system now has the Atlas `settings-list`, `notification-settings`, `theme-switcher`, `permission-priming` and `permission-recovery` components.

## Changes

- `frontend/src/settings.tsx`: grouped rows. Data (Backup & Export, Machine Library, each an "Open" link in a row), Notifications, and Appearance (theme switcher). A dark-only app (`DARK_ONLY`, true here) has no theme choice, so the Appearance group is not drawn, matching the header that shows no theme menu.
- `frontend/src/workspace/weekly-summary-toggle.tsx`: now the Notifications group (`NotificationSettings`, one "Weekly summary" row). Still hidden where push is unsupported or not set up. When the browser permission is `default`, turning it on first shows `PermissionPriming` ("Turn on" starts the browser prompt, "Not now" leaves it unused). When the browser blocks notifications the switch is off and `PermissionRecovery` lists the steps with a "Check again" button (re-reads the status, no reload).
- Tests: `settings.test.tsx`, `settings-appearance.test.tsx` (theme row with `DARK_ONLY` off), `weekly-summary.test.tsx` (priming, recovery).
- No changes to lane-1 shell files, `app.tsx`, or managed components.

## Verification

Run in the PR description.

## Verification result

- `npm run format:check`, `lint`, `typecheck`, `test:skills`, `test:docs`, `build` and `.standards/check.mjs` pass locally. The full frontend run hit load timeouts in a few files (they pass alone with a longer timeout); `push.test.tsx` needed the priming step and was updated (9/9).
- Visual baselines: 4 files updated (`settings-360/390/768/1280.png`), from the `visual-baselines` artifact of the CI run. Only the Settings screen changed, to the grouped Data rows.
