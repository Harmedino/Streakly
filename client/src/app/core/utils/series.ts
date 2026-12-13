import type { AppData, Todo, TodoSchedule } from '../models/tracker';
import { addDays, dayDistance, parseDate, validDate, monthEnd, todayKey } from './dates';
import { validClock } from './task-time';

export interface Series {
  priority?: Todo['priority'];
  goalId?: string;
  milestoneId?: string;
  syncMilestone?: boolean;
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'custom';
  weekdays?: number[];
  interval?: number;
  schedule: TodoSchedule;
  createdAt: string;
  pausedFrom?: string;
  excluded?: string[];
  reminderOnly?: boolean;
}
export function checkSeries(rows: Series[] = []) {
  if (!Array.isArray(rows) || rows.length > 500)
    throw Error('Use at most 500 recurring schedules.');
  const seen = new Set<string>();
  for (const r of rows) {
    const s = r.schedule;
    if (
      (r.priority !== undefined && !['low', 'medium', 'high'].includes(r.priority)) ||
      !r.id ||
      typeof r.id !== 'string' ||
      r.id.length > 74 ||
      seen.has(r.id) ||
      typeof r.title !== 'string' ||
      !r.title.trim() ||
      r.title.length > 200 ||
      !validDate(r.startDate) ||
      (r.pausedFrom !== undefined && !validDate(r.pausedFrom)) ||
      (r.endDate !== undefined && (!validDate(r.endDate) || r.endDate < r.startDate)) ||
      !['daily', 'weekly', 'monthly', 'custom'].includes(r.frequency) ||
      (r.weekdays !== undefined &&
        (!Array.isArray(r.weekdays) ||
          !r.weekdays.length ||
          !r.weekdays.every((n) => Number.isInteger(n) && n >= 0 && n <= 6))) ||
      (r.interval !== undefined &&
        (!Number.isInteger(r.interval) || r.interval < 1 || r.interval > 365)) ||
      (r.excluded !== undefined && (!Array.isArray(r.excluded) || !r.excluded.every(validDate))) ||
      !s ||
      typeof s !== 'object' ||
      Array.isArray(s) ||
      !Number.isFinite(Date.parse(r.createdAt)) ||
      (s.time !== undefined && !validClock(s.time)) ||
      (s.duration !== undefined &&
        (!Number.isInteger(s.duration) || s.duration < 1 || s.duration > 1440)) ||
      (s.remindBefore !== undefined &&
        (!s.time ||
          !Number.isInteger(s.remindBefore) ||
          s.remindBefore < 0 ||
          s.remindBefore > 1440)) ||
      (s.category !== undefined && (typeof s.category !== 'string' || s.category.length > 60)) ||
      (s.description !== undefined &&
        (typeof s.description !== 'string' || s.description.length > 2000))
    )
      throw Error('Invalid recurring schedule: ' + r.title);
    if (s.timezone) new Intl.DateTimeFormat('en', { timeZone: s.timezone });
    seen.add(r.id);
  }
}
export function occurs(r: Series, date: string) {
  if (
    (r.pausedFrom && date >= r.pausedFrom) ||
    date < r.startDate ||
    (r.endDate && date > r.endDate) ||
    r.excluded?.includes(date)
  )
    return false;
  const day = parseDate(date),
    start = parseDate(r.startDate),
    n = r.interval ?? 1;
  if (r.weekdays && !r.weekdays.includes(day.getDay())) return false;
  if (r.frequency === 'monthly')
    return (
      day.getDate() === Math.min(start.getDate(), parseDate(monthEnd(date)).getDate()) &&
      ((day.getFullYear() - start.getFullYear()) * 12 + day.getMonth() - start.getMonth()) % n === 0
    );
  const delta = dayDistance(r.startDate, date);
  if (r.frequency === 'weekly')
    return (r.weekdays || day.getDay() === start.getDay()) && Math.floor(delta / 7) % n === 0;
  return delta % n === 0;
}
function occurrence(r: Series, date: string): Todo {
  return {
    goalId: r.goalId,
    milestoneId: r.milestoneId,
    syncMilestone: r.syncMilestone,
    id: 'occ:' + r.id + ':' + date,
    title: r.title,
    scheduledDate: date,
    dueDate: date,
    schedule: { ...r.schedule },
    done: false,
    createdAt: r.createdAt,
    updatedAt: r.createdAt,
    priority: r.priority ?? 'medium',
    seriesId: r.id,
  };
}
// Persist exceptions only. A moved or completed occurrence shadows the virtual row.
export function planned(d: AppData, from: string, to = from) {
  const tasks = [...(d.todos ?? [])];
  if (!d.series?.length || !validDate(from) || !validDate(to)) return tasks;
  const ids = new Set(tasks.map((t) => t.id));
  for (const r of d.series) {
    for (
      let day = from < r.startDate ? r.startDate : from;
      day <= to && (!r.endDate || day <= r.endDate);
      day = addDays(day, 1)
    ) {
      if (!occurs(r, day)) continue;
      const t = occurrence(r, day);
      if (!ids.has(t.id)) tasks.push(t);
    }
  }
  return tasks;
}
export function reminderTasks(d: AppData) {
  const today = todayKey(d.preferences.timeZone);
  return planned(d, addDays(today, -2), addDays(today, 3));
}
export function findTask(d: AppData, id: string, persist = false) {
  const existing = d.todos?.find((t) => t.id === id);
  if (existing || !id.startsWith('occ:')) return existing;
  const date = id.slice(-10),
    r = d.series?.find((x) => x.id === id.slice(4, -11));
  if (!r || !validDate(date) || !occurs(r, date)) return;
  const t = occurrence(r, date);
  if (persist) (d.todos ??= []).push(t);
  return t;
}
export function removeTasks(d: AppData, ids: Set<string>) {
  for (const id of ids) {
    const t = findTask(d, id);
    const rule = d.series?.find((r) => r.id === t?.seriesId);
    if (rule && id.startsWith('occ:')) (rule.excluded ??= []).push(id.slice(-10));
  }
  d.todos = (d.todos ?? []).filter((t) => !ids.has(t.id));
}
