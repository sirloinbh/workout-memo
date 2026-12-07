# #587 New-record stamp, confetti and week-streak badge

## Why

After a save, `new-records.tsx` listed records as plain text with a small badge, and the activity calendar showed the week streak as a sentence. The design system's completion patterns (`CompletionStamp`, `Confetti`, `AchievementBadge`, `useReducedMotion`) were already synced into `frontend/src/components/` (managed, not edited).

## Changes

- `frontend/src/workspace/new-records.tsx`: each record carries a `CompletionStamp` ("New record"), and one `Confetti` burst plays per save. Under `prefers-reduced-motion` the `Confetti` renders nothing. The section is a live region (`role="status"`), so the text is the primary feedback and the burst is decorative. A new save is a new set of records and replays the burst.
- `frontend/src/workspace/activity-calendar.tsx`: the week streak is an `AchievementBadge` ("Week streak", "N weeks in a row · Best: M weeks"; earned while the current streak is above 0), and the card description keeps the rule ("a week counts with at least one workout, Monday to Sunday").
- Tests: `new-records.test.tsx` (stamp and text, live region, confetti, reduced motion, non-record) and `activity-calendar.test.tsx`.
- The `Streak` component counts days in a row, which is not this app's week streak, so it is not used.
- Visual baselines of the Dashboard change (the calendar header); refreshed from CI, see the PR.

## Verification

Focused tests pass locally; the full frontend run, e2e and visual run in CI.

## Baselines

4 files updated (`dashboard-360/390/768/1280.png`) from the `visual-baselines` artifact of the CI run; only the Dashboard changed (the week-streak badge in the calendar header).
