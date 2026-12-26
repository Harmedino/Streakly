import { test, expect, Page } from '@playwright/test';
import { addDays, dateKey } from '../client/src/app/core/utils/dates';
async function signup(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await page
    .getByLabel('Email', { exact: true })
    .fill('connected-' + crypto.randomUUID() + '@example.com');
  await page.getByLabel('Password', { exact: true }).fill('a-strong-streakly-test-password-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.locator('main h1')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
async function save(page: Page, name: string) {
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
}
for (const width of [375, 1440]) {
  test(
    'goals, five milestones, linked planner credits, editing and persistence at ' + width,
    async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 900 });
      await signup(page);
      await page.goto('/goals');
      await page.getByRole('button', { name: 'Add goal', exact: true }).click();
      await page.getByLabel('Goal title', { exact: true }).fill('Finish Module 1');
      await save(page, 'Save goal');
      let card = page.locator('app-goal-card').filter({ hasText: 'Finish Module 1' });
      await card.getByRole('button', { name: 'Mark completed', exact: true }).click();
      await expect(card).toContainText('100%');
      await page.goto('/reports');
      await expect(
        page.locator('.completed-item').filter({ hasText: 'Finish Module 1' }),
      ).toBeVisible();
      await page.goto('/goals');
      await page.getByRole('button', { name: 'Add goal', exact: true }).click();
      let d = page.getByRole('dialog');
      await d.getByLabel('Goal title', { exact: true }).fill('Complete Angular Course');
      await d.getByText('More Options', { exact: true }).click();
      await d.getByLabel('Progress tracking method', { exact: true }).selectOption('milestones');
      for (let i = 1; i <= 5; i++) {
        await d.getByLabel('New milestone', { exact: true }).fill('Finish Module ' + i);
        await d.getByRole('button', { name: 'Add milestone', exact: true }).click();
      }
      await save(page, 'Save goal');
      await page.getByRole('link', { name: 'Complete Angular Course', exact: true }).click();
      await page
        .getByRole('button', { name: 'Complete milestone: Finish Module 1', exact: true })
        .click();
      await expect(page.getByRole('heading', { name: '20% complete', exact: true })).toBeVisible();
      await page
        .getByRole('button', { name: 'Complete milestone: Finish Module 2', exact: true })
        .click();
      await expect(page.getByRole('heading', { name: '40% complete', exact: true })).toBeVisible();
      const goalUrl = page.url();
      await page.screenshot({
        path: '/tmp/streakly-connected/goals-' + width + '.png',
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Move up: Finish Module 5', exact: true }).click();
      await expect(page.getByRole('heading', { name: '40% complete', exact: true })).toBeVisible();
      const milestone = page.locator('.milestone-row').filter({ hasText: 'Finish Module 3' });
      await milestone.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByLabel('Milestone title', { exact: true }).fill('Build routing exercise');
      await page.getByRole('button', { name: 'Save milestone', exact: true }).click();
      await expect(
        page.getByRole('button', {
          name: 'Complete milestone: Build routing exercise',
          exact: true,
        }),
      ).toBeVisible();
      await page.getByRole('link', { name: 'Add a related task', exact: false }).click();
      await page.getByLabel('What needs doing?', { exact: true }).fill('Practise nested routes');
      await page
        .getByLabel('Related milestone', { exact: true })
        .selectOption({ label: 'Build routing exercise' });
      await page
        .getByLabel('Complete the linked milestone with this task', { exact: true })
        .check();
      await page.getByRole('button', { name: 'Add task', exact: true }).click();
      await page
        .getByRole('button', { name: 'Complete task: Practise nested routes', exact: true })
        .click();
      await page.goto(goalUrl);
      await expect(page.getByRole('heading', { name: '60% complete', exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { name: '60% complete', exact: true })).toBeVisible();
      await expect(
        page.getByText('Completed by linked planner task.', { exact: false }),
      ).toBeVisible();
      await page.goto('/planner');
      await page.getByRole('button', { name: /^Done/ }).click();
      await page
        .getByRole('button', { name: 'Undo task: Practise nested routes', exact: true })
        .click();
      await page.goto(goalUrl);
      await expect(page.getByRole('heading', { name: '40% complete', exact: true })).toBeVisible();
    },
  );
  test(
    'job follow-ups, real rich text, free journal and accurate daily reports at ' + width,
    async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width, height: 900 });
      await signup(page);
      await page.goto('/jobs');
      await page
        .locator('.page-heading')
        .getByRole('button', { name: 'Add application', exact: true })
        .click();
      await page.getByLabel('Company name', { exact: true }).fill('Northstar');
      await page.getByLabel('Job role', { exact: true }).fill('Frontend Engineer');
      await save(page, 'Save application');
      await page.getByLabel('Status for Northstar', { exact: true }).selectOption('Interview');
      await page.getByRole('link', { name: 'Open application', exact: true }).click();
      await expect(page.getByText('Status changed to Interview', { exact: true })).toBeVisible();
      await page.getByLabel('Follow-up task', { exact: true }).fill('Follow up with recruiter');
      await page.getByRole('button', { name: 'Add follow-up', exact: true }).click();
      await expect(page.locator('.follow-row')).toContainText('Follow up with recruiter');
      await page.getByLabel('Event title', { exact: true }).fill('Interview invitation');
      await page.getByLabel('Event notes', { exact: false }).fill('Prepare a small Angular demo.');
      await page.getByRole('button', { name: 'Add event', exact: true }).click();
      await expect(
        page.locator('.event').filter({ hasText: 'Interview invitation' }),
      ).toContainText('Prepare a small Angular demo.');
      await page.screenshot({
        path: '/tmp/streakly-connected/job-' + width + '.png',
        fullPage: true,
      });
      await page.goto('/');
      await expect(
        page.locator('.attention-panel').filter({ hasText: 'Needs attention' }),
      ).toContainText('Follow up with recruiter');
      await page.goto('/learning');
      await page.getByRole('button', { name: 'New note', exact: true }).click();
      await page.getByLabel('Note title', { exact: true }).fill('Angular Routing');
      const body = page.getByRole('textbox', { name: 'Note content', exact: true });
      await body.fill('Nested routes keep related views together.');
      await body.press('ControlOrMeta+a');
      await page.getByRole('button', { name: 'Bold', exact: true }).click();
      await expect(body.locator('strong')).toContainText('Nested routes');
      await page.screenshot({
        path: '/tmp/streakly-connected/editor-' + width + '.png',
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Save note', exact: true }).click();
      await expect(
        page.locator('.note-reader strong').filter({ hasText: 'Nested routes' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Edit note', exact: true }).click();
      await expect(
        page.getByRole('textbox', { name: 'Note content', exact: true }).locator('strong'),
      ).toContainText('Nested routes');
      await page.getByRole('button', { name: 'Save note', exact: true }).click();
      await page.reload();
      await page.getByRole('button', { name: /Angular Routing/ }).click();
      await expect(
        page.locator('.note-reader strong').filter({ hasText: 'Nested routes' }),
      ).toBeVisible();
      await page.goto('/journal');
      await page
        .locator('.page-heading')
        .getByRole('button', { name: 'Write an entry', exact: true })
        .click();
      await page
        .getByLabel('Journal content', { exact: true })
        .fill('Today felt steady. I made space for learning and a good conversation.');
      await save(page, 'Save entry');
      await expect(page.locator('.journal-prose')).toContainText('Today felt steady.');
      await page.goto('/planner');
      for (const title of ['One completed task', 'One pending task', 'Another pending task']) {
        await page.getByLabel('What needs doing?', { exact: true }).fill(title);
        await page.getByRole('button', { name: 'Add task', exact: true }).click();
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      }
      await page
        .getByRole('button', { name: 'Complete task: One completed task', exact: true })
        .click();
      await page.goto('/reports');
      await expect(
        page.locator('.daily-counts>div').filter({ hasText: 'Tasks completed' }),
      ).toContainText('1');
      await expect(
        page.locator('.daily-counts>div').filter({ hasText: 'Tasks pending' }),
      ).toContainText('2');
      await expect(
        page.locator('.daily-counts>div').filter({ hasText: 'Tasks missed / overdue' }),
      ).toContainText('0');
      await expect(page.locator('.daily-timeline')).toContainText('One completed task');
      await expect(page.locator('.attention-section')).toContainText('One pending task');
      await expect(page.locator('.daily-timeline')).toContainText('Angular Routing');
      await page.screenshot({
        path: '/tmp/streakly-connected/report-' + width + '.png',
        fullPage: true,
      });
      await page
        .getByRole('button', { name: 'Move to tomorrow: One pending task', exact: true })
        .click();
      await expect(
        page.locator('.daily-counts>div').filter({ hasText: 'Tasks pending' }),
      ).toContainText('1');
      await expect(page.locator('.priorities-grid')).toContainText('One pending task');
      await page.getByRole('button', { name: 'Weekly report', exact: true }).click();
      await expect(page.locator('.period-work-summary')).toBeVisible();
      await page.getByRole('button', { name: 'Monthly report', exact: true }).click();
      await expect(page.locator('.report-finance')).toBeVisible();
    },
  );
}
test('server reports show errors, retry and reload actual MongoDB records without fabricated results', async ({
  page,
}) => {
  await signup(page);
  await page.route('**/api/reports?*', (r) =>
    r.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: { message: 'Report connection unavailable.' } }),
    }),
  );
  await page.goto('/reports');
  await expect(page.getByRole('alert')).toContainText('Report connection unavailable');
  await expect(page.locator('.daily-counts')).not.toBeVisible();
  await page.unroute('**/api/reports?*');
  await page.getByRole('button', { name: 'Retry report', exact: true }).click();
  await expect(page.locator('.daily-counts')).toBeVisible();
});

