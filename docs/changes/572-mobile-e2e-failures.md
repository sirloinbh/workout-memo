# #572 Fix the phone-width e2e failures

## Why

The first run of the mobile Playwright project (project-standards#1349) failed 3 specs: a real sideways scroll at 320px on `/`, and two specs that looked for the main menu in the sidebar, which is a sheet behind "Open menu" on a phone.

## Changes

| File | Change |
|---|---|
| `e2e/support/main-menu.ts` | `openMainMenu(page)`: opens the sheet on a phone, uses the sidebar on a wide screen |
| `e2e/new-workout-defaults.spec.ts`, `e2e/workout-crud.spec.ts` | Use the helper |
| `e2e/layout.spec.ts` | An overflow failure names the elements past the edge |

## Notes

The sideways scroll fix is added in a following commit once CI names the element.
