# #653 Draw the Exercise Analysis trend with the shared bar chart

## Why

`Trend` in `analysis-parts.tsx` drew bars with inline heights, a `title` per bar and one long `aria-label` as the only text alternative.

## Changes

| File                              | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/analysis-parts.tsx` | `Trend` uses the shared `BarChart` (best weight per date): tooltip, and a table for screen readers. Max reps and the estimated 1RM are each point's note (shown in the tooltip and the table). X labels are `M/D`. The chart sits in a `relative` wrapper that scrolls inside the card, so its label row cannot widen the page (see #588) and the screen-reader-only table (absolutely positioned) is clipped by it instead of widening `/analysis` by 16px at 768px |
| `frontend/src/analysis.test.tsx`  | Reads the chart's table instead of the `aria-label`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `frontend/src/analysis.tsx`       | The phone grid column is `minmax(0,1fr)`: the implicit `auto` column grew to the chart's label row and widened `/analysis` by 11px (found by the CI overflow check)                                                                                                                                                                                                                                                                                                  |

## Notes

A date with no best weight is a gap (`—`) instead of a zero-height bar. The analysis visual baselines change (regenerated from the CI artifact).
