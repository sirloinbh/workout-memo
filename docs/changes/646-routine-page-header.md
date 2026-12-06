# Routine Builder page header (#646)

## Purpose

The Routine Builder began with an `h2` and had no h1, while the other pages use the shared `PageHeader`. It now starts with the same header. Part of epic #582.

## Changes

| File                             | Change                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `frontend/src/routines.tsx`      | `PageHeader` with the title "Routine Builder" and the description "Plan your next 12 weeks." replaces the `h2` |
| `frontend/src/routines.test.tsx` | The page has exactly one h1, "Routine Builder"                                                                 |

## Notes

- The old heading text "Routine Builder · 12-week plan" is now the title plus a short description; the step `h3` and all form behavior are unchanged.
- Visual baselines: 4 files (`routines-360/390/768/1280.png` in `e2e/__screenshots__/ui-visual.spec.ts/`) were refreshed from the `visual-baselines` artifact of the CI container run; only the Routine Builder screens differed, by the new header.

## Verification

- `npm test -w frontend -- src/routines.test.tsx`: 21 passed.
- `npm run check`: passed (frontend 1132 passed, 9 skipped; backend fail 0). DB and e2e tests ran in CI only.
