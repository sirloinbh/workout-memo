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

A date with no best weight is a gap (`—`) instead of a zero-height bar. 2 files under `e2e/__screenshots__/ui-visual.spec.ts/` were updated from the CI `visual-baselines` artifact: `analysis` at 768 and 1280 (the trend is not drawn at 360 and 390). The artifact also held slightly different `backup` images, but that test passed and the screen is not part of this change, so they were not taken.
