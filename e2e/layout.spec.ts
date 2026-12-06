import { expect, test } from '@playwright/test';

// #71: no page may scroll sideways on a phone. #159: the main menu opens as a sheet there.
const pages = [
  '/',
  '/journal',
  '/dashboard',
  '/goals',
  '/analysis',
  '/routines',
  '/body',
  '/machines',
  '/backup',
  '/settings',
  // #561: the Level menu.
  '/level',
];

// #184: the app is dark only, whatever was saved before the mode menu went away.
test('Shows dark even if the saved value is light and has no display mode menu', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const html = page.locator('html');
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(html).not.toHaveClass(/\blight\b/);
  await expect(page.getByRole('button', { name: /Theme:/ })).toHaveCount(0);
});

for (const width of [320, 390])
  test(`the page does not overflow horizontally at ${width}px width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of pages) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      // Name the widest offenders in the failure message so a sideways scroll can be traced to an element.
      const offenders =
        scrollWidth > width
          ? await page.evaluate((limit) => {
              const out: string[] = [];
              for (const el of document.querySelectorAll('body *')) {
                const box = el.getBoundingClientRect();
                if (box.width > 0 && box.right > limit + 0.5)
                  out.push(
                    `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(box.right)}`,
                  );
              }
              return out.slice(0, 8);
            }, width)
          : [];
      expect(
        scrollWidth,
        `${path} scrollWidth; past the edge: ${offenders.join(' | ')}`,
      ).toBeLessThanOrEqual(width);
    }
    // #583: on a phone the main menu opens as a sheet from the bottom bar's More tab. Every menu link
    // stays visible and inside the viewport.
    await page.getByRole('button', { name: 'More' }).click();
    const sheet = page.getByRole('dialog');
    // Measure after the sheet has slid in.
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const links = sheet.getByRole('navigation', { name: 'Main menu' }).getByRole('link');
    await expect(links).toHaveCount(8);
    for (const box of await links.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    )) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
    }
  });
