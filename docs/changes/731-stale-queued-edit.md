# 731. A stale queued edit no longer overwrites a newer save of the same workout

[Issue #731](https://github.com/sirloinbh/workout-memo/issues/731). Follows [#476](476-offline-save-queue.md).

- A save of a log that the server accepts removes older edits of that log from the phone's queue. A newly queued edit
  takes the place of older queued edits of the same log. New logs (`POST /workouts`) are never merged.
- The phone remembers when it last saved each log (`localStorage`, `workout-memo:saved-logs:v1`, newest 200). A queued
  edit that conflicts is resent on the server's version only when it is newer than that save. The #476 decision (last
  write wins) therefore holds against another device, not against a newer save from the same phone.
- Otherwise the edit is kept as rejected and the user chooses: Retry sends it over the newer save, Discard drops it.
- Replacing a queue entry is one IndexedDB transaction, so a cut-off keeps the old entry or the new one, never none.
- New `GET /api/workouts/:id` (one log, 404 when it is missing). A conflict reads that log instead of 361 days of logs,
  so a log moved far away is no longer reported as deleted. Chosen over a version in the 409 body because the managed
  request helper (`frontend/src/lib/api.ts`) passes on only the error message.

## Tests

- `offline/sync.test.ts`: queue A, save B, flush keeps B; an older edit that is still queued asks the user; an edit
  removed during its own resend does not come back; a conflict makes no ranged request.
- `offline/queue.test.ts`: the cut-off, the single transaction, and which entries a save replaces.
- `offline/use-offline-sync.test.tsx`: Retry counts as made now.
- `workout-draft.test.tsx`: a direct save in the editor drops the older queued edit of that log.
- `responses-core.integration.test.ts`: the new route's 200 and 404 (needs a test database; CI).
