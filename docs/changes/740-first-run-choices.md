# 740. No choice without an effect in the first-run form

[Issue #740](https://github.com/sirloinbh/workout-memo/issues/740)

- The first-run form no longer asks for a weight unit, a currency or a time zone, because no screen or job reads them. It
  says what is in force: kilograms, Korean time and weeks that start on Monday.
- Continue saves the values in force (Asia/Seoul, kg, KRW), so the guide does not show again. The welcome step and "Skip
  for now" are unchanged. Settings that were saved before stay as they are.
- Real lb support is a separate feature: it needs a conversion at every weight input and display, and a row in Settings.

## Checks

- `first-run-guide.test.tsx` (5) passes; lint and the frontend typecheck pass.
- Chrome at 390x844 and 1440x900 on a production build: welcome, the new step, Continue opens the app; no sideways scrolling.
