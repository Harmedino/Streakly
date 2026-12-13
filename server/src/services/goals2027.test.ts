import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData } from '../../../client/src/app/core/models/tracker';
import { lifeReport } from '../../../client/src/app/core/utils/life-reports';
import { preview2027 } from './goals2027';
import { prepare } from './workspace';
const base = {
  category: 'engineering',
  status: 'not_started',
  startDate: '2027-01-01',
  dueDate: '2027-12-31',
};
const annual = {
  ...base,
  externalId: 'annual',
  title: 'Engineering',
  targetValue: 1,
  currentValue: 0,
  unit: 'project',
};
const plan = {
  schemaVersion: 1,
  year: 2027,
  project: 'Streakly',
  timezone: 'Africa/Lagos',
  constraints: { fridayRest: true },
  annualGoals: [
    annual,
    {
      ...annual,
      category: 'content_creation',
      externalId: '2027-annual-17',
      title: 'Build a content portfolio',
      unit: 'portfolio',
    },
    {
      ...annual,
      category: 'content_creation',
      externalId: '2027-annual-18',
      title: 'Test a monetisation route',
      unit: 'experiment',
    },
  ],
  quarterlyGoals: [
    {
      ...base,
      externalId: '2027-engineering-q1',
      quarter: 'Q1',
      title: 'Learn Go, advanced SQL and PostgreSQL; practise concurrency and data structures',
      target: 'Build one tested Go backend',
      dueDate: '2027-03-31',
      progress: 0,
    },
  ],
  weeklySchedule: [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Saturday',
    'Saturday',
    'Sunday',
    'Sunday',
    'Every day',
  ].map((day, i) => ({
    day,
    category: [
      'engineering',
      'cybersecurity',
      'engineering',
      'career',
      'engineering',
      'cybersecurity',
      'content_creation',
      'career',
      'russian',
    ][i],
    durationMinutes: [60, 60, 60, 60, 120, 60, 120, 60, 15][i],
  })),
};
test('preview, complete, report and rerun without overwriting edits', () => {
  const original = emptyData();
  const { data, counts } = preview2027(plan, original);
  assert.equal(original.life!.goals.length, 0);
  assert.equal(counts.tasksAdded, 728);
  assert.equal(preview2027(plan, original, {}, true).counts.tasksAdded, 781);
  const saved = prepare(data, original);
  const edit = structuredClone(saved);
  const g = edit.life!.goals[0];
  g.description = 'Keep this note';
  g.milestones[0].done = g.milestones[0].manualDone = true;
  const done = prepare(edit, saved);
  assert.equal(done.life!.goals[0].progress, 100);
  const date = done.life!.goals[0].updatedOn;
  assert.equal(lifeReport(done, date, date).goalsCompleted, 1);
  const again = preview2027(plan, done);
  assert.deepEqual(again.data, done);
  assert.equal(again.counts.skipped, 3);
  assert.equal(again.counts.tasksAdded, 0);
});
test('reject ambiguous parents, duplicate IDs and wrong quarters', () => {
  assert.throws(
    () =>
      preview2027(
        { ...plan, annualGoals: [annual, { ...annual, externalId: 'b', title: 'B' }] },
        emptyData(),
      ),
    /parent/,
  );
  assert.throws(
    () => preview2027({ ...plan, annualGoals: [annual, annual] }, emptyData()),
    /Duplicate/,
  );
  assert.throws(
    () =>
      preview2027(
        { ...plan, quarterlyGoals: [{ ...plan.quarterlyGoals[0], quarter: 'Q2' }] },
        emptyData(),
      ),
    /Quarter/,
  );
});

test('JSON upload keeps existing goals untouched and uses the built-in quarter mapping', async () => {
  const { mapGoals2027, planParents } =
    await import('../../../client/src/app/core/utils/goals2027');
  const input = {
    ...plan,
    annualGoals: [
      { ...annual, externalId: '2027-annual-02' },
      { ...annual, externalId: '2027-annual-05', title: 'Docker' },
    ],
  };
  const first = mapGoals2027(input, emptyData(), planParents, false, true);
  const existing = first.data.life!.goals[0];
  assert.equal(existing.milestones.length, 1);
  existing.milestones = [];
  existing.description = 'Personal notes';
  existing.tracking = 'numeric';
  existing.progress = 55;
  const again = mapGoals2027(input, first.data, planParents, false, true);
  assert.deepEqual(again.data, first.data);
  assert.equal(again.counts.skipped, 2);
  assert.equal(again.counts.tasksAdded, 0);
  assert.throws(() => mapGoals2027({}, first.data, planParents, false, true), /Invalid 2027 plan/);
});
