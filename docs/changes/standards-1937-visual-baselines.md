# project-standards#1937 Update visual baselines for design-system 1.12.0

## Change

- `e2e/__screenshots__/ui-visual.spec.ts/`: updated 42 baselines from the pictures CI took in run 52652635875.

## Reason

design-tokens 1.2.0 has the styles that the kit already used and 1.1.1 did not have:

- The numbers on the dashboard and body cards have their large size again (`text-stat`), so those pages are up to 45 px higher.
- Dialog and card titles have their real size (`text-title`), and the page behind a dialog is dark (`--overlay`).
- Under 768px the app switcher is behind the "Apps and theme" button in the top bar (design-system#389).

## Verification

- Looked at the dashboard, body, level, backup, goal editor and workout editor pictures. Only the parts above differ.
- The other pictures were checked by their pixel difference (3% or less) only.
- Both attempts of the CI run took the same 42 pictures, byte for byte.
