# #576 One route table in App

## Why

`app.tsx` had two `<Routes>` blocks (pages that draw their own header, and pages App frames) joined by an `ownPage` list, so adding a page meant editing both.

## Changes

- `frontend/src/workspace/page-frame.tsx`: `PageChrome` provides the shared banners (load error, storage warning, save notice, sync status, new records, local draft); `PageFrame` places them (header, banners, content; or content, banners with `own`).
- `app.tsx`: one `<Routes>`; the `ownPage` list is gone. Own-header pages (including Goals and Machines) use `PageFrame own`, so the banners stay after their content as before.
- `test/nav.ts`: `openFromSettings` waits for the link (the page now loads under the single Suspense).

## Not done

The editor draft/recovery state is still in App; moving it is a separate cut.
