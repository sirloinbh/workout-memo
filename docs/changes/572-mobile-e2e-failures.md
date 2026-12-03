# #572 Fix the phone-width e2e failures

## Why

The first run of the mobile Playwright project (project-standards#1349) failed 3 specs: a real sideways scroll at 320px on `/`, and two specs that looked for the main menu in the sidebar, which is a sheet behind "Open menu" on a phone.

## Changes

| File                                                           | Change                                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `e2e/support/main-menu.ts`                                     | `openMainMenu(page)`: opens the sheet on a phone, uses the sidebar on a wide screen |
| `e2e/new-workout-defaults.spec.ts`, `e2e/workout-crud.spec.ts` | Use the helper                                                                      |
| `e2e/layout.spec.ts`                                           | An overflow failure names the elements past the edge                                |

## Notes

The remaining failure is a managed file: at 320px the top bar's action row of `app-shell.tsx` (source: design-system) ends at 328px. It is fixed in design-system, not here, so #572 stays open and workout-memo's `features.mobileE2e` stays off until then.