test('populated details and editors fit all six widths in light and dark modes', async ({
  page,
}) => {
  test.setTimeout(120000);
  await signup(page);
  const session = (await (await page.request.get('/api/auth/session')).json()).data;
  let revision = 0;
  async function add(path: string, record: object) {
    const response = await page.request.post('/api/' + path, {
      headers: { 'X-CSRF-Token': session.csrf },
      data: { expectedRevision: revision, record },
    });
    const body = await response.json();
    expect(response.ok(), JSON.stringify(body)).toBe(true);
    revision = body.data.revision;
  }
  const date = dateKey();
  await add('goals/course', {
    title: 'Complete Angular Course',
    tracking: 'milestones',
    milestones: Array.from({ length: 5 }, (_, i) => ({
      id: 'm' + i,
      title: [
        'Understand reactive state',
        'Build routing exercises',
        'Create accessible forms',
        'Test application behavior',
        'Ship a finished project',
      ][i],
      done: i < 2,
      manualDone: i < 2,
      completedOn: i < 2 ? date : '',
    })),
  });
  await add('jobs/application', {
    company: 'Northstar',
    position: 'Frontend Engineer',
    status: 'Interview',
    notes: 'A thoughtful team building useful products.',
    timeline: [
      {
        id: 'conversation',
        kind: 'note',
        date,
        title: 'Interview invitation',
        note: 'Prepare a small Angular demo.',
      },
    ],
    followUps: [
      { id: 'follow', title: 'Prepare for the interview', date, done: false, completedOn: '' },
    ],
  });
  await add('learning/note', {
    topic: 'A clearer way to learn',
    format: 'html',
    description:
      '<h2>Small, deliberate steps</h2><p>Build a little, <strong>reflect on it</strong>, and make time to return tomorrow.</p><ul><li><p>Practise one idea</p></li><li><p>Write down the lesson</p></li></ul>',
    goalId: 'course',
    minutes: 25,
  });
  await add('journal/entry', {
    content:
      'Today I made room for the work that matters. A short learning session and a useful conversation were enough to move forward.',
  });
  await add('income/pay', { amount: 30000000, source: 'Salary', category: 'Salary' });
  await add('expenses/food', { amount: 3500000, category: 'Food' });
  for (const theme of ['light', 'dark']) {
    const profile = await page.request.patch('/api/profile', {
      headers: { 'X-CSRF-Token': session.csrf },
      data: { expectedRevision: revision, preferences: { theme } },
    });
    const result = await profile.json();
    expect(profile.ok(), JSON.stringify(result)).toBe(true);
    revision = result.data.revision;
    for (const width of [320, 375, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of [
        '/goals/course',
        '/jobs/application',
        '/learning?note=note',
        '/journal',
        '/reports',
        '/finance',
        '/planner',
      ]) {
        await page.goto(path);
        await expect(page.locator('main h1')).toBeVisible();
        if (path === '/reports') await expect(page.locator('.daily-counts')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          path + ' at ' + width + ' ' + theme,
        ).toBe(true);
        if (path === '/goals/course') {
          await expect(
            page.getByRole('heading', { name: '40% complete', exact: true }),
          ).toBeVisible();
          await page
            .locator('.milestone-row')
            .first()
            .getByRole('button', { name: 'Edit', exact: true })
            .click();
          await expect(page.getByLabel('Milestone title', { exact: true })).toBeVisible();
          await page
            .locator('.inline-form')
            .getByRole('button', { name: 'Cancel', exact: true })
            .click();
        }
        if (path.startsWith('/learning')) {
          await page.getByRole('button', { name: 'Edit note', exact: true }).click();
          await expect(
            page.getByRole('textbox', { name: 'Note content', exact: true }),
          ).toBeVisible();
          await expect(
            page.getByRole('button', { name: 'Save note', exact: true }),
          ).toBeInViewport();
        }
        if (path === '/journal') {
          await page
            .locator('.page-heading')
            .getByRole('button', { name: 'Write an entry', exact: true })
            .click();
          const dialog = page.getByRole('dialog');
          expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
          await dialog
            .getByRole('button', { name: 'Save entry', exact: true })
            .scrollIntoViewIfNeeded();
          await expect(
            dialog.getByRole('button', { name: 'Save entry', exact: true }),
          ).toBeInViewport();
          await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        }
        if (
          [320, 768, 1440].includes(width) &&
          ['/goals/course', '/learning?note=note', '/reports'].includes(path)
        ) {
          await page.evaluate(() => {
            (document.activeElement as HTMLElement)?.blur();
            window.scrollTo(0, 0);
          });
          await page.screenshot({
            path:
              '/tmp/streakly-connected/qa-' +
              path.split('/')[1].split('?')[0] +
              '-' +
              theme +
              '-' +
              width +
              '.png',
          });
        }
      }
    }
  }
});

