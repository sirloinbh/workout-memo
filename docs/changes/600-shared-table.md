# #600 Use the shared Table

Part of project-standards#1177 (second round). Six data tables use the kit `Table` components instead of raw `<table>` markup with their own scroll wrappers and cell classes.

## Change

| File                                                                                                                                        | Content                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/analysis.tsx`, `progress.tsx`, `record-board.tsx`, `inbody-import.tsx`, `cardio/cardio-import.tsx`, `cardio/cardio-stats.tsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`. The kit table is its own labelled, focusable scroll region, so the local wrapper divs and the `cell` class constants are gone. Tables that had no caption get a `sr-only` caption with the name of their old region |

## Notes

- Left: `workspace/activity-calendar.tsx` (a calendar grid, not a data table).
- The tables now have the kit border, header background and padding (visual change; names and texts are unchanged).
- Visual baselines: the four `analysis` screenshots (360, 390, 768, 1280 px) are updated because the body-part table inside the analysis weeks now has the kit border and padding. No other screen changed.
