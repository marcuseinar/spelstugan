import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

test.beforeEach(async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  anna.send({ type: 'new-game', kind: 'village', against: [2] });
  await signIn(context, cookie);
  await page.goto(`/g/${id}/${(await anna.next('channel')).channel.id}`);
});

const back = (page: Page): Promise<void> => page.getByRole('button', { name: 'Back', exact: true }).tap();

test('a dialog stays open until you are done with it', async ({ page }) => {
  const dialog = page.getByRole('dialog');
  await back(page);

  await page.getByRole('button', { name: 'You and this device' }).tap();
  await dialog.locator('input[type=file]').dispatchEvent('cancel', { bubbles: true }); // You thought better of a photo.
  await expect(dialog).not.toHaveAttribute('data-closing');
  await dialog.getByRole('button', { name: 'Close' }).tap();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'New channel' }).tap();
  const { x, y, width, height } = (await dialog.getByRole('textbox').boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2); // You select what you wrote, and let go outside.
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 3 });
  await page.mouse.up();
  await expect(dialog).not.toHaveAttribute('data-closing');
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
});

test('the first tap after a quick movement over the board counts', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only there a test can move a finger.');
  const browser = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number }[]): Promise<unknown> => browser.send('Input.dispatchTouchEvent', { type, touchPoints });
  const [drawer, more] = [page.getByRole('button', { name: 'What gives points' }), page.getByRole('button', { name: 'More', exact: true })];
  await drawer.tap();
  await expect(drawer).toHaveAttribute('aria-expanded', 'false');
  for (let time = 0; time < 3; time++) {
    const { x, y, width, height } = (await page.locator('.map').boundingBox())!;
    for (let step = 0; step < 6; step++) await touch(step === 0 ? 'touchStart' : 'touchMove', { x: x + 0.8 * width - 40 * step, y: y + height / 2 });
    await touch('touchEnd');
    await page.waitForTimeout(300); // As soon as a thumb gets there.
    const button = (await more.boundingBox())!;
    await touch('touchStart', { x: button.x + button.width / 2, y: button.y + button.height / 2 });
    await touch('touchEnd');
    await expect(page.getByRole('menu')).toBeVisible({ timeout: 2000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
});
