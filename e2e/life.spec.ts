import { test, expect, Page } from '@playwright/test';
async function start(page: Page, path = '/finance') {
  await page.goto('/');
  await page.getByRole('button', { name: "I'll explore first" }).click();
  await page.goto(path);
}
async function save(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
}
async function account(page: Page, name: string, balance: string, type = 'bank') {
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await page.getByRole('button', { name: 'Add account', exact: true }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Account name', { exact: true }).fill(name);
  await d.getByRole('button', { name: 'More Options', exact: true }).click();
  await d.getByRole('combobox', { name: 'Account type', exact: true }).selectOption(type);
  await d.getByLabel('Opening balance (₦)', { exact: false }).fill(balance);
  await save(page);
}
test('finance tracks opening balances, income, expenses, transfers and savings without double counting', async ({
  page,
}) => {
  test.setTimeout(90000);
  await start(page);
  await account(page, 'Main bank', '100000');
  await account(page, 'Savings bank', '0', 'savings');
  await page.getByRole('button', { name: 'Record income', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('50000');
  await d.getByLabel('Income source', { exact: true }).fill('Salary employer');
  await d.getByRole('button', { name: 'More Options', exact: true }).click();
  await d
    .getByRole('combobox', { name: 'Payment account', exact: true })
    .selectOption({ label: 'Main bank' });
  await save(page);
  await page.getByRole('button', { name: 'Record expense', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('10000');
  await d.getByLabel('Category', { exact: true }).fill('Food');
  await d.getByRole('button', { name: 'More Options', exact: true }).click();
  await d
    .getByRole('combobox', { name: 'Payment account', exact: true })
    .selectOption({ label: 'Main bank' });
  await save(page);
  await page.getByRole('button', { name: 'Transfer between accounts', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('20000');
  await d
    .getByRole('combobox', { name: 'From account', exact: true })
    .selectOption({ label: 'Main bank' });
  await d
    .getByRole('combobox', { name: 'To account', exact: true })
    .selectOption({ label: 'Savings bank' });
  await save(page);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  const available = page.locator('.finance-stats>div').filter({ hasText: 'Tracked account funds' });
  const recent = page.locator('.transaction-row');
  const salary = recent.filter({ hasText: 'Salary employer' });
  const food = recent.filter({ hasText: 'Food' });
  const transfer = recent.filter({ hasText: 'transfer' });
  await expect(salary.locator('[data-icon="incoming"] svg')).toBeVisible();
  await expect(salary.locator('.movement-amount')).toHaveText(/^\+/);
  await expect(food.locator('[data-icon="food"] svg')).toBeVisible();
  await expect(food.locator('.movement-amount')).toHaveText(/^−/);
  await expect(transfer.locator('[data-icon="transfer"] svg')).toBeVisible();
  const incomeColor = await salary
    .locator('.movement-amount')
    .evaluate((el) => getComputedStyle(el).color);
  const expenseColor = await food
    .locator('.movement-amount')
    .evaluate((el) => getComputedStyle(el).color);
  expect(incomeColor).not.toBe(expenseColor);

  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 840 });
  await expect(food.getByText('Food', { exact: true })).toBeVisible();
  await expect(food.locator('[data-icon="food"] svg')).toBeVisible();
  await food.scrollIntoViewIfNeeded();
  await expect(food.getByRole('button', { name: /^Edit transaction/ })).toBeInViewport();
  await page.setViewportSize(desktop);
  await expect(available).toContainText('120,000');
  await expect(
    page.locator('.finance-stats>div').filter({ hasText: 'Total expenses' }),
  ).toContainText('10,000');
  await page.getByRole('button', { name: 'Savings', exact: true }).click();
  await page.getByRole('button', { name: 'Add savings goal', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Savings goal name', { exact: true }).fill('Laptop');
  await d.getByLabel('Target amount (₦)', { exact: true }).fill('50000');
  await d.getByRole('button', { name: 'More Options', exact: true }).click();
  await d.getByLabel('Target date', { exact: true }).fill('2027-12-01');
  await save(page);
  await page.getByRole('button', { name: 'Add / withdraw', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('10000');
  await d
    .getByRole('combobox', { name: 'Account holding the money', exact: true })
    .selectOption({ label: 'Main bank' });
  await save(page);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(available).toContainText('110,000');
  await page.getByRole('button', { name: 'Savings', exact: true }).click();
  await page.getByRole('button', { name: 'Add / withdraw', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByRole('combobox', { name: 'Allocation type', exact: true }).selectOption('withdraw');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('4000');
  await d
    .getByRole('combobox', { name: 'Account holding the money', exact: true })
    .selectOption({ label: 'Main bank' });
  await save(page);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(available).toContainText('114,000');
  await expect(
    page.locator('.finance-stats>div').filter({ hasText: 'Savings allocated' }),
  ).toContainText('6,000');
  await page.reload();
  await expect(available).toContainText('114,000');
  await page.getByRole('button', { name: 'Analytics', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  expect((await download).suggestedFilename()).toContain('.csv');
  await page.screenshot({ path: '/tmp/streakly-finance.png', fullPage: true });
});
test('budgets, recurring income, edit/delete, and future months work from actual records', async ({
  page,
}) => {
  test.setTimeout(90000);
  await start(page);
  await page.getByRole('button', { name: 'Record expense', exact: true }).click();
  let d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('500');
  await save(page);
  await page.getByRole('button', { name: 'Budgets & Targets', exact: true }).click();
  await page.getByRole('button', { name: 'Add budget', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Monthly budget (₦)', { exact: true }).fill('400');
  await save(page);
  await expect(page.getByText(/Budget exceeded by/)).toBeVisible();
  await page.getByRole('button', { name: 'Transactions', exact: true }).click();
  await page.getByRole('button', { name: 'Add schedule', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('1000');
  await d.getByLabel('Source / merchant', { exact: true }).fill('Freelance client');
  const previous = await page.evaluate(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  await d.getByLabel('First monthly due date', { exact: true }).fill(previous);
  await save(page);
  await page.getByRole('button', { name: /Review 2 due recurring records/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Record confirmed payments', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: /Review 0 due recurring records/ })).toBeDisabled();
  await page.getByLabel('Search transactions', { exact: true }).fill('Freelance');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.locator('tbody tr').getByRole('button', { name: 'Edit', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Amount (₦)', { exact: true }).fill('1200');
  await save(page);
  await expect(page.locator('tbody')).toContainText('1,200');
  await page.locator('tbody tr').getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete record', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('tbody')).toContainText('No matching');
});
test('learning, applications, goals, reflection, planner and combined reports persist together', async ({
  page,
}) => {
  test.setTimeout(120000);
  await start(page, '/activities');
  await page.getByRole('button', { name: 'New activity', exact: true }).first().click();
  let d = page.getByRole('dialog');
  await d.locator('details.activity-more > summary').click();
  await d.getByLabel('Activity template', { exact: true }).selectOption('study');
  await d.getByRole('button', { name: 'Create activity', exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.goto('/learning');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  const note = page.locator('app-learning-editor');
  await note.getByLabel('Note title', { exact: true }).fill('Angular signals');
  await note
    .getByRole('textbox', { name: 'Note content', exact: true })
    .fill('Derived state with computed signals.');
  await note.getByText('More Options', { exact: true }).click();
  await note.getByLabel('Time spent (minutes)', { exact: true }).fill('60');
  await note
    .getByRole('combobox', { name: 'Related streak', exact: true })
    .selectOption({ label: 'Study for one hour' });
  await note.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(page.locator('app-rich-editor')).not.toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('streakly.data.v1')!).completions.length,
    ),
  ).toBe(1);
  await page.goto('/jobs');
  await page
    .locator('.page-heading')
    .getByRole('button', { name: 'Add application', exact: true })
    .click();
  d = page.getByRole('dialog');
  await d.getByLabel('Company name', { exact: true }).fill('Acme');
  await d.getByLabel('Job role', { exact: true }).fill('Frontend developer');
  await d.getByText('More Options', { exact: true }).click();
  await d.getByLabel('Application status', { exact: true }).selectOption('Interview');
  await d.getByRole('button', { name: 'Save application', exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.getByLabel('Application status filter', { exact: true }).selectOption('Rejected');
  await expect(
    page.locator('.application-row').filter({ hasText: 'Frontend developer' }),
  ).not.toBeVisible();
  await page.getByLabel('Application status filter', { exact: true }).selectOption('Interview');
  await expect(
    page.locator('.application-row').filter({ hasText: 'Frontend developer' }),
  ).toBeVisible();
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Add goal', exact: true }).click();
  d = page.getByRole('dialog');
  await d.getByLabel('Goal title', { exact: true }).fill('Build my skills');
  await d.getByText('More Options', { exact: true }).click();
  await d.getByLabel('Progress tracking method', { exact: true }).selectOption('milestones');
  for (const title of ['Read the guide', 'Build a project']) {
    await d.getByLabel('New milestone', { exact: true }).fill(title);
    await d.getByRole('button', { name: 'Add milestone', exact: true }).click();
  }
  await d.getByRole('button', { name: 'Save goal', exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.getByRole('link', { name: 'Build my skills', exact: true }).click();
  await page
    .getByRole('button', { name: 'Complete milestone: Read the guide', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: '50% complete', exact: true })).toBeVisible();
  await page.goto('/journal');
  await page
    .locator('.page-heading')
    .getByRole('button', { name: 'Write an entry', exact: true })
    .click();
  d = page.getByRole('dialog');
  await d.getByLabel('Journal content', { exact: true }).fill('Built something useful.');
  await d.getByText('Optional prompts & mood', { exact: true }).click();
  await d.getByLabel('Mood', { exact: true }).selectOption({ label: 'Good' });
  await d.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(d).not.toBeVisible();
  await page.goto('/planner');
  await page.getByLabel('What needs doing?', { exact: true }).fill('Practice TypeScript');
  await page.getByText('More Options', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Priority', exact: true }).selectOption('high');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await page
    .getByRole('button', { name: 'Complete task: Practice TypeScript', exact: true })
    .click();
  await page.goto('/reports');
  await page.getByRole('button', { name: 'Weekly report', exact: true }).click();
  await expect(
    page.getByText('60 minutes of learning, 1 application, and 1 completed task.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Weekly report', exact: true }).click();
  await expect(
    page.getByText('60 minutes of learning, 1 application, and 1 completed task.', { exact: true }),
  ).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.growth-preview')).toContainText('1 hour');
  await expect(page.locator('.goals-preview')).toContainText('Goals in motion');
});
test('new modules fit phone and tablet widths and backups include all modules', async ({
  page,
}) => {
  test.setTimeout(90000);
  await start(page, '/settings');
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of [
      '/',
      '/finance',
      '/learning',
      '/jobs',
      '/goals',
      '/journal',
      '/planner',
      '/reports',
      '/settings',
    ]) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  }
  await page.goto('/finance');
  await page.getByRole('button', { name: 'Record income', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.getByRole('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.getByRole('dialog').getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON backup', exact: true }).click();
  expect((await download).suggestedFilename()).toContain('.json');
  const data = await page.evaluate(() => localStorage.getItem('streakly.data.v1'));
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(data!),
  });
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Replace with backup', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(() => !!localStorage.getItem('streakly.backup.before-restore'))).toBe(
    true,
  );
});
