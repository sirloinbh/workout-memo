# Bottom tab bar on phones (#583)

## Purpose

On a phone every page change took two taps (header menu button, then the page). The shell now uses the design-system 1.3.0 `adaptive` navigation: a bottom tab bar under 768px, a navigation rail from md and the full sidebar from xl. Part of epic #582.

## Changes

| File                                           | Change                                                                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `frontend/src/app.tsx`                         | `AppShell navigation="adaptive"`; Dashboard moves to fourth place so the tabs are Day log, My Goals, Exercise Analysis, Dashboard. The rest open from the More tab |
| `frontend/src/workspace/workout-editor.tsx`    | On a phone the sticky Save footer sits above the tab bar (`max-md:bottom-...`)                                                                                     |
| `frontend/src/test/nav.ts`, `routing.test.tsx` | The shell now renders three "Main menu" navs; tests use the full sidebar                                                                                           |
| `e2e/*`                                        | The phone menu opens from the More tab; new test for the four tabs and `aria-current`                                                                              |

## Notes

- The menu opened from More is the kit's side sheet, not a bottom sheet; the kit has no bottom-sheet menu for navigation.
- Visual baselines: 46 files in `e2e/__screenshots__/ui-visual.spec.ts/` (11 at 360, 11 at 390, 12 at 768, 12 at 1280) were refreshed from the `visual-baselines` artifact of the CI container run, because every screen now shows the bottom tab bar (phone), the rail (768) or the reordered sidebar (1280).

## Verification

- `npm run test -w frontend`: 809 passed.
- `npm run check`: see the PR.
