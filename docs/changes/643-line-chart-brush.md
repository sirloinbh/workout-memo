# #643 Drag-to-select range on the body and running pace line charts

## Why

#588 moved the Body trends and the running pace trend to the shared line chart, but the shared `BrushChart` was bar-only, so range selection was left out. design-system v1.8.0 (synced in #678) adds a line variant.

## Changes

| File                                     | Change                                                                                                                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/range-line-chart.tsx`      | New `RangeLineChart`: the shared `BrushChart` (line variant) as an overview strip above the shared `LineChart`, which draws only the selected points with its own axis, tooltip and table |
| `frontend/src/body.tsx`                  | Each Body trend uses `RangeLineChart`                                                                                                                                                     |
| `frontend/src/cardio/cardio-stats.tsx`   | The running pace trend uses `RangeLineChart`; the strip plots `slowest pace - pace` (it cannot draw negative values) and reads it back as a pace                                          |
| `body.test.tsx`, `cardio-stats.test.tsx` | New range-selection tests; the "record saved" check looks for its text among the status regions, because each strip keeps its own status line                                             |

## Notes

- Keyboard and screen reader paths are the shared brush's: drag, click, Shift+click, Shift+arrow keys, Escape or "Clear", and a status line naming the selected period.
- The strip starts its value axis at 0 (shared brush behaviour), so a body weight strip looks flat; the zoomed line chart below keeps the fitted axis.
- A new period with fewer records keeps the part of the range that still fits, else shows everything.
- Tap targets (#104): the strip's points are at least 44px wide (the first CI run failed the 768px touch checks at 30px), so a long series scrolls sideways inside the strip while the title and the status line stay in view.
- Visual baselines: 4 files updated from the CI `visual-baselines` artifact (`body-360/390/768/1280.png`), only the Body screen, because each trend now has the strip above its chart.
