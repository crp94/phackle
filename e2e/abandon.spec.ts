// T23 — FLOW C: the honest day (master spec §2.6, §2.7).
//
// Report a null result, audit it anyway, and see no celebration on the way.
import { expect, test } from '@playwright/test';
import { PUZZLE_NUMBER, SHARE_LINE1_PREFIX, SHARE_LINE2, enterLab, openApp, readClipboard, sealAnswer } from './harness';
import { copy as enCopy } from '../src/content/en/copy';

test('an abandoned day: report a null result, audit it, and reveal without a publication', async ({
  page,
}) => {
  await openApp(page);

  await enterLab(page);
  await page.locator('.ph-lab__abandon').click();

  // --- THE AUDIT -----------------------------------------------------------
  const audit = page.locator('[data-testid="audit-screen"]');
  await expect(audit, 'REPORTING A NULL RESULT WENT NOWHERE.').toBeVisible();
  await expect(page.locator('.ph-published'), 'AN ABANDONED DAY GOT A CELEBRATION.').toHaveCount(0);
  await audit.locator('[data-check="adjust"]').click();
  await expect(
    audit.locator('.ph-audit__line'),
    'A NULL REPORT IS CHECKED ON ALL FOUR OUTCOMES: there is no single finding to look at.',
  ).toHaveCount(4);
  await audit.locator('#ph-audit-confidence').fill('30');
  await sealAnswer(page);

  // --- REVEAL, in its abandoned form ---------------------------------------
  await expect(page.locator('.ph-reveal')).toBeVisible();
  await expect(
    page.locator('[data-role="published-recipe"]'),
    'THE REVEAL NAMED A PUBLISHED RECIPE ON A DAY NOTHING WAS PUBLISHED.',
  ).toHaveCount(0);
  await expect(page.locator('[data-block="truth"] .ph-reveal__truth')).not.toBeEmpty();
  await expect(
    page.locator('[data-block="call"] .ph-reveal__statement'),
    'THE CALL WAS NEVER RESOLVED: an abandoner still made a call and is still owed the answer.',
  ).toHaveCount(1);

  const stampBlock = page.locator('[data-block="stamp"]');
  await stampBlock.scrollIntoViewIfNeeded();
  await expect(stampBlock).toHaveClass(/ph-entered/);
  await expect(page.locator('.ph-stamp__label')).not.toBeEmpty();

  await page.locator('[data-role="to-summary"]').click();

  // --- SUMMARY -------------------------------------------------------------
  await expect(page.locator('.ph-summary')).toBeVisible();
  await expect(page.locator('[data-testid="invoice-row-value"]')).not.toHaveCount(0);
  await page.locator('.ph-summary__share-button').click();
  await expect(page.locator('.ph-summary__toast')).toBeVisible();

  const written = await readClipboard(page);
  expect(written, 'THE SHARE BUTTON WROTE NOTHING TO THE CLIPBOARD.').toHaveLength(1);
  const lines = written[0].split('\n');

  expect(lines, `THE SHARE GRID IS NOT 4 LINES (§2.9). Got:\n${written[0]}`).toHaveLength(4);
  // §1(i): brand + issue number, then the catalog's own tagline as the hook.
  expect(lines[0]).toBe(`${SHARE_LINE1_PREFIX(PUZZLE_NUMBER)}${enCopy['nav.tagline']}`);
  expect(lines[1], `SHARE LINE 2 IS NOT A LEGAL §2.9 TRAIL: "${lines[1]}"`).toMatch(SHARE_LINE2);
  expect(
    lines[1],
    'THE ABANDON TERMINAL IS MISSING: a day that reported a null result must end its trail in 🏳️, ' +
      'never the 📄 a publication earns.',
  ).toMatch(/^🏳️ → ⚖️(✅|❌) 30%$/u);
  expect(lines[2], 'SHARE LINE 3 IS NOT THE LABELLED FORK/STREAK LINE.').toMatch(/^Forks: 0 · Streak: \d+$/);
});
