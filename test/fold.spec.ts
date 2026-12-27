import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const OPEN = { width: 951, height: 669 }; // An iPhone Duo.
test.use({ viewport: OPEN });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); // Opened from the Home Screen.
  await page.goto('/');
});

/** Lets the phone say something about its screen that isn't so. Real ones have said all that follows here. */
const says = (page: Page, seen: { height: number; offsetTop?: number }, clientHeight: number = OPEN.height): Promise<void> =>
  page.evaluate(([seen, clientHeight]) => {
    for (const [name, value] of Object.entries(seen)) Object.defineProperty(visualViewport, name, { configurable: true, value });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: clientHeight });
    visualViewport!.dispatchEvent(new Event('resize'));
  }, [seen, clientHeight] as const);

const takes = (page: Page, y: number, height: number): Promise<void> =>
  expect.poll(() => page.locator('#root').boundingBox()).toEqual({ x: 0, y, width: OPEN.width, height });

test('the app fills a phone that was just opened', async ({ page }) => {
  for (const height of [0, -33554432, 273]) {
    await says(page, { height });
    await takes(page, 0, 669);
  }
});

test('the app stays clear of the keyboard, and only of that', async ({ page }) => {
  const field = page.getByLabel('Your name');
  await field.focus();
  await says(page, { height: 374, offsetTop: 200 });
  await takes(page, 200, 374);
  await field.blur(); // The phone doesn't say that the keyboard has gone.
  await takes(page, 0, 669);
  await says(page, { height: 618, offsetTop: 47 }); // Or it keeps a strip below the page covered.
  await takes(page, 47, 618);
});

test('the app asks for a strip that is missing above it, but not forever', async ({ page }) => {
  const asked: string[] = [];
  await page.exposeFunction('hear', (content: string) => asked.push(content));
  const usual = await page.evaluate(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]')!;
    new MutationObserver(() => (window as unknown as { hear(content: string): void }).hear(viewport.content)).observe(viewport, { attributes: true });
    return viewport.content;
  });
  await says(page, { height: 587 }, 587);
  await expect.poll(() => asked.length).toBe(6);
  await page.waitForTimeout(2000);
  const other = usual.replace('viewport-fit=cover', 'viewport-fit=auto');
  expect(asked).toEqual([other, usual, other, usual, other, usual]);
});
