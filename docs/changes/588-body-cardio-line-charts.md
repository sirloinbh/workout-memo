# #588 Body measurements and cardio pace on the shared line chart

## Why

`body.tsx` and `cardio/cardio-stats.tsx` each hand-drew an SVG polyline with `ChartDot` points and their own scaling code, with no tooltip.

## Changes

| File                                            | Change                                                                                                                                                                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `body.tsx`                                      | `Trend` uses the shared `LineChart`: tooltip with date and value, table for screen readers. One point per record; a record without the metric is a gap that breaks the line (never a 0). The axis is the data range plus 10% |
| `cardio/cardio-stats.tsx`                       | `PaceTrend` uses `LineChart`. Pace is plotted negated so a faster pace stays higher, and shown positive (`m:ss/km`) in the axis, tooltip and table                                                                           |
| `chart-dot.tsx`                                 | Deleted, with the local scaling code                                                                                                                                                                                         |
| `body.test.tsx`, `cardio/cardio-stats.test.tsx` | Read the chart's table, gaps, line breaks and tooltip instead of SVG `aria-label` and dots                                                                                                                                   |

## Notes

- The screen reader summary of first and last value is now the chart's table (every value) under the figure caption.
- X labels are `M/D` (for example `3/4`), not full dates: the chart's label row is nowrap text, and full dates widened `/body` by 76px at 360 and 390px (found by the CI overflow check).
- Points sit one per record, evenly spaced, not by calendar day as before.
- **Not done: drag-to-select range (chart-brushing).** The shared `BrushChart` is bar-only and the managed chart code cannot be edited here; the period selector still narrows the range. Raised with the coordinator.
- No min/max band: body records have no reference range to draw, so `AreaChart` is not used.
- Visual baselines: 4 files (`body` at 360, 390, 768 and 1280) were regenerated from the CI `visual-baselines` artifact; no other screen differed.
