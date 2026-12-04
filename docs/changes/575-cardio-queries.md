# #575 Load the cardio tab through TanStack Query

## Why

The cardio panel, the records card and the import preview each had their own load effect, "only the newest request may replace the list" guard and refresh counters, next to screens that already use `useApiQuery`.

## Changes

| File                                                                           | Change                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/cardio/api.ts`                                                   | `cardioKey`, `useCardioSessions(from, to)`, `useCardioRecords()`, `useDeleteCardioSession()` (invalidates the cardio key) and `fetchCardioSessions(client, from, to)`; `getCardioRecords` and `deleteCardioSession` removed |
| `frontend/src/cardio/cardio-panel.tsx`                                         | The list is a query keyed by the range: the load effect, the newest-request guard and the `load` function are gone; save, delete and import invalidate the cardio key                                                       |
| `frontend/src/cardio/cardio-records.tsx`, `cardio-stats.tsx`, `cardio-tab.tsx` | Records are a query; the `refreshKey` counter is removed                                                                                                                                                                    |
| `frontend/src/cardio/cardio-import.tsx`                                        | The duplicate check reads the stored sessions through the same cache entry as the list (always asking the server)                                                                                                           |
| `frontend/src/workspace/journal-page.tsx`                                      | Drops its own invalidation: the panel now does it                                                                                                                                                                           |
| `frontend/src/test/query.tsx` + cardio tests                                   | `renderWithQuery`: a fresh QueryClient without retries                                                                                                                                                                      |

## Notes

All cardio reads live under the key `['cardio-sessions']`, so one invalidation after a write also refreshes the dashboard summary. The import's own `reload` counter stays: it re-reads the stored sessions after a refused save, which is a different trigger from the list refresh.
