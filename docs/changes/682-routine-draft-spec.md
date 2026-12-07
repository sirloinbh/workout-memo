# #682 Stabilise the routine draft Back e2e spec on the phone project

## Why

Main CI run 47822337359 failed on `[mobile] e2e/routine-draft.spec.ts`: after `page.goBack()` the "Routine Builder" link in the More sheet was "not stable" and then "detached from the DOM" until the 30 s timeout. The same code passed on the sync branch (run 47818241375) and #678 changed no shell or menu file, so the cause is a race in the spec: the dashboard was still re-rendering after Back when the sheet was opened.

## Changes

| File                        | Change                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `e2e/routine-draft.spec.ts` | After Back, wait for the dashboard heading and network idle, then retry "open menu and click Routine Builder" as one unit (`toPass`) |

## Notes

No app code or managed file changed. DB and e2e tests run in CI only (no test DB variable in this environment).
