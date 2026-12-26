// The language addresses and the crawler files, in the built site, with the
// service worker ON (the rest of the suite blocks it).
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('language pages serve their own head, and the service worker leaves other addresses alone', async ({ page, context }) => {
  for (const [path, lang, word] of [
    ['/', 'en', 'daily'],
    ['/it', 'it', 'gioco'],
    ['/es', 'es', 'juego'],
  ]) {
    const html = await (await page.request.get(path)).text();
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html.match(/<title>(.*)<\/title>/)?.[1]).toContain(word);
  }

  await page.goto('/es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('.ph-briefing__cta')).toHaveText('Abrir los datos');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  for (const path of ['/robots.txt', '/sitemap.xml', '/nope']) {
    const response = await page.goto(path);
    expect(response?.fromServiceWorker(), `${path} came from the service worker`).toBe(false);
  }
  expect(await (await page.goto('/robots.txt'))?.text()).toContain('Sitemap:');
  expect(await (await page.goto('/sitemap.xml'))?.text()).toContain('<urlset');

  await context.setOffline(true);
  for (const path of ['/es', '/es?practice=1', '/?practice=1']) {
    await page.goto(path);
    await expect(page.locator('.ph-briefing__cta'), `${path} does not open offline`).toBeVisible();
  }
});
