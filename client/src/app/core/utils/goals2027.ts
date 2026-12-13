import { z } from 'zod';
import type { AppData } from '../models/tracker';
import type { Goal } from '../models/life';
import { todayKey } from './dates';
import { validateData } from './data-validation';

const name = z.string().trim().min(1);
const base = z.object({
  externalId: name.max(100),
  category: name.max(60),
  title: name.max(200),
  startDate: z.iso.date().startsWith('2027-'),
  dueDate: z.iso.date().startsWith('2027-'),
  status: z.literal('not_started'),
});
const days = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Every day',
] as const;
const plan = z
  .object({
    schemaVersion: z.literal(1),
    year: z.literal(2027),
    project: z.literal('Streakly'),
    timezone: z.literal('Africa/Lagos'),
    constraints: z.object({ fridayRest: z.boolean() }),
    annualGoals: z
      .array(
        base
          .extend({
            targetValue: z.number().positive().max(1e12).nullable(),
            currentValue: z.literal(0),
            unit: name.max(40).nullable(),
          })
          .strict(),
      )
      .nonempty(),
    quarterlyGoals: z
      .array(
        base
          .extend({
            quarter: z.enum(['Q1', 'Q2', 'Q3', 'Q4']),
            target: name,
            progress: z.literal(0),
          })
          .strict(),
      )
      .nonempty(),
    weeklySchedule: z.array(
      z.strictObject({
        day: z.enum(days),
        category: name.max(60),
        durationMinutes: z.int().positive().max(1440),
      }),
    ),
    recurringTargets: z
      .array(
        z.object({
          category: name,
          title: name,
          period: z.enum(['week', 'month']),
          minimum: z.number().optional(),
          maximum: z.number().optional(),
        }),
      )
      .optional(),
    importInstructions: z.array(name).optional(),
  })
  .strict();
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\s-]+/g, ' ')
    .trim();

