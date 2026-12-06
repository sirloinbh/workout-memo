# Page title for every route (#645)

## Purpose

Every page had the same browser tab title because only `index.html` set `<title>`. The tab, history and the phone's app switcher now name the page (WCAG 2.4.2). Part of epic #582.

## Changes

| File                            | Change                                                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/app.tsx`          | `pageTitles` names every page, including Machine Library and Backup & Export (reached from Settings); an effect sets `document.title` to `<page> · FORM` |
| `frontend/src/routing.test.tsx` | A title test for each of the ten routes and one for moving between pages; the shared mock returns empty objects for `/api/analysis` and `/api/level`     |

## Notes

- The title format `<page> · FORM` is a code-shape choice with no layout change; the `index.html` title stays as the fallback before the app loads.
- Unknown addresses redirect to the Day log, so they get its title.

## Verification

- `npm test -w frontend -- src/routing.test.tsx`: 22 passed.
- `npm run check`: passed (rc=0). DB and e2e tests ran in CI only.
