import { expect, test } from '@playwright/test';

import { openMainMenu } from './support/main-menu.js';

// #669: the browser's Back button cannot be blocked, so a changed routine form is kept as a local draft
// and offered again. Runs on the desktop and the 375×812 phone project.
test('Back from a changed routine form keeps the draft, and Restore brings it back', async ({
  page,
}) => {
  await page.goto('/dashboard');
  await (await openMainMenu(page)).getByRole('link', { name: 'Routine Builder' }).click();
  await expect(page).toHaveURL(/\/routines$/);
  await page.getByRole('button', { name: 'Create new routine' }).click();
  await page.getByRole('textbox', { name: 'Routine name' }).fill('Back test plan');
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  // #682: after Back the dashboard is still re-rendering, which replaced the sheet's link under the click on the
  // phone. Wait for it to settle, and retry the open-and-click as one unit (closing a sheet a failed try left open).
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(async () => {
    if (await page.getByRole('dialog').isVisible()) await page.keyboard.press('Escape');
    await (
      await openMainMenu(page)
    )
      .getByRole('link', { name: 'Routine Builder' })
      .click({ timeout: 5000 });
    await expect(page).toHaveURL(/\/routines$/, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  const card = page.getByRole('region', { name: 'Routine draft' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Restore draft' }).click();
  await expect(page.getByRole('textbox', { name: 'Routine name' })).toHaveValue('Back test plan');
  await expect(card).toBeHidden();
  // Leave the browser clean for the next test: discard through the Cancel question.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
});
