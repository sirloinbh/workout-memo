# Apply the owner rule to the AI tools, every spelling of a path and the backup file (#721, #722, #723)

## What changed

- The owner-only paths are compared without regard to letter case, the way Express matches routes.
- The AI tool routes now take the same access rule as `/api`: while the database role skips row-level security, a tool call signed for anyone but the owner is refused with 403, for read and write tools. When the role is isolated, a call runs as its own user and is no longer marked as the owner's.
- The backup file holds the Level section only for the owner, and a backup preview by another user skips it.

## Tests

- `backend/test/user-scope.test.ts`: tool calls for another user, and owner-only paths in several letter cases.
- `backend/test/user-scope.integration.test.ts`: the same paths through the real router (needs `TEST_DATABASE_URL`, runs in CI). It also checks the Level section of the backup and the preview.
