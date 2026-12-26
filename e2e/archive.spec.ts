// Past days and practice: playable end to end, never saved.
import { expect, test } from '@playwright/test';
import { SHARE_LINE1_PREFIX, enterLab, openApp, readClipboard, sealAnswer } from './harness';

test('a past day can be played and leaves no trace in the saved history', async ({ page }) => {
  await openApp(page, { introSeen: true });
  await page.getByRole('button', { name: 'Past days' }).click();
  const first = page.locator('.ph-archive__day').first();
  await expect(first).toBeVisible();
  const number = Number((await first.innerText()).match(/#(\d+)/)![1]);
  await first.click();

  await expect(page.locator('.ph-header')).toContainText(`No. ${number}`);
  await enterLab(page);
  await page.locator('.ph-lab__abandon').click();
  await sealAnswer(page);
  await page.locator('[data-role="to-summary"]').click();
  await expect(page.locator('[data-testid="summary-not-counted"]')).toBeVisible();
  await page.locator('.ph-summary__share-button').click();
  await expect(page.locator('.ph-summary__toast')).toBeVisible();
  const [text] = await readClipboard(page);
  expect(text.startsWith(SHARE_LINE1_PREFIX(number).replace(' · ', ''))).toBe(true);
  expect(text).not.toContain('Streak');

  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('phackle.v1')!).history);
  expect(history).toEqual({});

  await page.locator('[data-testid="summary-practice-action"]').click();
  await expect(page.locator('.ph-header')).toContainText('No. —');
  await enterLab(page);
});

test('on a phone the first control and the p-value share the first screen, and the p-value stays', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openApp(page, { introSeen: true });
  await enterLab(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.ph-radio').first()).toBeInViewport();
  await expect(page.locator('.ph-dial__value')).toBeInViewport();
  await page.locator('.ph-radio').last().scrollIntoViewIfNeeded();
  await expect(page.locator('.ph-dial__value')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
