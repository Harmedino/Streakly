import { emptyData } from '../../../client/src/app/core/models/tracker';
import { mapGoals2027, planParents } from '../../../client/src/app/core/utils/goals2027';

export type Row = Record<string, any>;
export const norm = (v: unknown) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
export const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const category = (v: string) =>
  norm(v)
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace('Ai Ugc', 'AI UGC');
export const study = (s: string) =>
  /engineering|cyber|russian|content|ai ugc|programming|coding|learning|study|golang|\bgo\b|rust/.test(
    norm(s),
  );
export function legacyPlan(input: Row) {
  const {
    annualGoals,
    quarterlyGoals,
    weeklySchedule = [],
    recurringTargets = [],
    constraints = {},
    timezone = 'Africa/Lagos',
  } = input;
  const legacy = {
    schemaVersion: 1,
    year: 2027,
    project: 'Streakly',
    timezone,
    constraints: { fridayRest: constraints.fridayRest ?? true },
    annualGoals,
    quarterlyGoals,
    weeklySchedule: [],
    recurringTargets,
  };
  const mapped = mapGoals2027(legacy, emptyData(), planParents).data.life!.goals;
  const out: Row = {
    goals: mapped,
    recurringTasks: [],
    habits: [],
    roadmaps: [],
    savingsTargets: [],
  };
  const start = '2027-01-01',
    learn = '2027-02-15',
    endDate = '2027-12-31';
  const grouped = new Map<string, Set<number>>();
  for (const r of weeklySchedule) {
    const name = category(r.category),
      day = days.findIndex((d) => norm(d) === norm(r.day));
    const weekdays =
      norm(r.day) === 'every day'
        ? [0, 1, 2, 3, 4, 5, 6].filter((x) => x !== 5 || !legacy.constraints.fridayRest)
        : [day];
    if (day === -1 && weekdays.length === 1) throw Error('Invalid weekly schedule day ' + r.day);
    const set = grouped.get(name) ?? new Set<number>();
    weekdays.forEach((n) => set.add(n));
    grouped.set(name, set);
    const intensive = study(name);
    out.recurringTasks.push({
      ...r,
      externalId: r.externalId || 'plan-' + norm(name).replaceAll(' ', '-') + '-' + day,
      title: r.title || (intensive ? 'Study ' + name : name + ' preparation'),
      category: name,
      startDate: r.startDate ?? (intensive ? learn : start),
      endDate: r.endDate ?? endDate,
      frequency: 'weekly',
      weekdays,
      timezone: r.timezone ?? timezone,
      study: r.study ?? intensive,
      activityId: 'habit-2027-' + norm(name).replaceAll(' ', '-'),
    });
  }
  for (const [name, set] of grouped) {
    out.habits.push({
      externalId: 'habit-2027-' + norm(name).replaceAll(' ', '-'),
      name,
      category: name,
      startDate: study(name) ? learn : start,
      frequency: 'weekdays',
      weekdays: [...set],
    });
  }
  const topics = new Set<string>(quarterlyGoals.map((r: Row) => category(r.category)));
  for (const name of topics) {
    if (!study(name)) continue;
    const rows = quarterlyGoals.filter((r: Row) => category(r.category) === name);
    out.roadmaps.push({
      externalId: 'journey-2027-' + norm(name).replaceAll(' ', '-'),
      name,
      startDate: learn,
      objective: rows.map((r: Row) => r.quarter + ' · ' + r.title + ' — ' + r.target).join('\n'),
    });
  }
  for (const r of recurringTargets) {
    const unknown = Object.keys(r).filter(
      (k) =>
        ![
          'category',
          'title',
          'period',
          'minimum',
          'maximum',
          'externalId',
          'startDate',
          'endDate',
        ].includes(k),
    );
    if (unknown.length) throw Error('Unsupported recurring target fields ' + unknown.join(', '));
    const name = category(r.category);
    out.recurringTasks.push({
      externalId: r.externalId || 'review-2027-' + norm(name).replaceAll(' ', '-'),
      title:
        r.title + (r.minimum ? ' (' + [r.minimum, r.maximum].filter(Boolean).join('–') + ')' : ''),
      category: name,
      frequency: r.period === 'week' ? 'weekly' : 'monthly',
      startDate: r.startDate ?? (study(name) ? learn : start),
      endDate: r.endDate ?? endDate,
      timezone,
    });
  }
  for (const [id, title] of [
    ['applications', 'Submit targeted job applications'],
    ['career', 'Career preparation'],
    ['relocation', 'Plan relocation'],
  ]) {
    out.recurringTasks.push({
      externalId: '2027-' + id,
      title,
      category: 'Career',
      startDate: start,
      endDate,
      frequency: 'weekly',
      timezone,
    });
  }
  for (const g of annualGoals.filter((g: Row) => norm(g.category) === 'finance')) {
    out.savingsTargets.push({
      externalId: 'plan-' + g.externalId,
      name: g.title,
      target: g.targetValue,
      deadline: g.dueDate,
    });
  }
  return out;
}
