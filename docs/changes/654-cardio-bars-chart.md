# #654 Draw the cardio weekly and monthly bars with the shared bar chart

## Why

`Trend` in `cardio/cardio-stats.tsx` still drew its bars by hand (`title` per bar, one long `aria-label`) after #586 and #588 moved the other charts to the shared ones.

## Changes

| File                                        | Change                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/cardio/cardio-stats.tsx`      | `Trend` keeps its heading and "Max ..." line and draws the bars with the shared `BarChart`: tooltip and a table of the same values for screen readers. The chart caption is visually hidden (the heading is the visible title). The chart sits in a wrapper that scrolls inside the card. Session counts use an even axis top so every tick is a whole number. The unused `unit` prop is gone |
| `frontend/src/cardio/cardio-stats.test.tsx` | Reads each chart's table (one row per week or month)                                                                                                                                                                                                                                                                                                                                          |

## Notes

X labels are the buckets' own short labels (`11/2`, `Nov`). The cardio visual baselines change if a screen shows these charts (regenerated from the CI artifact).
