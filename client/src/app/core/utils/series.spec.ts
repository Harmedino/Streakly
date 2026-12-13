import { it, expect } from 'vitest';
import { emptyData } from '../models/tracker';
import { checkSeries, planned, findTask, removeTasks, Series, occurs } from './series';
import { zonedTaskStart } from './task-time';
const rule: Series = {
  id: 'learn',
  title: 'Study Go',
  startDate: '2027-02-15',
  endDate: '2027-12-31',
  frequency: 'weekly',
  weekdays: [1, 3],
  schedule: { time: '18:00', duration: 60, timezone: 'Africa/Lagos' },
  createdAt: new Date().toISOString(),
};
it('projects dates only in range and stores independent exceptions', () => {
  const d = emptyData();
  d.series = [rule];
  const rows = planned(d, '2027-01-01', '2027-02-21');
  expect(rows.map((t) => t.scheduledDate)).toEqual(['2027-02-15', '2027-02-17']);
  expect(zonedTaskStart(rows[0])).toBe(Date.parse('2027-02-15T17:00Z'));
  findTask(d, rows[0].id, true)!.done = true;
  expect(d.todos).toHaveLength(1);
  expect(planned(d, '2027-02-15', '2027-02-17').map((t) => t.done)).toEqual([true, false]);
  removeTasks(d, new Set([rows[0].id]));
  expect(planned(d, '2027-02-15')).toHaveLength(0);
});
it('clamps monthly dates, supports custom intervals and enforces bounds', () => {
  expect(
    occurs(
      { ...rule, frequency: 'monthly', weekdays: undefined, startDate: '2027-01-31' },
      '2027-02-28',
    ),
  ).toBe(true);
  expect(
    occurs({ ...rule, frequency: 'custom', interval: 3, weekdays: undefined }, '2027-02-18'),
  ).toBe(true);
  expect(occurs({ ...rule, frequency: 'daily' }, '2028-01-03')).toBe(false);
  expect(() => checkSeries([{ ...rule, interval: 0 }])).toThrow();
});
