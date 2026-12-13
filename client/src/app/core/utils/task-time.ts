import { Todo } from '../models/tracker';
import { addDays, todayKey } from './dates';

export const validClock = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function zonedTaskStart(task: Todo, zone?: string): number {
  if (!task.scheduledDate || !task.schedule?.time || !validClock(task.schedule.time)) return NaN;
  zone = task.schedule.timezone || zone;
  const stamp = task.scheduledDate + 'T' + task.schedule.time;
  if (!zone) return new Date(stamp).getTime();
  const target = Date.parse(stamp + 'Z');
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  let instant = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = Object.fromEntries(
      format.formatToParts(instant).map((part) => [part.type, part.value]),
    );
    const wall = Date.parse(
      parts['year'] +
        '-' +
        parts['month'] +
        '-' +
        parts['day'] +
        'T' +
        parts['hour'] +
        ':' +
        parts['minute'] +
        'Z',
    );
    if (wall === target) return instant;
    instant += target - wall;
  }
  return NaN;
}
export function taskClock(task: Todo, zone?: string) {
  zone = task.schedule?.timezone || zone;
  const start = zonedTaskStart(task, zone);
  if (!Number.isFinite(start)) return '';
  const format = new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: zone,
  });
  const end = start + (task.schedule?.duration ?? 0) * 60000;
  const rollover = todayKey(zone, new Date(end)) === task.scheduledDate ? '' : ' (+1 day)';
  return format.format(start) + (end > start ? ' – ' + format.format(end) + rollover : '');
}

export function tomorrowForTask(task: Todo, today: string) {
  const date = addDays(today, 1);
  return { date, due: task.dueDate && task.dueDate < date ? date : task.dueDate };
}
