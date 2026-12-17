import { expect, Page, test } from '@playwright/test';

test.use({
  launchOptions: {
    executablePath: process.env['CHROMIUM_PATH'] || '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});
async function account(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await page
    .getByLabel('Email', { exact: true })
    .fill('workspace-' + crypto.randomUUID() + '@example.com');
  await page.getByLabel('Password', { exact: true }).fill('personal-workspace-test-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.locator('main h1')).toBeVisible();
}
test('Today reflection keeps a draft through save failure and supports confirmed deletion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await account(page);
  const reflect = page.getByRole('button', { name: 'Reflect', exact: true });
  const note = page.getByRole('textbox', { name: 'Private reflection', exact: true });
  await reflect.click();
  await expect(note).toBeFocused();
  await note.fill('A reflection from an isolated test account.');
  const route = '**/api/workspace';
  await page.route(route, (request) =>
    request.request().method() === 'PUT'
      ? request.fulfill({ status: 503, json: { ok: false } })
      : request.continue(),
  );
  await page.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await expect(page.getByText('Couldn’t save. Your draft is still here. Try again.')).toBeVisible();
  await page.getByRole('button', { name: 'Plan today', exact: true }).click();
  await reflect.click();
  await expect(note).toHaveValue('A reflection from an isolated test account.');
  await page.unroute(route);
  await page.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await expect(page.getByText('Reflection saved.', { exact: true })).toBeVisible();
  await page.reload();
  await reflect.click();
  await expect(note).toHaveValue('A reflection from an isolated test account.');
  await note.fill('Edited reflection.');
  await page.getByRole('button', { name: 'Save reflection', exact: true }).click();
  await expect(page.getByText('Reflection saved.', { exact: true })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Delete reflection', exact: true });
  await remove.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(note).toHaveValue('Edited reflection.');
  await remove.click();
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await expect(page.getByText('Reflection deleted.', { exact: true })).toBeVisible();
  await page.reload();
  await reflect.click();
  await expect(note).toHaveValue('');
});

test('timed planning across midnight and a foreground reminder with snooze', async ({ page }) => {
  // In-app timing is independent of OS notification permission. The blocked push
  // state has its own test below, and Apple delivery needs an installed iPhone.
  await page.clock.install({ time: new Date() });
  await account(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Turn on in-app reminders', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Turn reminders off', exact: true })).toBeVisible();
  await page.goto('/planner');
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByLabel('What needs doing?').fill('Night study session');
  await page.getByText('More Options', { exact: true }).click();
  await page.getByLabel('Start time').fill('23:30');
  await page.getByLabel('Duration (minutes)', { exact: true }).fill('90');
  await page.getByLabel('Category', { exact: true }).fill('Russian');
  await page.getByLabel('Task reminder').selectOption({ label: '5 minutes before' });
  const date = await page.getByLabel('Scheduled day', { exact: true }).inputValue();
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await expect(page.locator('.todo-row').filter({ hasText: 'Night study session' })).toContainText(
    '(+1 day)',
  );
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.getByLabel('Timeline day', { exact: true }).fill(date);
  await expect(page.locator('.planner-timeline')).toContainText('Night study session');
  const near = await page.evaluate((date) => new Date(date + 'T23:24:50').toISOString(), date);
  await page.clock.setSystemTime(new Date(near));
  await page.clock.fastForward(16000);
  await expect(page.locator('.planner-alarm')).toContainText('Night study session');
  await page.getByRole('button', { name: 'Snooze 5 min', exact: true }).click();
  await expect(page.locator('.planner-alarm')).not.toBeVisible();
  await page.clock.fastForward(315000);
  await expect(page.locator('.planner-alarm')).toContainText('Night study session');
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(page.locator('.planner-alarm')).not.toBeVisible();
  await page.getByRole('button', { name: 'Tasks', exact: true }).click();
  const card = page.locator('.todo-row').filter({ hasText: 'Night study session' });
  const taskId = (await card.getAttribute('id'))!.slice('planner-task-'.length);
  await page.goto('/planner?task=' + encodeURIComponent(taskId));
  await expect(page.locator('.todo-row.reminder-target')).toContainText('Night study session');
  await expect(page.locator('.todo-row.reminder-target')).toBeFocused();
});

test('Settings reports blocked notification permission and unavailable Web Push', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'denied' });
  });
  await account(page);
  await page.goto('/settings');
  const status = page.locator('#reminders [role="status"]');
  await expect(status).toContainText('Notification permission was denied');
  await expect(page.getByRole('button', { name: 'Enable background notifications' })).toHaveCount(
    0,
  );

  const { data } = await (await context.request.get('/api/health')).json();
  if (!data.plannerPushReady) {
    await page.evaluate(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    });
    await page.getByRole('button', { name: 'Refresh notification status' }).click();
    await expect(status).toContainText('Background push is not configured on this server');
    await expect(page.getByRole('button', { name: 'Enable background notifications' })).toHaveCount(
      0,
    );
  }
});

