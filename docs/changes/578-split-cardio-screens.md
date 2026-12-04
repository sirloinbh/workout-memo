# #578 Split the large cardio screens (part 1)

## Why

`cardio-goals.tsx` (626 lines) and `cardio/cardio-import.tsx` (545) each mixed types, pure helpers, requests and markup.

## Changes

| File                                 | Change                                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/cardio-goals/`         | Replaces `cardio-goals.tsx`: `index.tsx` (the `CardioGoals` export, 134 lines), `goal-card.tsx`, `goal-form.tsx` (298), `model.ts` (types, formatting helpers, request) |
| `frontend/src/cardio/import-rows.ts` | The import's row type and pure helpers (`bodyOf`, `rangeOf`, `summaryOf`, limits) moved out of `cardio-import.tsx` (now 477 lines)                                      |

Code was moved as it was; no test expectation changed.

## Not done (stays in #578)

Splitting the rest of `cardio-import.tsx` into the file picker, the preview table and a `useCardioImport` hook, and `cardio-form.tsx` and `analysis.tsx`.
