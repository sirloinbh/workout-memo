# #578 Split the large cardio screens (part 2)

## Why

After part 1 (#614), `cardio-import.tsx`, `cardio-form.tsx` and `analysis.tsx` were still 476, 468 and 512 lines.

## Changes

| File                                                   | Change                                                                                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/cardio/import-preview.tsx`               | The import's preview table and page buttons (`ImportPreview`); `cardio-import.tsx` 476 → 361 lines                           |
| `frontend/src/cardio/form-draft.ts`                    | The form's types, extra-field list and draft helpers; `cardio-form.tsx` 468 → 384 lines (it still exports `LinkableWorkout`) |
| `frontend/src/analysis-model.ts`, `analysis-parts.tsx` | The analysis page's types, formatting helpers and request, and its `PartTable` and `Trend`; `analysis.tsx` 512 → 395 lines   |

Code was moved as it was; no test expectation changed.

## Not done

The three screens are still a little over 300 lines each (the form, the import and the analysis component bodies); a `useCardioImport` hook would be the next cut.
