import { expect, test } from '@playwright/test';

test('Sunday overview opens the review and answers survive reload on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-20T18:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: "I'll explore first" }).click();
  await page.getByRole('link', { name: 'Open Sunday review' }).click();
  const form = page.locator('app-weekly-review');
  await expect(form.getByRole('heading', { name: 'Sunday review', exact: true })).toBeVisible();
  await form
    .getByLabel('What did I actually accomplish?', { exact: false })
    .fill('Finished a demo.');
  await form
    .getByLabel('What new skill can I demonstrate?', { exact: false })
    .fill('Show the demo.');
  await form.getByLabel('Applications in Launchpad or elsewhere', { exact: false }).fill('3');
  await form.getByLabel('What wasted my time?').fill('Switching between projects.');
  await form.getByLabel('What will I improve next week?').fill('Finish one task before switching.');
  await expect(form).toContainText('3 total');
  await form.getByRole('button', { name: 'Save weekly review' }).click();
  await expect(form.getByText('Review saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(form.getByLabel('What will I improve next week?')).toHaveValue(
    'Finish one task before switching.',
  );
  await expect(
    form.getByLabel('Applications in Launchpad or elsewhere', { exact: false }),
  ).toHaveValue('3');
  await page.getByRole('button', { name: 'Previous report period' }).click();
  await expect(form.getByLabel('What will I improve next week?')).toHaveValue('');
});
