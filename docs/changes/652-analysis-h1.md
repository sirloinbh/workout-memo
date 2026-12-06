# #652 Give the Exercise Analysis page an h1 page header

## Why

`analysis.tsx` opened with an h2 and no `PageHeader`, so the page had no h1 and its heading order started at level 2. The other pages use `PageHeader`.

## Changes

| File                             | Change                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/analysis.tsx`      | The h2 becomes `PageHeader` with the title "Exercise Analysis" and the old subtitle as its description; sections stay h2 and h3 below it |
| `frontend/src/analysis.test.tsx` | One h1, named "Exercise Analysis"                                                                                                        |

## Notes

The browser tab title is #645, not this card. Visual baseline for the analysis screen changes (regenerated from the CI artifact).
