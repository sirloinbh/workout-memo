# 746. Replace all restore: count deleted rest days and keep shared brands

[Issue #746](https://github.com/sirloinbh/workout-memo/issues/746)

- "Replace all" deletes the routines, and their rest days go with them (`ON DELETE CASCADE`), whatever the version of
  the file. The preview and the result now count those rest days for a v1-v3 file too; before, they said 0.
- "Replace all" no longer deletes brands. Brands are shared by every user, so deleting one that another user's machine
  uses failed the whole restore on a role bound by row-level security. The brands of the file are matched by name, as
  they already were, and only missing ones are added. A brand that the file does not have therefore stays.
- `database/README.md` and the comment in `backup-schema.ts` say what a v1-v3 replace deletes. The README and
  `docs/api.md` also named an old Korean confirmation phrase; the API expects `Replace all`.
- No migration and no change to stored data.

## Tests

- `backup.integration.test.ts`: a v3 replace reports two deleted rests in the preview and the result, and none are left;
  a replace on a role bound by row-level security succeeds while another user's machine uses a brand, and keeps both.
- The integration tests need a test database, so they run in CI.