test('rich-text tools display real headings, lists, checklists, quotes, code and safe links', async ({
  page,
}) => {
  await signup(page);
  await page.goto('/learning');
  const tools = [
    ['Heading', 'h2'],
    ['Bold', 'strong'],
    ['Italic', 'em'],
    ['Bullet list', 'ul:not([data-type]) li'],
    ['Numbered list', 'ol li'],
    ['Checklist', 'ul[data-type="taskList"] li'],
    ['Quote', 'blockquote'],
    ['Inline code', 'code'],
    ['Code block', 'pre code'],
  ];
  for (const [label, selector] of tools) {
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    const body = page.getByRole('textbox', { name: 'Note content', exact: true });
    await body.fill('A useful idea');
    await body.press('ControlOrMeta+a');
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(body.locator(selector).first()).toContainText('A useful idea');
    await page.getByRole('button', { name: 'Save note', exact: true }).click();
    await expect(page.locator('.note-reader')).toContainText('A useful idea');
  }
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  const body = page.getByRole('textbox', { name: 'Note content', exact: true });
  await body.fill('A useful link');
  await body.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByLabel('Link URL', { exact: true }).fill('https://angular.dev/guide/routing');
  await page.getByRole('button', { name: 'Apply link', exact: true }).click();
  await expect(body.locator('a')).toHaveAttribute('href', 'https://angular.dev/guide/routing');
  await page.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(page.locator('.note-reader app-markdown a')).toHaveAttribute(
    'href',
    'https://angular.dev/guide/routing',
  );
});

