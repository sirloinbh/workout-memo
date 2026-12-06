# #586 Dashboard KPI cards, shared bar chart and bullet charts

## Why

The dashboard stat cards showed only a number, the volume chart was hand-drawn with no tooltip or screen reader values, and cardio goal progress was a plain bar.

## Changes

| File                          | Change                                                                                                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspace/stats-grid.tsx`    | Workout days, volume and sets use `KpiCard`: change from the previous period of the same length plus a sparkline of the period's buckets. The previous period loads in the card (`view=compare`, ignored by the server) and a failure only hides the change |
| `workspace/cardio-kpi.tsx`    | The dashboard cardio card as a `KpiCard` (replaces `CardioSummaryCard` in `cardio/cardio-tab.tsx`, which had no other user)                                                                                                                                 |
| `workspace/period-buckets.ts` | Bucketing moved out of `volume-chart.tsx` (day / 12 weeks / chosen range, `rangeBuckets`), shared by the chart and the sparklines, plus `previousPeriod` and `deltaOf`                                                                                      |
| `workspace/volume-chart.tsx`  | Shared `BarChart` with tooltip and a table for screen readers                                                                                                                                                                                               |
| `cardio-goals/goal-card.tsx`  | The weekly or monthly progress bar is a `BulletChart` (`role="meter"`, target tick)                                                                                                                                                                         |
| Tests                         | Dashboard tests read the chart table and KPI cards; new `period-buckets.test.ts`                                                                                                                                                                            |

## Notes

- "Goal achieved" stays a `StatCard`: it is a count with no previous-period meaning.
- Strength goals only carry `achieved`, with no numeric progress from the API, so they have no bullet chart. A progress value would need a backend change; not done here.
- The shared bar chart has no "highlight the latest bar" and thins x labels itself, so the old label tiers and last-bar highlight are gone.
- Visual baselines of the dashboard and goals screens change; they are regenerated from the CI `visual-baselines` artifact.

## Visual baselines

10 files under `e2e/__screenshots__/ui-visual.spec.ts/` were updated from the CI `visual-baselines` artifact: `dashboard` (360, 390, 768, 1280), `goals` (360, 390, 768, 1280) and `goal-editor` (768, 1280). The changes are the KPI cards, the shared bar chart and the bullet chart; no other screen differed.