export const planParents: Record<string, string> = {
  '2027-engineering-q1': '2027-annual-02',
  '2027-engineering-q2': '2027-annual-05',
  '2027-engineering-q3': '2027-annual-03',
  '2027-engineering-q4': '2027-annual-06',
  '2027-cybersecurity-q1': '2027-annual-09',
  '2027-cybersecurity-q2': '2027-annual-09',
  '2027-cybersecurity-q3': '2027-annual-09',
  '2027-cybersecurity-q4': '2027-annual-09',
  '2027-russian-q1': '2027-annual-11',
  '2027-russian-q2': '2027-annual-12',
  '2027-russian-q3': '2027-annual-12',
  '2027-russian-q4': '2027-annual-12',
  '2027-career-q1': '2027-annual-01',
  '2027-career-q2': '2027-annual-01',
  '2027-career-q3': '2027-annual-01',
  '2027-career-q4': '2027-annual-01',
  '2027-finance-q1': '2027-annual-14',
  '2027-finance-q2': '2027-annual-14',
  '2027-finance-q3': '2027-annual-14',
  '2027-finance-q4': '2027-annual-14',
  '2027-content_creation-q1': '2027-annual-15',
  '2027-content_creation-q2': '2027-annual-15',
  '2027-content_creation-q3': '2027-annual-15',
  '2027-content_creation-q4': '2027-annual-17',
};
export function mapGoals2027(
  raw: unknown,
  original: AppData,
  parents: Record<string, string> = {},
  includeFriday = false,
  createOnly = false,
) {
  const parsed = plan.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw Error('Invalid 2027 plan at ' + (issue.path.join('.') || 'root') + '. ' + issue.message);
  }
  const p = parsed.data;
  if (p.annualGoals.length + p.quarterlyGoals.length > 1000 || p.weeklySchedule.length > 50)
    throw Error('This plan is too large.');
  const data = structuredClone(original);
  const goals = data.life!.goals;
  const counts = {
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    milestonesAdded: 0,
    tasksAdded: 0,
  };
  const ids = new Set<string>();
  for (const row of [...p.annualGoals, ...p.quarterlyGoals]) {
    if (ids.has(row.externalId) || row.startDate > row.dueDate)
      throw Error('Duplicate ID or reversed dates: ' + row.externalId);
    ids.add(row.externalId);
  }
  const children = new Map<string, typeof p.quarterlyGoals>();
  for (const q of p.quarterlyGoals) {
    for (const date of [q.startDate, q.dueDate])
      if ('Q' + Math.ceil(Number(date.slice(5, 7)) / 3) !== q.quarter)
        throw Error('Quarter mismatch: ' + q.externalId);
    const matches = p.annualGoals.filter(
      (a) =>
        key(a.category) === key(q.category) &&
        a.startDate <= q.startDate &&
        a.dueDate >= q.dueDate &&
        (!Object.hasOwn(parents, q.externalId) || parents[q.externalId] === a.externalId),
    );
    if (matches.length !== 1) throw Error('Specify one annual parent for ' + q.externalId);
    const id = matches[0].externalId;
    children.set(id, [...(children.get(id) ?? []), q]);
  }
  const seen = new Set<string>();
  for (const a of p.annualGoals) {
    const rows = children.get(a.externalId) ?? [];
    if (
      (a.unit === null) !== (a.targetValue === null) ||
      (a.targetValue === null && (!rows.length || a.category !== 'finance'))
    )
      throw Error('Invalid annual target: ' + a.externalId);
    const numeric = a.targetValue !== null && (a.targetValue > 1 || !rows.length);
    const matches = goals.filter(
      (g) =>
        g.id === a.externalId ||
        (g.startDate.startsWith('2027-') &&
          key(g.category) === key(a.category) &&
          key(g.title) === key(a.title)),
    );
    if (matches.length > 1) throw Error('Ambiguous goal ' + a.externalId);
    const old = matches[0];
    if (old && !old.startDate.startsWith('2027-')) throw Error('Goal ID collision');
    if (old && createOnly) {
      if (seen.has(old.id)) throw Error('Duplicate annual goal');
      seen.add(old.id);
      counts.skipped++;
      continue;
    }
    const recurring = (p.recurringTargets ?? [])
      .filter(
        (t) =>
          t.category === a.category &&
          (
            {
              career: '2027-annual-13',
              finance: '2027-annual-14',
              content_creation: '2027-annual-15',
            } as Record<string, string>
          )[t.category] === a.externalId,
      )
      .map((t) =>
        [
          t.title,
          t.minimum !== undefined
            ? [t.minimum, t.maximum].filter((v) => v !== undefined).join('–')
            : '',
          'per ' + t.period,
        ]
          .filter(Boolean)
          .join(' '),
      );
    const goal: Goal = old ?? {
      id: a.externalId,
      title: a.title,
      category: a.category,
      startDate: a.startDate,
      deadline: a.dueDate,
      description: rows.length
        ? [
            a.targetValue === null
              ? 'Savings amount to be set'
              : 'Annual target: ' + a.targetValue + ' ' + a.unit,
            ...rows.map((q) => q.quarter + ': ' + q.target),
            ...recurring,
          ].join('\n')
        : recurring.join('\n'),
      priority: a.category === 'career' ? 'high' : 'medium',
      status: 'active',
      progress: 0,
      source: 'manual',
      tracking: numeric ? 'numeric' : 'milestones',
      target: a.targetValue ?? undefined,
      current: 0,
      unit: a.unit ?? undefined,
      updatedOn: todayKey(data.preferences.timeZone),
      activityId: '',
      savingsId: '',
      learningCategory: '',
      milestones: [],
    };
    if (seen.has(goal.id)) throw Error('Duplicate annual goal');
    seen.add(goal.id);
    const before = goal.milestones.length;
    for (const q of rows) {
      const title = q.quarter + ' · ' + q.title;
      if (
        goal.milestones.some(
          (m) =>
            m.id === q.externalId ||
            key(m.title) === key(title) ||
            (m.deadline === q.dueDate && key(m.title) === key(q.title)),
        )
      )
        continue;
      if (old && (old.progress || old.status === 'completed' || old.tracking !== 'milestones'))
        throw Error('Review existing tracking before adding milestones to ' + a.externalId);
      goal.milestones.push({
        id: q.externalId,
        title,
        deadline: q.dueDate,
        done: false,
        completedOn: '',
      });
      counts.milestonesAdded++;
    }
    if (!old) {
      goals.push(goal);
      counts.created++;
    } else if (before !== goal.milestones.length) counts.updated++;
    else counts.skipped++;
  }
  const todos = (data.todos ??= []);
  const stamp = new Date().toISOString();
  for (let i = 0; i < 365; i++) {
    const date = new Date(Date.UTC(2027, 0, 1 + i)),
      day = days[date.getUTCDay()],
      scheduledDate = date.toISOString().slice(0, 10);
    if (day === 'Friday' && p.constraints.fridayRest && !includeFriday) continue;
    for (const s of p.weeklySchedule) {
      if (s.day !== day && s.day !== 'Every day') continue;
      const title = key(s.category) + ' · ' + s.durationMinutes + ' min',
        id = 'plan-' + scheduledDate + '-' + key(s.category);
      if (
        todos.some(
          (t) => t.id === id || (t.scheduledDate === scheduledDate && key(t.title) === key(title)),
        )
      )
        continue;
      todos.push({
        id,
        title,
        scheduledDate,
        dueDate: scheduledDate,
        done: false,
        createdAt: stamp,
        updatedAt: stamp,
      });
      counts.tasksAdded++;
    }
  }
  validateData(structuredClone(data));
  return { data, counts };
}
