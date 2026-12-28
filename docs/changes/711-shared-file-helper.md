# Use the shared CSV helper (#711)

## What changed

- The CSV exports escape cells with `csvCell` from `backend/src/standard/files.ts`. The output is the same as before.
- The app takes no files on the server (the cardio import sends rows as JSON), so there is no upload to check.

## Tests

The existing export tests cover the formula guard.
