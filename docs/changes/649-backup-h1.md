# #649 Backup & Export page title and heading order

## Why

`backup.tsx` started with a page-level `<h2>` and had no `h1`, and the restore preview used an `<h4>` under `h3` card titles, so a screen reader met a page with no top heading and a skipped level. Other screens use `PageHeader`. This is separate from #645 (`document.title` per route).

## Changes

- `frontend/src/backup.tsx`: `PageHeader` (`h1` "Backup & Export"); the three card titles are `h2` (`asHeading="h2"`); the preview title is `h3`.
- `frontend/src/backup.test.tsx`: one `h1`; card titles are level 2 and the preview level 3.
- Visual baselines of the Backup screen are refreshed from CI (see the PR).

## Verification

`backup.test.tsx` and `routing.test.tsx` pass locally; lint, typecheck, format and the standards check pass; the full frontend run is left to CI.

## Baselines

4 files updated (`backup-360/390/768/1280.png`) from the `visual-baselines` artifact of the CI run; only the Backup screen changed (the larger `h1` title).