test('real browser recording uploads securely and journal drafts recover after refresh', async ({
  page,
  context,
  browser,
}) => {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  await context.grantPermissions(['microphone'], { origin });
  await account(page);
  await page.goto('/journal');
  await page.getByRole('button', { name: 'Voice journal', exact: true }).click();
  let dialog = page.getByRole('dialog');
  const voice = dialog.locator('app-voice-recorder details');
  if (!(await voice.evaluate((element) => (element as HTMLDetailsElement).open)))
    await dialog.getByText('Voice and dictation', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Record audio', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Pause', exact: true }).click();
  await dialog.getByRole('button', { name: 'Resume', exact: true }).click();
  await dialog.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save recording', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Recording saved', exact: true })).toBeDisabled();
  const { data: entries } = await (await context.request.get(origin + '/api/voice')).json();
  expect(entries).toHaveLength(1);
  const audioPath = '/api/voice/' + entries[0].id + '/audio';
  const received = await context.request.get(origin + audioPath);
  expect(received.ok()).toBe(true);
  expect((await received.body()).length).toBeGreaterThan(100);
  const other = await browser.newContext();
  try {
    expect((await other.request.get(origin + audioPath)).status()).toBe(401);
  } finally {
    await other.close();
  }
  await dialog
    .getByLabel('Journal content', { exact: true })
    .fill('A private reflection from today.');
  await expect(dialog.getByText('Private draft saved.')).toBeVisible();
  await page.reload();
  await page
    .locator('.page-heading')
    .getByRole('button', { name: 'Write an entry', exact: true })
    .click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Journal content', { exact: true })).toHaveValue(
    'A private reflection from today.',
  );
  await dialog.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.locator('.journal-prose')).toContainText('A private reflection from today.');
  await expect(page.locator('main audio')).toHaveAttribute('src', audioPath);
  await page.getByRole('button', { name: 'Edit entry', exact: true }).click();
  await page.getByLabel('Journal content', { exact: true }).fill('Unsaved replacement.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page.locator('.journal-prose')).toContainText('A private reflection from today.');
});

test('vocabulary spelling records practice and updates a matching learning streak', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.speechSynthesis, 'speak', {
      value: (utterance: SpeechSynthesisUtterance) =>
        document.body.setAttribute('data-speech-language', utterance.lang),
    });
  });
  await account(page);
  await page.goto('/activities');
  await page
    .locator('.page-heading')
    .getByRole('button', { name: 'New activity', exact: true })
    .click();
  let modal = page.getByRole('dialog');
  await modal.getByLabel('Activity name', { exact: true }).fill('Practise Russian');
  await modal.getByText('More Options', { exact: true }).click();
  await modal.getByLabel('Tracking mode').selectOption('learning');
  await modal.locator('[name="ruleCategory"]').fill('Russian');
  await modal.getByRole('button', { name: 'Create activity', exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page.goto('/learning/vocabulary');
  await page.getByRole('button', { name: 'Add word', exact: true }).click();
  modal = page.getByRole('dialog');
  await modal.getByLabel('Word', { exact: true }).fill('Привет');
  await modal.getByLabel('Meaning or translation').fill('Hello');
  await modal.getByRole('button', { name: 'Save word', exact: true }).click();
  await page.getByRole('button', { name: 'Hear Привет' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-speech-language', 'ru-RU');
  await page.getByRole('button', { name: 'Spelling', exact: true }).click();
  await modal.getByLabel('Your answer').fill('Привет');
  await modal.getByRole('button', { name: 'Check answer' }).click();
  await expect(modal.getByText('Correct. Revision schedule updated.')).toBeVisible();
  await page.goto('/activities');
  await expect(page.getByText(/Completed automatically from 1 learning record/)).toBeVisible();
  await page.getByRole('link', { name: /Practise Russian/ }).click();
  await expect(page.getByRole('heading', { name: 'Automatic tracking' })).toBeVisible();
  await page.getByRole('link', { name: 'All activities' }).click();
  await expect(page).toHaveURL(/\/activities$/);
});
