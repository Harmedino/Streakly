import { test, expect, Page } from '@playwright/test';
import { emptyData } from '../client/src/app/core/models/tracker';
const password = 'a-strong-personal-password-2026';
async function signup(page: Page) {
  const email = 'browser-' + crypto.randomUUID() + '@example.com';
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.locator('main h1')).toBeVisible();
  return email;
}
async function save(page: Page, label = 'Save record') {
  if (label === 'Save note') {
    await page
      .locator('app-learning-editor')
      .getByRole('button', { name: label, exact: true })
      .click();
    await expect(page.locator('app-rich-editor')).not.toBeVisible();
  } else {
    await page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
  }
}
test('sign-in and refresh ignore legacy migration while leaving browser records intact', async ({
  page,
}) => {
  test.setTimeout(120000);
  const legacy = emptyData();
  legacy.preferences = { name: 'Legacy Alex', theme: 'light', onboarded: true };
  legacy.life!.learning = [
    {
      id: 'old',
      topic: 'Original note',
      description: 'Keep my leap-day history.',
      category: 'Learning',
      minutes: 0,
      date: '2024-02-29',
      resources: '',
      notes: '',
      next: '',
      activityId: '',
    },
  ];
  const raw = JSON.stringify(legacy);
  await page.addInitScript((raw) => {
    if (!localStorage.getItem('streakly.data.v1')) localStorage.setItem('streakly.data.v1', raw);
  }, raw);
  let migrationRequests = 0;
  await page.route('**/api/migration/**', (route) => {
    migrationRequests++;
    return route.fulfill({ status: 503, json: { ok: false } });
  });
  await signup(page);
  await page.goto('/settings');
  await expect(page.locator('app-browser-migration')).toHaveCount(0);
  const backup = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON backup', exact: true }).click();
  await backup;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('main h1')).toBeVisible();
  expect(migrationRequests).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('streakly.data.v1'))).toBe(raw);
  await page.getByRole('button', { name: 'New activity', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Activity name', { exact: true }).fill('Daily learning');
  await d.getByText('More Options', { exact: true }).click();
  await d.getByLabel('Tracking mode', { exact: true }).selectOption('learning');
  await d.getByRole('button', { name: /^Create activity/ }).click();
  await expect(d).not.toBeVisible();
  await page.goto('/learning');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  d = page.locator('app-learning-editor');
  await d
    .getByRole('textbox', { name: 'Note content', exact: true })
    .fill(
      '## A useful discovery\n**Small notes** can build consistency.\n- [ ] Practise tomorrow\n```\nconst progress = true;\n```',
    );
  await save(page, 'Save note');
  await expect(page.locator('app-markdown').filter({ hasText: 'Small notes' })).toBeVisible();
  await page.reload();
  await page.locator('.note-list-item').filter({ hasText: 'Small notes' }).click();
  await expect(page.locator('.note-reader')).toContainText('Small notes');
  await page.goto('/activities');
  await expect(
    page.getByRole('button', { name: 'Automatic tracking: Daily learning' }),
  ).toBeDisabled();
  await expect(page.locator('.mark-reason')).toContainText('Completed automatically');
  await page.goto('/settings');
  await page.getByLabel('Section to reset').selectOption('all');
  await page.getByRole('button', { name: 'Reset selected section' }).click();
  d = page.getByRole('dialog');
  await expect(d.getByRole('button', { name: 'Confirm reset', exact: true })).toBeDisabled();
  await d.getByLabel('Reset confirmation', { exact: true }).fill('RESET');
  await page.route('**/api/reset', (r) =>
    r.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        error: { message: 'Test connection interrupted. No deletion.' },
      }),
    }),
  );
  await d.getByRole('button', { name: 'Confirm reset', exact: true }).click();
  await expect(d).toBeVisible();
  await expect(d.getByRole('alert')).toContainText('Test connection interrupted');
  await page.unroute('**/api/reset');
  await d.getByRole('button', { name: 'Confirm reset', exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.goto('/learning');
  await expect(page.getByRole('heading', { name: 'Original note', exact: true })).not.toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('streakly.data.v1'))).toBe(raw);
});
test('simple finance, real salary allocations, targets and edits persist on the backend', async ({
  page,
}) => {
  await signup(page);
  await page.goto('/finance');
  await page.getByRole('button', { name: 'Record income', exact: true }).click();
  let d = page.getByRole('dialog');
  await expect(d.getByLabel('Payment account', { exact: true })).not.toBeVisible();
  await d.getByLabel('Amount (₦)', { exact: true }).fill('3000');
  await d.getByLabel('Income source', { exact: true }).fill('Employer');
  await save(page);
  await page.getByRole('button', { name: 'Record expense', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('500');
  await d.getByLabel('Category', { exact: true }).fill('Food');
  await save(page);
  await page.getByRole('button', { name: 'Payment Allocations', exact: true }).click();
  await expect(
    page.locator('.life-stats>div').filter({ hasText: 'Payment remaining' }),
  ).toContainText('3,000');
  await page.getByRole('button', { name: 'Link spending or savings', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Record to fund', { exact: true }).selectOption({ index: 1 });
  await d.getByLabel('Amount', { exact: true }).fill('300');
  await save(page, 'Save allocations');
  await expect(
    page.locator('.life-stats>div').filter({ hasText: 'Payment remaining' }),
  ).toContainText('2,700');
  await page.getByRole('button', { name: 'Targets', exact: true }).click();
  await page.getByRole('button', { name: 'Add target', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount', { exact: true }).fill('5000');
  await save(page, 'Save target');
  await expect(page.getByText(/60%/)).toBeVisible();
  await page.getByRole('button', { name: 'Edit target', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Amount', { exact: true }).fill('6000');
  await save(page, 'Save target');
  await expect(page.getByText(/50%/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Payment Allocations', exact: true }).click();
  await expect(
    page.locator('.life-stats>div').filter({ hasText: 'Payment remaining' }),
  ).toContainText('2,700');
});
test('Finance Transactions shows both sides, filters and exports the visible rows', async ({
  page,
}) => {
  await signup(page);
  await page.goto('/finance');
  for (const [action, amount, category] of [
    ['Record income', '3000', 'Salary'],
    ['Record expense', '500', 'Food'],
  ]) {
    await page.getByRole('button', { name: action, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount (₦)', { exact: true }).fill(amount);
    if (action === 'Record income') {
      await dialog.getByLabel('Income source', { exact: true }).fill('Employer');
      await dialog.getByRole('button', { name: 'More Options', exact: true }).click();
    }
    await dialog.getByLabel('Category', { exact: true }).fill(category);
    await save(page);
  }
  const transactions = page.getByRole('button', { name: 'Transactions', exact: true });
  await transactions.click();
  const period = page.getByLabel('Recorded totals through today').locator('div').first();
  await expect(period).toContainText('Income ₦3,000.00');
  await expect(period).toContainText('Expenses ₦500.00');
  await expect(period).toContainText('₦2,500.00');
  const visible = page.getByLabel('Visible transaction totals');
  await expect(visible).toContainText('2 visible');
  const category = page.getByLabel('Transaction category filter');
  await category.selectOption('Salary');
  await expect(visible).toContainText('Income ₦3,000.00 · Expenses ₦0.00');
  const pendingDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile((await (await pendingDownload).path())!, 'utf8');
  expect(csv).toContain('Employer');
  expect(csv).not.toContain('Food');
  await category.selectOption('');
  await page.getByLabel('Search transactions').fill('Food');
  const food = page.locator('.transaction-row').filter({ hasText: 'Food' });
  await expect(food).toBeVisible();
  await expect(visible).toContainText('Expenses ₦500.00');
  const actualDate = (await food.locator('time').getAttribute('datetime'))!;
  const nextDay = new Date(actualDate + 'T12:00Z');
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  await page.getByLabel('Transactions from date').fill(nextDay.toISOString().slice(0, 10));
  await expect(visible).toContainText('0 visible');
  await page.getByLabel('Transactions from date').fill(actualDate);
  await food.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Amount (₦)', { exact: true }).fill('450');
  await save(page);
  await expect(visible).toContainText('Expenses ₦450.00');
  await food.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(food).toBeVisible();
  await food.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete record', exact: true })
    .click();
  await expect(food).not.toBeVisible();
  await page.reload();
  await transactions.click();
  await expect(food).not.toBeVisible();
  await expect(page.locator('.transaction-row').filter({ hasText: 'Employer' })).toBeVisible();
});

test('all server pages and compact forms fit six representative viewport widths', async ({
  page,
}) => {
  test.setTimeout(120000);
  await signup(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of [
      '/',
      '/activities',
      '/planner',
      '/learning',
      '/jobs',
      '/finance',
      '/goals',
      '/journal',
      '/reports',
      '/settings',
    ]) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        path + ' at ' + width,
      ).toBe(true);
    }
    await page.goto('/learning');
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await expect(page.locator('app-rich-editor')).toBeInViewport();
    await page
      .getByRole('textbox', { name: 'Note content', exact: true })
      .fill('A mobile-friendly draft.');
    await page.screenshot({ path: '/tmp/streakly-backend/notes-' + width + '.png' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sign out', exact: true }).isVisible();
  }
  await page.screenshot({ path: '/tmp/streakly-backend/final.png', fullPage: true });
});

test('failed note saves and expired sessions preserve the editor for retry', async ({ page }) => {
  const email = await signup(page);
  await page.goto('/learning');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  const dialog = page.locator('app-learning-editor');
  await dialog
    .getByRole('textbox', { name: 'Note content', exact: true })
    .fill('Keep this unsaved note through a connection failure.');
  await page.route('**/api/workspace', async (route) => {
    if (route.request().method() === 'PUT')
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: { message: 'Connection interrupted. Retry safely.' },
        }),
      });
    else await route.continue();
  });
  await dialog.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Connection interrupted');
  await expect(dialog.getByRole('textbox', { name: 'Note content', exact: true })).toContainText(
    'Keep this unsaved note through a connection failure.',
  );
  await page.unroute('**/api/workspace');
  await page.context().clearCookies();
  await dialog.getByRole('button', { name: 'Save note', exact: true }).click();
  const reauth = page.locator('.reauth-overlay');
  await expect(reauth).toBeVisible();
  await expect(reauth.getByLabel('Email', { exact: true })).toHaveValue(email);
  await reauth.getByLabel('Password', { exact: true }).fill(password);
  await reauth.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(reauth).not.toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Note content', exact: true })).toContainText(
    'Keep this unsaved note through a connection failure.',
  );
  await save(page, 'Save note');
  await page.reload();
  await page.locator('.note-list-item').filter({ hasText: 'Keep this unsaved note' }).click();
  await expect(page.locator('app-markdown')).toContainText('Keep this unsaved note');
});

test('returning to an expired session preserves the open Today reflection', async ({ page }) => {
  const email = await signup(page);
  await page.getByRole('button', { name: 'Reflect', exact: true }).click();
  const note = page.getByRole('textbox', { name: 'Private reflection', exact: true });
  await note.fill('Unsaved reflection through sign-in.');
  await page.context().clearCookies();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const reauth = page.locator('.reauth-overlay');
  await expect(reauth).toBeVisible();
  await expect(reauth.getByLabel('Email', { exact: true })).toHaveValue(email);
  await reauth.getByLabel('Password', { exact: true }).fill(password);
  await reauth.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(reauth).not.toBeVisible();
  await expect(note).toHaveValue('Unsaved reflection through sign-in.');
});

test.describe('server-hosted service worker', () => {
  test.use({ serviceWorkers: 'allow' });
  test('caches the account shell without caching account data or falling back to legacy records', async ({
    page,
    context,
  }) => {
    await signup(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 45000 })
      .toBe(true);
    const apiCache = await page.evaluate(async () => {
      const keys = await caches.keys();
      const requests = await Promise.all(keys.map(async (key) => (await caches.open(key)).keys()));
      return requests.flat().some((request) => new URL(request.url).pathname.startsWith('/api/'));
    });
    expect(apiCache).toBe(false);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page.getByText('Streakly is temporarily unavailable. Try again.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: "I'll explore first" })).not.toBeVisible();
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.locator('main h1')).toBeVisible();
  });
});

test('preview and import the included plan once, then skip duplicate uploads', async ({ page }) => {
  await signup(page);
  await page.goto('/goals');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('link', { name: 'Import JSON' }).click();
  await page.getByText('2027 plan · six categories').click();
  await button('Preview 2027 plan').click();
  await expect(page.getByText('18 new · 0 changes')).toBeVisible();
  await button('Import selected').click();
  await button('Save import').click();
  await expect(page.getByText(/Import saved/)).toBeVisible();
  await page.reload();
  await page.locator('input[type=file]').setInputFiles('client/public/streakly_2027_goals.json');
  await expect(button('Import selected')).toBeDisabled();
  await expect(page.getByText(/0 new · 0 updated · .* skipped · 0 failed/)).toBeVisible();
});
