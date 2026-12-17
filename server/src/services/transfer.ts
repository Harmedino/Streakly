import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { AppData } from '../../../client/src/app/core/models/tracker';
import { todayKey, validDate, datesBetween } from '../../../client/src/app/core/utils/dates';
import { money } from '../../../client/src/app/core/utils/finance';
import { checkSeries } from '../../../client/src/app/core/utils/series';
import { recordDefaults } from './defaults';
import { prepare } from './workspace';
import { legacyPlan, norm, Row, study, days } from './plan-adapter';

export const destinations: Record<string, string> = {
  activities: 'Streaks',
  completions: 'Streaks',
  autoCredits: 'Streaks',
  categories: 'Streaks',
  milestones: 'Streaks',
  goals: 'Goals',
  goalEvents: 'Goals',
  series: 'Planner',
  todos: 'Planner',
  journeys: 'Learning',
  vocabulary: 'Learning',
  vocabularyPractice: 'Learning',
  knowledgeAttempts: 'Learning',
  learning: 'Notes',
  learningCredits: 'Notes',
  accounts: 'Finance',
  incomeSources: 'Finance',
  recurring: 'Finance',
  transactions: 'Finance',
  budgets: 'Finance',
  incomeCategories: 'Finance',
  expenseCategories: 'Finance',
  targets: 'Finance',
  savingsPlans: 'Savings',
  savingsGoals: 'Savings',
  contributions: 'Savings',
  jobs: 'Career',
  journal: 'Journal',
  dailyNotes: 'Journal',
  productions: 'Content',
  captures: 'Inbox',
  preferences: 'Settings',
  reminderLog: 'Reminders',
};
const root = new Set(
  'activities completions autoCredits categories milestones series todos dailyNotes preferences reminderLog'.split(
    ' ',
  ),
);
const modules = new Set(Object.values(destinations));
const bank = new Set(['Finance', 'Savings']);
const meta = new Set(['userId', 'owner', 'ownerId', '_id']);
const aliases: Record<string, string> = {
  habits: 'activities',
  streaks: 'activities',
  tasks: 'todos',
  dailyActivities: 'todos',
  plannerActivities: 'todos',
  weeklySchedule: 'series',
  recurringTasks: 'series',
  reminders: 'todos',
  courses: 'journeys',
  topics: 'journeys',
  learningPlans: 'journeys',
  learningRoadmaps: 'journeys',
  roadmaps: 'journeys',
  notes: 'learning',
  studyNotes: 'learning',
  studySessions: 'learning',
  income: 'transactions',
  expenses: 'transactions',
  transfers: 'transactions',
  bills: 'recurring',
  subscriptions: 'recurring',
  financialGoals: 'savingsGoals',
  savingsTargets: 'savingsGoals',
  financialTargets: 'targets',
  jobApplications: 'jobs',
  journalEntries: 'journal',
  content: 'productions',
  contentWorkflows: 'productions',
  projects: 'productions',
  incomeSources: 'incomeSources',
  accounts: 'accounts',
  budgets: 'budgets',
  goals: 'goals',
  transactions: 'transactions',
  savingsGoals: 'savingsGoals',
  jobs: 'jobs',
  journal: 'journal',
  learning: 'learning',
  vocabulary: 'vocabulary',
  inbox: 'captures',
};
const fields: Record<string, string> = {
  goals:
    'title category description startDate dueDate deadline priority milestones target targetValue current currentValue unit period status progress tracking source updatedOn activityId savingsId learningCategory',
  activities:
    'name title category description startDate frequency weekdays interval periodTarget quantityTarget unit reminder reminderTime icon color progressType',
  todos:
    'title date scheduledDate dueDate startDate endDate duration durationMinutes time reminderTime remindBefore category description priority activityId study goalId milestoneId syncMilestone timezone recurrence frequency interval weekdays day',
  journeys: 'name title topic category objective description resource color icon startDate topics',
  learning:
    'topic title category description date minutes durationMinutes resources notes content next activityId goalId milestoneId tags folder',
  accounts: 'name type openingBalance openingDate',
  incomeSources: 'name color icon',
  transactions:
    'kind date amount source category accountId toAccountId description sourceId currency estimated',
  recurring: 'kind amount source category description startDate accountId active currency',
  budgets: 'month amount category currency',
  savingsGoals: 'title name target amount deadline dueDate currency',
  targets: 'month amount kind source currency',
  jobs: 'company position date applicationDate link status notes salary location arrangement interview interviewDate employment platform description contact tags followUps timeline',
  journal: 'title date content accomplished learned challenges ideas improve tomorrow mood tags',
  productions:
    'title category stage status project research script characterPrompt productPrompt videoPrompt editing publishDate platform views engagements transactionIds',
  captures: 'text date pinned',
  vocabulary: 'word meaning language example pronunciation journeyId',
};
fields.series = fields.todos;
function guard(value: unknown, msg: string): asserts value {
  if (!value) throw Error(msg);
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const clone = (x: any) => JSON.parse(JSON.stringify(x));
function checkKeys(row: Row, allowed: string) {
  guard(row && typeof row === 'object' && !Array.isArray(row), 'Expected a JSON object.');
  const unknown = Object.keys(row).filter((k) => !allowed.split(' ').includes(k) && !meta.has(k));
  guard(!unknown.length, 'Unsupported fields: ' + unknown.join(', '));
}
function safe(value: any, depth = 0): any {
  guard(depth < 30, 'JSON nesting is too deep.');
  if (Array.isArray(value)) return value.map((v) => safe(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Row = {};
    for (const [k, v] of Object.entries(value)) {
      guard(
        !['__proto__', 'prototype', 'constructor'].includes(k) &&
          !k.startsWith('$') &&
          !k.includes('.') &&
          !k.includes('\0'),
        'Unsafe JSON key.',
      );
      if (!meta.has(k)) out[k] = safe(v, depth + 1);
    }
    return out;
  }
  return value;
}
function owner(d: AppData, k: string): Row {
  return root.has(k) ? d : d.life!;
}
export function rows(d: AppData, k: string): any[] {
  const value = owner(d, k)[k];
  if (['preferences', 'dailyNotes'].includes(k))
    return Object.entries(value ?? {}).map(([id, value]) => ({ id, value }));
  return value ?? [];
}
export function writeRows(d: AppData, k: string, list: any[]) {
  owner(d, k)[k] = ['preferences', 'dailyNotes'].includes(k)
    ? Object.fromEntries(list.map((r) => [r.id, r.value]))
    : list;
}
export function rowKey(r: any): string {
  return typeof r === 'string' ? r : (r.id ?? r.activityId + '@' + r.date);
}
function destination(k: string, r: any) {
  if (r?.reminderOnly && (k === 'series' || k === 'todos')) return 'Reminders';
  if (k === 'learning' && r.minutes > 0) return 'Learning';
  return destinations[k];
}
export function exportFile(data: AppData, selected?: string) {
  guard(!selected || modules.has(selected), 'Unknown module.');
  const records: Row = {};
  for (const k of Object.keys(destinations)) {
    const items = rows(data, k).filter((x) => !selected || destination(k, x) === selected);
    if (items.length) records[k] = items;
  }
  return { format: 'streakly-export-v1', currency: data.preferences.currency ?? 'NGN', records };
}
function identity(k: string, r: Row) {
  switch (k) {
    case 'goals':
      return [r.title, r.category, r.startDate?.slice(0, 4)];
    case 'activities':
    case 'accounts':
    case 'incomeSources':
    case 'savingsGoals':
    case 'savingsPlans':
    case 'journeys':
      return [r.name];
    case 'todos':
      return [r.title, r.scheduledDate || r.dueDate, r.schedule?.time];
    case 'series':
      return [
        r.title,
        r.frequency,
        String(r.weekdays),
        r.schedule?.time,
        r.startDate?.slice(0, 4),
        !!r.reminderOnly,
      ];
    case 'transactions':
      return [
        r.kind,
        r.date,
        r.amount,
        r.accountId,
        r.toAccountId,
        r.source,
        r.category,
        r.description,
      ];
    case 'budgets':
      return [r.month, r.category];
    case 'targets':
      return [r.month, r.kind, r.source];
    case 'journal':
      return [r.date];
    case 'jobs':
      return [r.company, r.position, r.date];
    case 'productions':
      return [r.title, r.project];
    case 'recurring':
      return [r.category, r.source, r.startDate, r.accountId, r.description];
    case 'learning':
      return [r.topic, r.category, r.date, r.notes, r.minutes, r.description];
    default:
      return [rowKey(r)];
  }
}
function natural(k: string, r: Row) {
  return JSON.stringify(identity(k, r).map(norm));
}
const text = (v: any, label: string) => {
  guard(typeof v === 'string' && v.trim(), label + ' is required.');
  return v.trim();
};
function convert(
  type: string,
  r: Row,
  today: string,
  zone: string | undefined,
  currency: string,
  year?: number,
): [string, Row] {
  let k = aliases[type];
  guard(Object.hasOwn(aliases, type), 'Unsupported section ' + type);
  checkKeys(r, 'id externalId ' + fields[k]);
  const stamp = new Date().toISOString();
  const id = text(
    r.externalId ?? r.id ?? 'import-' + hash(type + JSON.stringify(r)).slice(0, 24),
    'ID',
  );
  guard(id.length <= 90 && !/[.$\x00]/.test(id), 'Invalid external ID.');
  const name = r.name ?? r.title ?? r.topic;
  const category = r.category || 'Personal';
  const date =
    r.date ??
    r.scheduledDate ??
    r.startDate ??
    (year === 2027 && ['activities', 'series', 'journeys', 'todos'].includes(k)
      ? '2027-01-01'
      : today);
  const intensive =
    year === 2027 &&
    ['activities', 'series', 'journeys', 'todos'].includes(k) &&
    (r.study === true || study(category + ' ' + name));
  const start = intensive && date < '2027-02-15' ? '2027-02-15' : date;
  const deadline = r.deadline ?? r.dueDate ?? '';
  const defaults = recordDefaults(k, {}, zone);
  if (bank.has(destinations[k]) && r.currency)
    guard(r.currency === currency, 'Currency differs from your workspace.');
  const { externalId, currency: unused, ...base } = r;
  let item: Row;
  switch (k) {
    case 'goals': {
      const target = r.target ?? r.targetValue;
      const milestones = (r.milestones ?? []).map((m: Row, i: number) => {
        checkKeys(m, 'externalId id title deadline dueDate done completedOn manualDone');
        return {
          id: m.externalId ?? m.id ?? 'step-' + i,
          title: text(m.title, 'Milestone title'),
          deadline: m.deadline ?? m.dueDate ?? '',
          done: m.done ?? false,
          completedOn: m.completedOn ?? '',
          manualDone: m.done ?? false,
        };
      });
      item = {
        ...defaults,
        title: text(r.title, 'Goal title'),
        category,
        description: r.description ?? '',
        startDate: r.startDate ?? today,
        deadline,
        period: r.period,
        priority: r.priority ?? 'medium',
        tracking: r.tracking ?? (milestones.length ? 'milestones' : target ? 'numeric' : 'simple'),
        target,
        current: r.current ?? r.currentValue ?? 0,
        unit: r.unit,
        source: r.source ?? 'manual',
        updatedOn: r.updatedOn ?? today,
        milestones,
        status: r.status === 'not_started' ? 'active' : (r.status ?? 'active'),
        progress: r.progress ?? 0,
        activityId: r.activityId ?? '',
        learningCategory: r.learningCategory ?? '',
        savingsId: r.savingsId ?? '',
      };
      break;
    }
    case 'activities':
      guard(validDate(start), 'Invalid habit start date.');
      item = {
        name: text(name, 'Habit name'),
        category,
        description: r.description ?? '',
        icon: r.icon ?? '🌱',
        color: r.color ?? '#6557cf',
        startDate: start,
        frequency:
          r.weekdays && r.frequency === 'weekly'
            ? 'weekdays'
            : r.frequency === 'custom'
              ? r.weekdays
                ? 'weekdays'
                : 'interval'
              : (r.frequency ?? (r.weekdays ? 'weekdays' : 'daily')),
        weekdays: r.weekdays ?? [],
        periodTarget: r.periodTarget ?? 1,
        quantityTarget: r.quantityTarget ?? 1,
        interval: r.interval ?? 1,
        unit: r.unit ?? '',
        reminder: r.reminderTime ?? r.reminder ?? '',
        archived: false,
        updatedAt: stamp,
        progressType: r.progressType ?? 'binary',
      };
      break;
    case 'series':
    case 'todos': {
      const recurrence = r.recurrence ?? r.frequency;
      if (recurrence && typeof recurrence === 'object')
        checkKeys(recurrence, 'frequency interval weekdays endDate');
      const frequency = typeof recurrence === 'object' ? recurrence.frequency : recurrence;
      const time = r.time ?? r.reminderTime;
      let remindBefore = r.remindBefore;
      if (r.reminderTime || type === 'reminders') {
        guard(time, 'Reminder time required');
        const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
        guard(
          !r.reminderTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(r.reminderTime),
          'Invalid reminder time.',
        );
        remindBefore = r.reminderTime
          ? (minutes(time) - minutes(r.reminderTime) + 1440) % 1440
          : (remindBefore ?? 0);
      }
      guard(
        !r.day || r.day === 'Every day' || days.some((day) => norm(day) === norm(r.day)),
        'Invalid weekday.',
      );
      const schedule = {
        time,
        remindBefore,
        duration: r.durationMinutes ?? r.duration,
        category,
        description: r.description,
        timezone: r.timezone ?? zone,
        activityId: r.activityId,
        study: r.study,
      };
      const common = {
        title: text(
          r.title ?? (r.category && type === 'weeklySchedule' ? r.category : ''),
          'Task title',
        ),
        schedule,
        goalId: r.goalId,
        milestoneId: r.milestoneId,
        syncMilestone: r.syncMilestone,
        createdAt: stamp,
        reminderOnly: type === 'reminders',
      };
      if (frequency || k === 'series' || type === 'dailyActivities' || r.day || r.weekdays) {
        k = 'series';
        const weekdays =
          r.weekdays ??
          recurrence?.weekdays ??
          (r.day && r.day !== 'Every day'
            ? [days.findIndex((d) => norm(d) === norm(r.day))]
            : undefined);
        item = {
          ...common,
          priority: r.priority,
          startDate: start,
          endDate: r.endDate ?? recurrence?.endDate,
          frequency:
            frequency ?? (type === 'dailyActivities' || r.day === 'Every day' ? 'daily' : 'weekly'),
          interval: r.interval ?? recurrence?.interval,
          weekdays,
        };
        checkSeries([{ ...item, id } as any]);
      } else
        item = {
          ...common,
          dueDate: deadline || start,
          scheduledDate: start,
          done: false,
          updatedAt: stamp,
          priority: r.priority ?? 'medium',
        };
      break;
    }
    case 'journeys': {
      guard(
        !r.topics ||
          (Array.isArray(r.topics) && r.topics.every((x: unknown) => typeof x === 'string')),
        'Topics must be a list of strings.',
      );
      item = {
        name: text(name, 'Journey name'),
        objective: [r.objective ?? r.description, r.category, ...(r.topics ?? [])]
          .filter(Boolean)
          .join('\n'),
        startDate: start,
        resource: r.resource ?? '',
        icon: r.icon ?? '📖',
        color: r.color ?? '#6557cf',
      };
      break;
    }
    case 'learning':
      item = {
        ...defaults,
        topic: r.topic ?? r.title ?? '',
        date,
        category: r.category ?? 'Learning',
        minutes: r.minutes ?? r.durationMinutes ?? 0,
        notes: r.notes ?? r.content ?? '',
        description: r.description ?? (type === 'studySessions' ? 'Study session' : ''),
        resources: r.resources ?? '',
        next: r.next ?? '',
        activityId: r.activityId ?? '',
        goalId: r.goalId,
        milestoneId: r.milestoneId,
        tags: r.tags,
        folder: r.folder,
      };
      break;
    case 'accounts':
      item = {
        ...defaults,
        ...base,
        openingBalance:
          r.openingBalance === undefined || /^(0|0[.]0{1,2})$/.test(String(r.openingBalance))
            ? 0
            : money(r.openingBalance),
      };
      break;
    case 'incomeSources':
      item = { icon: 'wallet', color: '#16a77d', ...base };
      break;
    case 'transactions': {
      const kind =
        type === 'transactions'
          ? r.kind
          : type === 'expenses'
            ? 'expense'
            : type === 'transfers'
              ? 'transfer'
              : 'income';
      guard(
        ['income', 'expense', 'transfer'].includes(kind) && (!r.kind || r.kind === kind),
        'Transaction type mismatch.',
      );
      guard(
        validDate(r.date) && r.date <= today,
        'Transactions need an actual date through today.',
      );
      item = {
        ...defaults,
        ...base,
        kind,
        amount: money(r.amount),
        category: text(r.category ?? (kind === 'transfer' ? 'Transfer' : ''), 'Category'),
      };
      break;
    }
    case 'vocabulary':
      item = { ...base, createdOn: today };
      break;
    case 'recurring':
      item = {
        source: '',
        description: '',
        accountId: '',
        active: true,
        ...defaults,
        ...base,
        kind: r.kind ?? 'expense',
        amount: money(r.amount),
        posted: [],
      };
      break;
    case 'budgets':
    case 'targets':
      item = {
        ...defaults,
        ...base,
        source: k === 'targets' ? (r.source ?? '') : undefined,
        amount: money(r.amount),
      };
      break;
    case 'savingsGoals': {
      const amount = r.target ?? r.amount;
      if (amount == null) k = 'savingsPlans';
      item = {
        name: text(name, 'Savings goal'),
        target: amount == null ? undefined : money(amount),
        deadline,
      };
      break;
    }
    case 'jobs':
      for (const entry of r.timeline ?? []) checkKeys(entry, 'id date title note kind status at');
      for (const entry of r.followUps ?? [])
        checkKeys(entry, 'id title date done completedOn completedAt');
      item = { ...defaults, ...base, date: r.applicationDate ?? date };
      delete item.applicationDate;
      break;
    case 'journal':
      item = { ...defaults, ...base, date };
      break;
    case 'productions':
      item = {
        title: text(r.title, 'Title'),
        category: r.category ?? 'Content creation',
        project: type === 'projects' || !!r.project,
        stage: r.stage ?? r.status ?? 'Idea',
        research: r.research ?? '',
        script: r.script ?? '',
        characterPrompt: r.characterPrompt ?? '',
        productPrompt: r.productPrompt ?? '',
        videoPrompt: r.videoPrompt ?? '',
        editing: r.editing ?? '',
        platform: r.platform ?? '',
        publishDate: r.publishDate ?? '',
        views: r.views ?? 0,
        engagements: r.engagements ?? 0,
        transactionIds: r.transactionIds ?? [],
      };
      break;
    case 'captures':
      item = { date, pinned: false, archived: false, createdAt: stamp, updatedAt: stamp, ...base };
      break;
    default:
      item = base;
  }
  return [k, clone({ ...item, id })];
}

export interface Detail {
  module: string;
  label: string;
  status: 'created' | 'updated' | 'skipped' | 'failed';
  message?: string;
}
const formatError = (e: unknown) => (e instanceof Error ? e.message : 'Invalid record');
const protectedFields = new Set([
  'transactions',
  'accounts',
  'contributions',
  'incomeSources',
  'learning',
  'journal',
  'jobs',
  'completions',
  'goalEvents',
  'vocabularyPractice',
  'knowledgeAttempts',
  'autoCredits',
  'learningCredits',
  'preferences',
  'dailyNotes',
]);
function mergeExisting(k: string, old: Row, r: Row, d: AppData, raw?: Row) {
  const has = (...keys: string[]) => !raw || keys.some((key) => Object.hasOwn(raw, key));
  const dated = has('startDate', 'date', 'scheduledDate');

  if (protectedFields.has(k) || typeof old === 'string' || old.done || old.status === 'completed')
    return old;
  const updated = { ...old };
  if (k === 'goals') {
    for (const key of ['deadline', 'startDate', 'priority', 'period'])
      if (r[key] !== undefined && has(key, key === 'deadline' ? 'dueDate' : key))
        updated[key] = r[key];
    for (const m of r.milestones) {
      const prior = old.milestones.find(
        (x: Row) => x.id === m.id || norm(x.title) === norm(m.title),
      );
      if (prior && !prior.done && m.deadline)
        updated.milestones = updated.milestones.map((x: Row) =>
          x === prior ? { ...x, deadline: m.deadline } : x,
        );
      if (!prior && old.tracking === 'milestones' && !old.progress)
        updated.milestones = [...updated.milestones, m];
    }
  } else if (k === 'activities') {
    if (dated && old.startDate !== r.startDate) {
      const earlier = d.completions.some((x) => x.activityId === old.id && x.date < r.startDate);
      if (
        earlier ||
        [
          ...(old.restDays ?? []),
          ...(old.freezes ?? []),
          ...(old.pauses ?? []).map((x: Row) => x.start),
        ].some((x) => x < r.startDate)
      ) {
        const completed = new Set(
          d.completions.filter((x) => x.activityId === old.id).map((x) => x.date),
        );
        updated.restDays = [
          ...new Set([
            ...(old.restDays ?? []),
            ...datesBetween(old.startDate, r.startDate).filter(
              (x) => x < r.startDate && !completed.has(x),
            ),
          ]),
        ];
      } else updated.startDate = r.startDate;
    }
    for (const field of ['frequency', 'weekdays', 'interval', 'periodTarget', 'reminder'])
      if (
        has(
          field,
          field === 'frequency' ? 'weekdays' : field,
          field === 'reminder' ? 'reminderTime' : field,
        )
      )
        updated[field] = r[field];
  } else if (k === 'series') {
    for (const field of [
      'startDate',
      'endDate',
      'frequency',
      'weekdays',
      'interval',
      'title',
      'goalId',
      'milestoneId',
    ])
      if (
        r[field] !== undefined &&
        (has(field) ||
          (field === 'startDate' && dated) ||
          (['weekdays', 'frequency', 'interval', 'endDate'].includes(field) &&
            has('day', 'recurrence')))
      )
        updated[field] = r[field];
    if (r.excluded) updated.excluded = [...new Set([...(old.excluded ?? []), ...r.excluded])];
    updated.schedule = { ...old.schedule, ...r.schedule };
  } else if (k === 'todos') {
    if (dated) updated.scheduledDate = r.scheduledDate;
    if (has('dueDate', 'deadline') || (dated && old.dueDate === old.scheduledDate))
      updated.dueDate = r.dueDate;
    updated.schedule = { ...old.schedule, ...r.schedule };
  } else if (k === 'journeys') {
    if (dated) updated.startDate = r.startDate;
    if (!updated.objective) updated.objective = r.objective;
  } else if (k === 'savingsGoals') {
    updated.target = r.target;
    updated.deadline = r.deadline || old.deadline;
  } else if (k === 'targets' || k === 'budgets') updated.amount = r.amount;
  else if (k === 'productions' && old.stage !== 'Published')
    updated.publishDate = r.publishDate || old.publishDate;
  if (updated.schedule && old.schedule?.category && !has('category'))
    updated.schedule.category = old.schedule.category;
  return updated;
}
const financial = new Set([
  'accounts',
  'transactions',
  'contributions',
  'recurring',
  'budgets',
  'savingsGoals',
  'targets',
]);
export function previewTransfer(input: unknown, original: AppData, selected?: string[]) {
  const p = safe(input);
  guard(p && typeof p === 'object' && !Array.isArray(p), 'Choose a JSON object.');
  const native = p.format === 'streakly-export-v1';
  const d = structuredClone(original);
  const zone = p.timezone ?? d.preferences.timeZone;
  if (zone) new Intl.DateTimeFormat('en', { timeZone: zone });
  const today = todayKey(d.preferences.timeZone),
    currency = d.preferences.currency ?? 'NGN';
  const details: Detail[] = [];
  const enabled = (m: string) => !selected || selected.includes(m);
  const error = (label: string, e: unknown, module = 'File') =>
    details.push({ module, label, status: 'failed', message: formatError(e) });
  const record = (module: string, label: string, status: Detail['status'], message?: string) =>
    details.push({ module, label, status, message });
  const originals = new WeakMap<Row, Row>();
  const pending: Array<[string, any, boolean]> = [];
  const legacy = !!(p.annualGoals && p.quarterlyGoals);
  const source: Row = native ? p.records : p;
  if (native) checkKeys(p, 'format currency records');
  else {
    if (p.schemaVersion !== undefined)
      guard([1, 2].includes(p.schemaVersion), 'Unsupported schemaVersion.');
    if (p.project) guard(p.project === 'Streakly', 'Expected a Streakly plan.');
    if (p.format) guard(p.format === 'streakly-plan-v2', 'Unsupported file format.');
    if (legacy) guard(p.year === 2027, 'Annual and quarterly legacy format requires year 2027.');
  }
  guard(
    source && typeof source === 'object' && !Array.isArray(source),
    'Invalid record collections.',
  );
  const derived = legacy ? legacyPlan(p) : {};
  if (legacy) {
    if (p.constraints)
      checkKeys(
        p.constraints,
        'workSchedule primaryPriority fridayRest learningStartDate careerStartDate',
      );
    for (const goal of derived.goals) pending.push(['goals', clone(goal), false]);
    delete derived.goals;
  }
  // A revised plan may supply its own rows alongside the original goal arrays.
  // An explicit row wins over a generated default for the same ID or name.
  for (const [type, defaults] of Object.entries(derived)) {
    const explicit = Object.entries(source)
      .filter(
        ([key, items]) =>
          key !== 'weeklySchedule' && aliases[key] === aliases[type] && Array.isArray(items),
      )
      .flatMap(([, items]) => items as Row[]);
    derived[type] = (defaults as Row[]).filter((row) => {
      const match = explicit.find(
        (x) =>
          x &&
          ((x.externalId ?? x.id) === row.externalId ||
            (type !== 'recurringTasks' && norm(x.name ?? x.title) === norm(row.name))),
      );
      if (match && type === 'habits') {
        for (const task of derived.recurringTasks)
          if (task.activityId === row.externalId)
            task.activityId = match.externalId ?? match.id ?? row.externalId;
        if (!match.externalId && !match.id) match.externalId = row.externalId;
      }
      return !match;
    });
  }
  const categories = Object.entries(source).concat(Object.entries(derived));
  for (const [type, list] of categories) {
    if (
      !native &&
      ['schemaVersion', 'format', 'year', 'timezone', 'project', 'currency'].includes(type)
    )
      continue;
    if (
      legacy &&
      [
        'annualGoals',
        'quarterlyGoals',
        'weeklySchedule',
        'recurringTargets',
        'constraints',
        'importInstructions',
      ].includes(type)
    )
      continue;
    if (!Object.hasOwn(native ? destinations : aliases, type) || !Array.isArray(list)) {
      error(type, Error('Unsupported section or expected an array.'));
      continue;
    }
    guard(list.length <= 20000, 'Too many rows in ' + type);
    for (const [i, r] of list.entries()) {
      const group = native
        ? destination(type, r)
        : type === 'reminders'
          ? 'Reminders'
          : destinations[aliases[type]];
      try {
        if (!enabled(group) && !['learning', 'studySessions', 'notes', 'studyNotes'].includes(type))
          continue;
        if (bank.has(group) && p.currency && p.currency !== currency)
          throw Error('Workspace currency is ' + currency + '. No conversion performed.');
        if (native) {
          guard(r != null && typeof rowKey(r) === 'string' && !!rowKey(r), 'Missing export key.');
          pending.push([type, r, true]);
        } else {
          const [k, row] = convert(type, r, today, zone, currency, p.year);
          originals.set(row, r);
          pending.push([k, row, false]);
        }
      } catch (e) {
        if (enabled(group)) error(type + ' #' + (i + 1), e, group);
      }
    }
  }
  const mapped = new Map<string, string>();
  const ids = new Set<string>();
  const order = Object.keys(destinations);
  pending.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  if (legacy && enabled('Planner')) {
    const removal = new Set<string>();
    for (const t of d.todos ?? []) {
      const m = /^plan-(2027-\d\d-\d\d)-(.+)$/.exec(t.id);
      if (!m) continue;
      const rule = pending.find(
        ([k, r]) =>
          k === 'series' &&
          norm(r.schedule.category) === m[2] &&
          r.weekdays?.includes(new Date(m[1] + 'T00:00Z').getUTCDay()),
      )?.[1];
      if (!rule) continue;
      if (
        t.done ||
        t.updatedAt !== t.createdAt ||
        t.scheduledDate !== m[1] ||
        t.title !== m[2] + ' · ' + rule.schedule.duration + ' min'
      ) {
        (rule.excluded ??= []).push(m[1]);
        continue;
      }
      removal.add(t.id);
    }
    if (removal.size) {
      d.todos = d.todos!.filter((t) => !removal.has(t.id));
      record(
        'Planner',
        removal.size + ' untouched legacy tasks replaced by recurrence rules',
        'updated',
      );
    }
  }
  for (const [k, r, nativeRow] of pending) {
    const module = destination(k, r);
    if (!enabled(module)) continue;
    const id = rowKey(r),
      label = financial.has(k)
        ? [
            r.date ?? r.month ?? r.startDate,
            r.kind ?? k,
            r.name ?? r.category,
            r.accountId,
            r.toAccountId,
            currency,
            Number(r.amount ?? r.target ?? r.openingBalance) / 100,
          ]
            .filter((x) => x !== undefined)
            .join(' · ')
        : String(r.title || r.name || r.topic || r.company || r.category || id).slice(0, 200);
    try {
      guard(!ids.has(k + '|' + id), 'Duplicate external ID within file.');
      ids.add(k + '|' + id);
      const list = rows(d, k);
      if (
        !nativeRow &&
        k === 'savingsPlans' &&
        d.life!.savingsGoals.some((g) => g.id === id || norm(g.name) === norm(r.name))
      ) {
        record(module, label, 'skipped', 'Already has a savings target');
        continue;
      }
      if (
        !nativeRow &&
        k === 'savingsGoals' &&
        !list.some((x) => x.id === id || norm(x.name) === norm(r.name)) &&
        d.life!.savingsPlans?.some((g) => g.id === id || norm(g.name) === norm(r.name))
      ) {
        d.life!.savingsPlans = d.life!.savingsPlans.filter(
          (g) => g.id !== id && norm(g.name) !== norm(r.name),
        );
        record(module, label, 'updated', 'Converted unpriced plan into a target');
      }
      if (!nativeRow && r.activityId)
        r.activityId = mapped.get('activities|' + r.activityId) ?? r.activityId;
      if (!nativeRow && r.journeyId)
        r.journeyId = mapped.get('journeys|' + r.journeyId) ?? r.journeyId;
      if (!nativeRow && r.sourceId)
        r.sourceId = mapped.get('incomeSources|' + r.sourceId) ?? r.sourceId;
      if (k === 'productions' && Array.isArray(r.transactionIds)) {
        r.transactionIds = r.transactionIds.map(
          (key: string) => mapped.get('transactions|' + key) ?? key,
        );
        guard(
          r.transactionIds.every((id: string) =>
            d.life!.transactions.some((t) => t.id === id && t.kind !== 'transfer'),
          ),
          'Missing content income or expense. Include Finance.',
        );
      }

      if (!nativeRow && r.schedule?.activityId) {
        const link = mapped.get('activities|' + r.schedule.activityId) ?? r.schedule.activityId;
        if (d.activities.some((a) => a.id === link)) r.schedule.activityId = link;
        else if (!enabled('Streaks')) {
          delete r.schedule.activityId;
          record(module, label, 'skipped', 'Streak link omitted because Streaks is excluded.');
        } else throw Error('Unknown linked streak ' + link);
      }
      if (!nativeRow)
        for (const field of ['accountId', 'toAccountId'])
          if (r[field]) r[field] = mapped.get('accounts|' + r[field]) ?? r[field];
      if (!nativeRow && r.goalId) r.goalId = mapped.get('goals|' + r.goalId) ?? r.goalId;
      const key = natural(k, r);
      const existing = list.findIndex((x) => rowKey(x) === id);
      const found =
        existing >= 0 || nativeRow ? existing : list.findIndex((x) => natural(k, x) === key);
      if (existing < 0 && found >= 0)
        guard(
          !list.slice(found + 1).some((x) => natural(k, x) === key),
          'Several records match. Supply the existing ID.',
        );
      if (found >= 0) {
        const old = list[found];
        mapped.set(k + '|' + id, rowKey(old));
        if (
          financial.has(k) &&
          existing >= 0 &&
          protectedFields.has(k) &&
          !nativeRow &&
          natural(k, old) !== key
        )
          throw Error('This ID belongs to a different financial record. Review it manually.');
        if (
          k === 'goals' &&
          existing >= 0 &&
          old.startDate?.slice(0, 4) !== r.startDate?.slice(0, 4) &&
          originals.get(r)?.startDate
        )
          throw Error('Goal ID belongs to another year.');
        const next = nativeRow ? old : mergeExisting(k, old, r, d, originals.get(r));
        if (equal(old, next)) {
          record(module, label, 'skipped', 'Existing record retained');
          continue;
        }
        list[found] = next;
        writeRows(d, k, list);
        record(module, label, 'updated');
        continue;
      }
      if (k === 'preferences')
        guard(
          Object.keys(original.preferences).includes(id) ||
            ['currency', 'timeZone', 'compact', 'remindersEnabled', 'reminderSound'].includes(id),
          'Unsupported preference ' + id,
        );
      if (k === 'dailyNotes') guard(validDate(id), 'Invalid daily note date');
      if (financial.has(k) && k !== 'accounts')
        guard(
          Number.isSafeInteger(r.amount ?? r.target) &&
            (k === 'contributions' || (r.amount ?? r.target) > 0),
          'Expected a positive amount in minor units.',
        );
      if (k === 'transactions')
        guard(validDate(r.date) && r.date <= today, 'Future transactions are plans, not receipts.');
      list.push(r);
      writeRows(d, k, list);
      record(module, label, 'created');
    } catch (e) {
      error(label, e, module);
    }
  }
  if (!details.length) error('File', Error('No supported records in the selected modules.'));
  let data = d;
  try {
    data = prepare(d, original, true);
    const prior = original.life!;
    for (const g of prior.goals) {
      const next = data.life!.goals.find((x) => x.id === g.id);
      guard(next && next.progress >= g.progress, 'Import would reduce progress on ' + g.title);
    }
    for (const c of original.completions)
      guard(
        data.completions.some(
          (x) => x.activityId === c.activityId && x.date === c.date && x.quantity >= c.quantity,
        ),
        'Import would remove streak credit.',
      );
  } catch (e) {
    error('Workspace validation', e);
  }
  return { data, details };
}

export type Change = { section: string; id: string; after: string };
const fingerprint = (row: any) => (row === undefined ? '' : hash(JSON.stringify(row)));
export function changes(before: AppData, after: AppData) {
  const result: Change[] = [];
  for (const section of Object.keys(destinations)) {
    const a = new Map(rows(before, section).map((r) => [rowKey(r), fingerprint(r)]));
    const b = new Map(rows(after, section).map((r) => [rowKey(r), fingerprint(r)]));
    for (const id of new Set([...a.keys(), ...b.keys()]))
      if (a.get(id) !== b.get(id)) result.push({ section, id, after: b.get(id) ?? '' });
  }
  return result;
}
export function rollbackTransfer(current: AppData, before: AppData, delta: Change[]) {
  const restored = structuredClone(current);
  for (const section of new Set(delta.map((c) => c.section))) {
    const items = new Map(rows(restored, section).map((r) => [rowKey(r), r]));
    const old = new Map(rows(before, section).map((r) => [rowKey(r), r]));
    for (const c of delta.filter((c) => c.section === section)) {
      guard(
        fingerprint(items.get(c.id)) === c.after,
        'Rollback blocked: ' + section + ' changed since the import. No records removed.',
      );
      if (old.has(c.id)) items.set(c.id, old.get(c.id));
      else items.delete(c.id);
    }
    writeRows(restored, section, [...items.values()]);
  }
  for (const t of restored.todos ?? [])
    if (t.seriesId)
      guard(
        restored.series?.some((s) => s.id === t.seriesId),
        'An occurrence was modified since this import.',
      );
  for (const item of restored.life!.productions ?? [])
    for (const id of item.transactionIds)
      guard(
        restored.life!.transactions.some((t) => t.id === id),
        'Content still references an imported transaction.',
      );
  const checked = prepare(restored, current, true);
  guard(
    !changes(restored, checked).length,
    'Rollback would affect other records. No changes saved.',
  );
  return restored;
}
