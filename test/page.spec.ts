import { expect, test } from '@playwright/test';

// Just after a delivery the files of a page can be missing for a moment, see index.html.
for (const type of ['js', 'css']) {
  test(`the page tries again while its .${type} is missing`, async ({ page }) => {
    let asked = 0;
    await page.route(`**/assets/index-*.${type}`, (route) => route.continue(++asked < 3 ? { url: route.request().url().replace('index-', 'not-there-yet-') } : {}));
    await page.goto('/');
    await expect(page.locator('#root')).toHaveCSS('position', 'fixed');
    await expect(page.getByRole('heading').first()).toBeVisible();
    expect(asked).toBe(3);
  });
}
