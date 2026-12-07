# #655 Remove the repeated title and legend on the Dashboard volume card

## Why

Since #586 the card showed the heading "Training volume", the chart caption "Volume by period" and a "Volume (kg)" legend, all saying the same thing; the axis already shows kg.

## Changes

| File                                        | Change                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/workspace/dashboard-page.tsx` | Drops the legend (`CardAction`)                                                                                                               |
| `frontend/src/workspace/volume-chart.tsx`   | The chart caption is visually hidden (`sr-only`), so the card heading is the one visible title and screen readers still hear the chart's name |
| `frontend/src/period.test.tsx`              | One visible title, no legend                                                                                                                  |

## Notes

4 files under `e2e/__screenshots__/ui-visual.spec.ts/` were updated from the CI `visual-baselines` artifact: `dashboard` at 360, 390, 768 and 1280. No other screen differed.
