import { expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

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

test('an invite can be tried again when there was no connection', async ({ page }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const { invite } = await connect(id, cookie).next('welcome');
  await page.route('**/invite', (route) => route.abort(), { times: 1 });
  await page.goto(`/j/${id}#${invite}`);
  await expect(page.getByText("Can't reach the server")).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).tap();
  await expect(page.getByLabel('Your name')).toBeVisible();
});

test('the licences of what others have shared are there to read', async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  await signIn(context, cookie);
  await page.goto(`/g/${id}`);
  await page.getByRole('button', { name: 'You and this device' }).tap();
  await page.getByText('Made with what others have shared').tap();
  for (const work of ['Chess pieces', 'chess.js']) await expect(page.locator('.licences pre')).toContainText(work);
});