test('source funding, filtered automatic streaks and revision survive a MongoDB reload', async ({
  page,
}) => {
  test.setTimeout(120000);
  await signup(page);
  await page.goto('/finance?tab=Income');
  const record = async (source: string, amount: string) => {
    await page.getByRole('button', { name: 'Record income', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Income source', { exact: true }).fill(source);
    await form.getByRole('spinbutton', { name: /Amount/ }).fill(amount);
    await save(page, 'Save record');
  };
  await record('Freelance', '100000');
  await record(' freelance ', '50000');
  const source = page.locator('.income-source-card');
  await expect(source).toHaveCount(1);
  await expect(source.locator('.large-value')).toHaveText('₦150,000.00');
  await source.getByRole('button', { name: 'Record expense', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('15000');
  await save(page, 'Save record');
  await page.reload();
  await expect(source.locator('.large-value')).toHaveText('₦135,000.00');
  await page.getByRole('button', { name: 'Expenses', exact: true }).click();
  const expense = page.locator('.transaction-row').filter({ hasText: 'Food' });
  await expense.getByRole('button', { name: 'Edit', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('spinbutton', { name: /Amount/ })
    .fill('10000');
  await save(page, 'Save record');
  await page.getByRole('button', { name: 'Income Sources', exact: true }).click();
  await expect(source.locator('.large-value')).toHaveText('₦140,000.00');
  await page.getByRole('button', { name: 'Expenses', exact: true }).click();
  await expense.getByRole('button', { name: 'Delete', exact: true }).click();
  await save(page, 'Delete record');
  await page.getByRole('button', { name: 'Income Sources', exact: true }).click();
  await expect(source.locator('.large-value')).toHaveText('₦150,000.00');
  await page.screenshot({ path: '/tmp/streakly-connected/income-sources.png', fullPage: true });

  await page.goto('/activities');
  await page
    .locator('.page-heading')
    .getByRole('button', { name: 'New activity', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Activity name', { exact: true }).fill('Study Russian');
  await dialog.getByText('More Options', { exact: true }).click();
  await dialog.getByLabel('Tracking mode', { exact: true }).selectOption('learning');
  await dialog.locator('[name="ruleCategory"]').fill('Russian');
  await save(page, 'Create activity');

  const note = async (title: string, category: string, content: string) => {
    await page.goto('/learning');
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    await page.getByLabel('Note title', { exact: true }).fill(title);
    await page.getByRole('textbox', { name: 'Note content', exact: true }).fill(content);
    await page.getByText('More Options', { exact: true }).click();
    await page.locator('input[name="category"]').fill(category);
    await page.getByRole('button', { name: 'Save note', exact: true }).click();
    await expect(page.locator('.note-reader')).toContainText(title);
  };
  await note('Angular lesson', 'Programming', 'Components organise the application.');
  await page.goto('/activities');
  await expect(page.getByText(/waiting for qualifying learning records/)).toBeVisible();
  await note('Russian cases', 'Russian', 'Instrumental describes the means of an action.');
  await page.goto('/activities');
  await expect(page.getByText(/Completed automatically from 1 learning record/)).toBeVisible();

  await page.goto('/learning');
  await page.getByRole('button', { name: 'Russian', exact: true }).click();
  await page.getByRole('button', { name: 'Test My Knowledge', exact: true }).click();
  await dialog.getByRole('button', { name: 'Start test' }).click();
  await dialog.getByLabel('Your answer').fill('instrumental');
  await dialog.getByRole('button', { name: 'Check answer' }).click();
  await expect(dialog.getByRole('heading', { name: '1 of 1 correct' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Save results' }).click();
  await save(page, 'Done');
  await page.reload();
  await page.getByText('Test history', { exact: true }).click();
  await expect(page.getByText('✓ Russian cases', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Russian cases Instrumental/ }).click();
  await page.getByRole('button', { name: 'Edit note', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Note content', exact: true });
  await editor.fill('An unpublished edited note.');
  await expect(page.getByText('Draft saved to your server.', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Russian cases Instrumental/ }).click();
  await expect(page.locator('.note-reader')).toContainText('Instrumental describes');
  await page.getByRole('button', { name: 'Edit note', exact: true }).click();
  await expect(editor).toContainText('An unpublished edited note.');
  await page.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(page.locator('.note-reader')).toContainText('An unpublished edited note.');
  await page.getByRole('button', { name: 'Delete note', exact: true }).click();
  await save(page, 'Delete note');
  await page.goto('/activities');
  await expect(page.getByText(/waiting for qualifying learning records/)).toBeVisible();

  await page.goto('/jobs');
  await page.locator('.page-heading').getByRole('button', { name: 'Add application' }).click();
  await dialog.getByLabel('Company name', { exact: true }).fill('Northstar');
  await dialog.getByLabel('Job role', { exact: true }).fill('Engineer');
  await dialog.getByText('More Options', { exact: true }).click();
  await dialog.getByLabel('Date applied', { exact: true }).fill('');
  await dialog.getByLabel('Job URL', { exact: true }).fill('   ');
  await save(page, 'Save application');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Engineer', exact: true })).toBeVisible();

  await page.goto('/planner');
  await page.getByLabel('What needs doing?').fill('Daily practice');
  await page.getByText('More Options', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Repeat/ }).selectOption('daily');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  const scheduled = await page.getByLabel('Scheduled day', { exact: true }).inputValue();
  const date = new Date(scheduled + 'T12:00Z');
  date.setUTCDate(date.getUTCDate() + 1);
  const next = date.toISOString().slice(0, 10);
  await page
    .getByRole('button', { name: 'Complete task: Daily practice · ' + scheduled, exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Complete task: Daily practice · ' + next, exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^Done/ }).click();
  await expect(
    page.getByRole('button', { name: 'Undo task: Daily practice · ' + scheduled, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /^To do/ }).click();
  await expect(
    page.getByRole('button', { name: 'Complete task: Daily practice · ' + next, exact: true }),
  ).toBeVisible();
  await page.goto('/reports');
  await page.getByRole('button', { name: 'Yearly report', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Knowledge practice', exact: true }),
  ).toBeVisible();
});

test('notes organize into persisted folders on desktop and mobile', async ({ page }) => {
  await signup(page);
  await page.goto('/notes');
  await expect(page.getByRole('heading', { name: 'Notes.' })).toBeVisible();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note title', { exact: true }).fill('Trip checklist');
  await page.getByRole('textbox', { name: 'Note content', exact: true }).fill('Pack the charger.');
  await page.getByText('More Options', { exact: true }).click();
  await page.getByLabel('Folder', { exact: true }).fill('Travel');
  await page.getByRole('button', { name: 'Save note', exact: true }).click();
  await expect(page.locator('.note-reader')).toContainText('Trip checklist');
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await page.getByRole('combobox', { name: 'Note folder', exact: true }).selectOption('Travel');
    await expect(page.locator('.note-list-item')).toContainText('Trip checklist');
    const dimensions = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
    await page.screenshot({ path: '/tmp/streakly-connected/notes-folder-' + width + '.png' });
  }
});

test('income envelopes reconcile split expenses, transfers and renamed sources after refresh', async ({
  page,
}) => {
  test.setTimeout(90000);
  await signup(page);
  await page.goto('/finance?tab=Income');
  const dialog = page.getByRole('dialog');
  const recordIncome = async (name: string, amount: string, pickExisting = false) => {
    await page.getByRole('button', { name: 'Record income', exact: true }).click();
    if (pickExisting) await dialog.getByLabel('Choose income source').selectOption({ label: name });
    else await dialog.getByLabel('Income source', { exact: true }).fill(name);
    await dialog.getByRole('spinbutton', { name: /Amount/ }).fill(amount);
    await save(page, 'Save record');
  };
  const card = (name: string) =>
    page
      .locator('.income-source-card')
      .filter({ has: page.getByRole('heading', { name, exact: true }) });
  const amount = async (name: string, expected: string) =>
    expect(card(name).locator('.large-value')).toHaveText(expected);
  const expense = async (name: string, value: string, description: string) => {
    await card(name).getByRole('button', { name: 'Record expense', exact: true }).click();
    await dialog.getByRole('spinbutton', { name: /Amount/ }).fill(value);
    await dialog.getByLabel('Description / notes', { exact: true }).fill(description);
    await save(page, 'Save record');
  };
  await recordIncome('Salary', '200000');
  await recordIncome('Data & Analysis', '100000');
  await recordIncome('Salary', '50000', true);
  await expense('Data & Analysis', '20000', 'Internet data');
  await expense('Salary', '30000', 'Monthly supplies');
  await expect(card('Salary')).toContainText('₦250,000.00');
  await amount('Salary', '₦220,000.00');
  await amount('Data & Analysis', '₦80,000.00');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.balance-figure')).toHaveText('₦300,000.00');
  await expect(page.locator('.finance-stats')).toContainText('₦350,000.00');
  await expect(page.locator('.finance-stats')).toContainText('₦50,000.00');
  await page.getByRole('button', { name: 'Expenses', exact: true }).click();
  const row = page.locator('.transaction-row').filter({ hasText: 'Internet data' });
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByRole('spinbutton', { name: /Amount/ }).fill('25000');
  await dialog
    .getByLabel('Income funding')
    .selectOption({ label: 'Salary · ₦220,000.00 available' });
  await dialog.getByRole('button', { name: /^More Options/ }).click();
  await dialog
    .getByLabel('Second funding source')
    .selectOption({ label: 'Data & Analysis · ₦100,000.00 available' });
  await dialog.getByLabel('Amount from second source').fill('5000');
  await save(page, 'Save record');
  await page.reload();
  await amount('Salary', '₦200,000.00');
  await amount('Data & Analysis', '₦95,000.00');
  await card('Data & Analysis').getByRole('button', { name: 'Edit source' }).click();
  await dialog.getByLabel('Source name', { exact: true }).fill('Analytics studio');
  await save(page, 'Save record');
  await amount('Analytics studio', '₦95,000.00');
  await page.getByRole('button', { name: 'Move funds', exact: true }).click();
  await dialog.getByRole('spinbutton', { name: /Amount/ }).fill('10000');
  await dialog
    .getByLabel('From income source')
    .selectOption({ label: 'Salary · ₦200,000.00 available' });
  await dialog.getByLabel('To income source').selectOption({ label: 'Analytics studio' });
  await save(page, 'Save record');
  await amount('Salary', '₦190,000.00');
  await amount('Analytics studio', '₦105,000.00');
  await page.getByRole('button', { name: 'Expenses', exact: true }).click();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await save(page, 'Delete record');
  await page.reload();
  await amount('Salary', '₦210,000.00');
  await amount('Analytics studio', '₦110,000.00');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.balance-figure')).toHaveText('₦320,000.00');
});

test('mobile jotter autosaves and converts a capture into planner and timeline activity', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signup(page);
  await page.getByRole('button', { name: 'Quick create', exact: true }).click();
  await page.getByRole('button', { name: 'Write a quick thought' }).click();
  await page.getByRole('textbox', { name: 'What’s on your mind?' }).fill('Send the Friday update');
  await expect(page.getByText('Saved automatically to your inbox.')).toBeVisible();
  await page.reload();
  await page.goto('/inbox');
  await expect(page.getByText('Send the Friday update', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Convert capture' }).selectOption('task');
  await expect(page.locator('.capture-card')).toContainText('A fresh page');
  await page.goto('/planner');
  await page.getByRole('button', { name: 'Complete task: Send the Friday update' }).click();
  await page.goto('/timeline');
  await expect(page.locator('.life-event').filter({ hasText: 'Task' })).toContainText(
    'Send the Friday update',
  );
  await page.getByRole('combobox', { name: 'Timeline period' }).selectOption('year');
  await expect(page.locator('.life-event').filter({ hasText: 'Capture' })).toContainText(
    'Send the Friday update',
  );
});
