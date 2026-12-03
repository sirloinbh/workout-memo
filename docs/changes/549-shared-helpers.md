# Use the shared plural and service date helpers (#549)

Part of sirloinbh/project-standards#1177.

- `plural` in `labels.ts` is removed; 13 files import `plural` from `lib/format` (it also groups thousands: `1,200 sets`).
- `seoulDate` in `date.ts` is removed; the callers use `serviceToday` from `lib/format`.
- Left for later: the Monday-based `weekStart` in `cardio/stats.ts`, tables and empty states.
