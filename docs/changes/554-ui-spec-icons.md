# 554 Apply the UI spec and the shared icon map

Part of sirloinbh/project-standards#1221. Compared with design-system v1.1.0 `docs/ui-spec.md` (icons, icon sizes, type scale, spacing steps, control heights). Managed files (`components/ui`, `components/layout`, `sign-in.tsx`, `lib/apps.ts` and the other delivered ones) are not edited here. Another lane's work on #549 (shared helpers) touches import lines in some of the same files; it merges main afterwards.

## Differences fixed

- Icons: 20 files imported `lucide-react` icons for meanings the shared map covers. They now come from `lib/icons`: `AddIcon` (Plus), `PreviousIcon`/`NextIcon` (analysis, activity calendar), `DownloadIcon` (backup), `ExpandIcon` (cardio form), `UploadIcon` (cardio import button), `TimeIcon` (duration goal), `DayLogIcon` (menu, stats grid, workout records), `CloseIcon` and `DeleteIcon` (workout editor, workout records), `DashboardIcon` and `SettingsIcon` (menu). Routine Builder moved from `ClipboardList` and the cardio statistics from `BarChart3`, both listed alternates of other meanings, to `ListChecks` and `ChartLine`. One-off icons (`Scale`, `Target`, `Trophy`, `Dumbbell`, `Activity`, `Footprints`, `ArrowRight`) stay on `lucide-react`.
- Icon sizes: the numeric `size={19}`, `22`, `16` and `15` props are the shared scale (`ICON_SIZE.menu` 20px, `feature` 24px, `inline` 16px).
- Type scale: raw `text-sm`, `text-xs`, `text-lg` and `text-base` are `text-body-sm`, `text-meta`, `text-title` and `text-body` (including the 16px touch rule `md:pointer-coarse:text-body`). The badges that set `text-xs` on top of the shared `Badge` use the Badge's own size; the "New record" pill is a `Badge`.
- Form fields: `components/form-styles.ts` held a copy of the field look for the 21 bare `<select>` and the `<textarea>` elements of the forms. It now builds on the shared `fieldClasses` (`text-body`, 14px from `md`, 16px on touch) with the spec heights: 40px on a pointer screen and 48px on touch for selects (were 36px and 44px), 80px and 96px minimum for text areas.
- Spacing: half steps are 4px steps (`gap-1.5` to `gap-2`, `gap-2.5` to `gap-3`, `gap-0.5` to `gap-1`, `py-1.5` to `py-2`, `p-3.5` to `p-4`, `md:py-2.5` to `md:py-3`, `w-3.5` to `w-4`, `size-1.5` to `size-2`, and the like).

## Not changed

- The set row's compact `<select>` in `workspace/workout-editor.tsx` keeps its own `h-9` (the editor is left to its own change), and the large goal icon `text-[32px]` in `goals-page.tsx` is a decorative glyph.
- Chart and layout geometry that is not a type, spacing or radius step: `gap-px`, `min-w-0.5` (hairlines in the charts), `min-h-[100px]`, and `max-md:ml-14.5` in the machines list (it lines the name up under the icon box).
- `sign-in.tsx` (managed) is fixed centrally (project-standards#1259) and `lib/apps.ts` (generated) imports the registry icon by name on purpose.
- Screenshots: the 44 `e2e-visual` baselines that changed (spacing, select height, icon size) are replaced with the CI candidates after checking them.

## Verification

- `eslint` with a temporary local config that adds `iconImportConfig()` (not committed; `eslint.config.mjs` is managed): no report in the app's own files except the generated `lib/apps.ts`.
- Format, lint, typecheck, `standards:check` and the frontend tests (see the PR).
