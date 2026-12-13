import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { app } from '../app';
import { emptyData } from '../../../client/src/app/core/models/tracker';
import { planned } from '../../../client/src/app/core/utils/series';
import { previewTransfer, exportFile, changes, rollbackTransfer } from './transfer';
const file = (name: string) =>
  JSON.parse(readFileSync(__dirname + '/../../../client/public/' + name + '.json', 'utf8'));
test('transfers require authentication', async () => {
  await request(app).get('/api/transfer/export').expect(401);
  await request(app).post('/api/transfer/import').send({}).expect(401);
});
for (const name of ['streakly_2027_goals', 'streakly-template'])
  test(name + ' routes, deduplicates, roundtrips and rolls back', () => {
    const plan = file(name),
      before = emptyData();
    const { data, details } = previewTransfer(plan, before);
    assert.deepEqual(
      details.filter((r) => r.status === 'failed'),
      [],
    );
    assert.ok(data.life!.goals.length && data.activities.length && data.life!.journeys?.length);
    assert.deepEqual(
      previewTransfer(plan, data).details.filter((r) => r.status !== 'skipped'),
      [],
    );
    const restored = previewTransfer(exportFile(data), emptyData());
    assert.deepEqual(
      restored.details.filter((r) => r.status === 'failed'),
      [],
    );
    assert.equal(restored.data.series?.length, data.series?.length);
    assert.ok(planned(data, '2027-01-01').some((t) => /relocation/i.test(t.title)));
    assert.ok(!planned(data, '2027-02-14').some((t) => t.schedule?.study));
    assert.ok(planned(data, '2027-02-15').some((t) => t.schedule?.study));
    const delta = changes(before, data);
    assert.equal(rollbackTransfer(data, before, delta).activities.length, 0);
    data.activities[0].name = 'Edited';
    assert.throws(() => rollbackTransfer(data, before, delta));
  });
test('unsupported fields and invalid transactions are visible', () => {
  const r = previewTransfer(
    {
      income: [{ amount: -5, date: '2025-01-01' }],
      tasks: [{ title: 'x', alien: true }],
      unknown: [],
    },
    emptyData(),
  );
  assert.equal(r.details.filter((d) => d.status === 'failed').length, 3);
});
test('selected savings plans never post money or trust ownership', () => {
  const { data } = previewTransfer(
    {
      savingsTargets: [{ title: 'Trip', target: 123.45, userId: 'bad' }],
      tasks: [{ title: 'skip' }],
    },
    emptyData(),
    ['Savings'],
  );
  assert.equal(data.life!.savingsGoals[0].target, 12345);
  assert.equal(data.life!.transactions.length + data.life!.contributions.length, 0);
  assert.ok(!JSON.stringify(data).includes('"bad"'));
  assert.ok(!data.todos?.length);
});
import { mapGoals2027, planParents } from '../../../client/src/app/core/utils/goals2027';
import { cashPosition } from '../../../client/src/app/core/utils/finance';
test('replace only unedited legacy schedule rows and retain progress and exclusions', () => {
  const plan = file('streakly_2027_goals');
  const before = mapGoals2027(plan, emptyData(), planParents).data;
  const row = before.todos!.find(
    (t) => t.scheduledDate === '2027-02-15' && t.id.endsWith('engineering'),
  )!;
  row.title = 'Edited Go session';
  const goal = before.life!.goals.find((g) => g.tracking === 'numeric')!;
  goal.current = goal.target;
  goal.progress = 100;
  goal.status = 'completed';
  const { data, details } = previewTransfer(plan, before);
  assert.deepEqual(
    details.filter((r) => r.status === 'failed'),
    [],
  );
  assert.equal(data.life!.goals.length, 18);
  assert.equal(data.life!.goals.find((g) => g.id === goal.id)?.progress, 100);
  assert.equal(data.todos?.length, 1);
  assert.equal(
    planned(data, '2027-02-15').filter(
      (t) => t.title.includes('Go') || t.title.includes('Engineering'),
    ).length,
    1,
  );
  assert.deepEqual(
    previewTransfer(plan, data).details.filter((d) => d.status !== 'skipped'),
    [],
  );
});
test('ledger math and repeat uploads preserve transactions', () => {
  const a = {
    accounts: [
      { externalId: 'bank', name: 'Bank', openingDate: '2025-01-01' },
      { externalId: 'cash', name: 'Cash', type: 'cash', openingDate: '2025-01-01' },
    ],
    income: [
      {
        externalId: 'paid',
        category: 'Salary',
        source: 'Employer',
        accountId: 'bank',
        amount: 100,
        date: '2025-02-01',
      },
    ],
    expenses: [{ category: 'Transport', accountId: 'cash', amount: 1.23, date: '2025-02-03' }],
    transfers: [{ accountId: 'bank', toAccountId: 'cash', amount: 10, date: '2025-02-02' }],
    savingsTargets: [{ title: 'Emergency fund', target: 1000 }],
  };
  const { data, details } = previewTransfer(a, emptyData());
  assert.deepEqual(
    details.filter((d) => d.status === 'failed'),
    [],
  );
  assert.equal(cashPosition(data.life!, '2025-03-01').available, 9877);
  assert.deepEqual(
    previewTransfer(a, data).details.filter((d) => d.status !== 'skipped'),
    [],
  );
  a.income[0].amount = 200;
  assert.equal(previewTransfer(a, data).details.filter((d) => d.status === 'failed').length, 1);
});
test('explicit schedules and habits override 2027 defaults and retain their links', () => {
  const plan = file('streakly_2027_goals');
  plan.streaks = [
    {
      name: 'Engineering',
      externalId: 'engineering-v2',
      startDate: '2027-01-01',
      weekdays: [1, 3, 6],
    },
  ];
  plan.recurringTasks = [
    {
      externalId: '2027-relocation',
      title: 'Plan relocation',
      frequency: 'monthly',
      startDate: '2027-01-01',
    },
  ];
  const { data, details } = previewTransfer(plan, emptyData());
  assert.deepEqual(
    details.filter((d) => d.status === 'failed'),
    [],
  );
  assert.equal(data.activities.length, 5);
  assert.equal(data.activities.find((a) => a.id === 'engineering-v2')?.startDate, '2027-02-15');
  assert.equal(
    data.series?.find((t) => t.title === 'Study Engineering')?.schedule.activityId,
    'engineering-v2',
  );
  assert.equal(data.series?.find((t) => t.title === 'Plan relocation')?.frequency, 'monthly');
});
