# 751. API docs with the real messages and tools

[Issue #751](https://github.com/sirloinbh/workout-memo/issues/751)

- `docs/api.md` quoted Korean error messages that the API stopped sending. It now quotes the English ones from the code.
- The tool table has `schedule_items`, and `database/README.md` says that v4 backup files are supported.
- The restore confirmation phrase was already corrected to `Replace all` in both docs before this card. A test now
  compares it, and the list of AI tools, with the code.

## Checks

- `api-contract.test.ts` (4) passes; lint and the backend typecheck pass.
- No browser check: no screen changed.
