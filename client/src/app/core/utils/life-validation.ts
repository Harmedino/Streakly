import { LifeData, stages } from '../models/life';
import { Activity } from '../models/tracker';
import { WORKSPACE_COVERS } from './covers';
import { dateKey, validDate } from './dates';
import {
  assertFinance,
  incomeSourceKey,
  isSourceCredit,
  normalizeIncomeSources,
  paymentSourceId,
} from './finance';
import { normalizeJob, validateJob } from './jobs';
import { noteHasContent } from './note-content';
import { validateWorkflows } from './workflow-validation';
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const text = (v: unknown, max = 1000): v is string => typeof v === 'string' && v.length <= max;
const named = (v: unknown, max = 120) => text(v, max) && v.trim().length > 0;
const amount = (v: unknown, positive = true) =>
  typeof v === 'number' &&
  Number.isSafeInteger(v) &&
  (positive ? v > 0 : true) &&
  Math.abs(v) <= 1e14;
const url = (v: unknown) => text(v, 2000) && (!v || /^https?:\/\/[^\s]+$/i.test(v));
export function validateLife(
  raw: unknown,
  activities: Activity[],
  today = dateKey(),
): asserts raw is LifeData {
  const past = (v: unknown) => validDate(v) && v <= today;
  check(raw && typeof raw === 'object', 'Invalid life-management data.');
  const d = raw as LifeData;
  for (const list of [d.productions, d.savingsPlans]) {
    if (list !== undefined)
      check(
        Array.isArray(list) &&
          list.length <= 5000 &&
          list.every((row) => row && named(row.id, 100)) &&
          new Set(list.map((r) => r.id)).size === list.length,
        'Invalid content or savings plan IDs.',
      );
  }
  for (const plan of d.savingsPlans ?? [])
    check(
      named(plan.name) && (!plan.deadline || validDate(plan.deadline)),
      'Invalid savings plan.',
    );
  for (const item of d.productions ?? [])
    check(
      named(item.title, 200) &&
        named(item.category, 60) &&
        stages.includes(item.stage) &&
        typeof item.project === 'boolean' &&
        text(item.platform, 100) &&
        [item.views, item.engagements].every((v) => Number.isSafeInteger(v) && v >= 0) &&
        [
          item.research,
          item.script,
          item.characterPrompt,
          item.productPrompt,
          item.videoPrompt,
          item.editing,
        ].every((v) => text(v, 30000)) &&
        (item.publishDate === '' || validDate(item.publishDate)) &&
        Array.isArray(item.transactionIds) &&
        item.transactionIds.every((id) => text(id, 100)),
      'Check the content title, production stage, dates and performance counts.',
    );
  for (const key of [
    'accounts',
    'transactions',
    'recurring',
    'budgets',
    'savingsGoals',
    'contributions',
    'learning',
    'jobs',
    'goals',
    'journal',
  ] as const) {
    const list = d[key];
    check(Array.isArray(list) && list.length <= 100000, 'Invalid ' + key + ' records.');
    const ids = new Set<string>();
    for (const row of list) {
      check(
        row && named(row.id, 100) && !ids.has(row.id),
        'Invalid or duplicate ' + key + ' identifier.',
      );
      ids.add(row.id);
    }
  }
  check(
    Array.isArray(d.learningCredits) &&
      d.learningCredits.every(
        (c) =>
          c &&
          text(c.activityId, 100) &&
          validDate(c.date) &&
          Number.isFinite(c.baseQuantity) &&
          c.baseQuantity >= 0 &&
          c.baseQuantity <= 1000000 &&
          text(c.baseNote),
      ),
    'Invalid learning streak credits.',
  );
  for (const key of ['incomeCategories', 'expenseCategories'] as const)
    check(
      Array.isArray(d[key]) &&
        d[key].every((c) => named(c, 60)) &&
        new Set(d[key]).size === d[key].length,
      'Invalid financial categories.',
    );
  for (const a of d.accounts)
    check(
      named(a.name) &&
        ['bank', 'cash', 'savings', 'wallet', 'receivable'].includes(a.type) &&
        (a.type !== 'receivable' || a.openingBalance >= 0) &&
        amount(a.openingBalance, false) &&
        validDate(a.openingDate),
      'Invalid account details.',
    );
  const occurrences = new Set<string>();
  for (const t of d.transactions) {
    check(
      !(t.kind === 'expense' && t.category === 'Savings Transfers'),
      'Savings transfers must be recorded as transfers or allocations, not expenses.',
    );
    if (t.kind === 'income') check(named(t.source), 'Income needs a source.');
    check(
      ['income', 'expense', 'transfer'].includes(t.kind) &&
        amount(t.amount) &&
        (t.estimated === undefined ||
          (t.kind !== 'transfer' && typeof t.estimated === 'boolean')) &&
        past(t.date) &&
        text(t.source, 120) &&
        named(t.category, 60) &&
        text(t.description) &&
        text(t.accountId, 100) &&
        text(t.toAccountId, 100),
      'Invalid transaction.',
    );
    if (t.kind !== 'transfer') check(!t.toAccountId, 'Only transfers have a destination account.');
    if (t.recurringId) {
      const key = t.recurringId + ':' + t.occurrence;
      check(
        d.recurring.some((r) => r.id === t.recurringId) &&
          validDate(t.occurrence) &&
          !occurrences.has(key),
        'Duplicate or invalid recurring transaction.',
      );
      occurrences.add(key);
    }
  }
  for (const r of d.recurring)
    check(
      ['income', 'expense'].includes(r.kind) &&
        !(r.kind === 'expense' && r.category === 'Savings Transfers') &&
        (r.kind !== 'income' || named(r.source)) &&
        amount(r.amount) &&
        validDate(r.startDate) &&
        text(r.source, 120) &&
        named(r.category, 60) &&
        text(r.description) &&
        text(r.accountId, 100) &&
        (!r.accountId ||
          d.accounts.some((a) => a.id === r.accountId && r.startDate >= a.openingDate)) &&
        typeof r.active === 'boolean' &&
        Array.isArray(r.posted) &&
        r.posted.every((p) => past(p) && p >= r.startDate) &&
        new Set(r.posted).size === r.posted.length,
      'Invalid recurring schedule.',
    );
  const budgets = new Set<string>();
  for (const b of d.budgets) {
    const key = b.month + ':' + b.category;
    check(
      /^\d{4}-\d{2}$/.test(b.month) &&
        validDate(b.month + '-01') &&
        text(b.category, 60) &&
        amount(b.amount) &&
        !budgets.has(key),
      'Invalid or duplicate monthly budget.',
    );
    budgets.add(key);
  }
  for (const g of d.savingsGoals)
    check(
      named(g.name) && amount(g.target) && (g.deadline === '' || validDate(g.deadline)),
      'Invalid savings goal.',
    );
  for (const c of d.contributions)
    check(
      amount(c.amount, false) && c.amount !== 0 && past(c.date) && text(c.note),
      'Invalid savings contribution.',
    );
  for (const e of d.learning) {
    const verification = e.verification;
    check(
      verification === undefined ||
        (verification &&
          ['quiz', 'demo'].includes(verification.kind) &&
          text(verification.evidence, 1000) &&
          !!verification.evidence.trim() &&
          typeof verification.completed === 'boolean'),
      'Add a quiz result or practical demo before recording completion.',
    );
    check(text(e.topic, 200), 'The note title must be 200 characters or fewer.');
    check(
      text(e.description, 50000) && text(e.notes, 50000) && noteHasContent(e),
      'Write some note content before saving.',
    );
    check(text(e.category, 60), 'The learning category must be 60 characters or fewer.');
    check(
      Number.isInteger(e.minutes) && e.minutes >= 0 && e.minutes <= 1440,
      'Time spent must be a whole number from 0 to 1440 minutes.',
    );
    check(past(e.date), 'Choose today or an earlier learning date.');
    check(
      text(e.resources, 4000) &&
        e.resources
          .split(/\s+/)
          .filter(Boolean)
          .every((link) => url(link)),
      'Related links must start with http:// or https://. Leave them empty if not needed.',
    );
    check(text(e.next, 1000), 'Next steps must be 1,000 characters or fewer.');
    check(
      text(e.activityId, 100) &&
        (!e.activityId || activities.some((a) => a.id === e.activityId && e.date >= a.startDate)),
      'The linked streak no longer exists or starts after this note. Unlink it or choose another streak.',
    );
    check(
      e.tags === undefined ||
        (Array.isArray(e.tags) && e.tags.length <= 30 && e.tags.every((t) => named(t, 40))),
      'Use up to 30 tags of 40 characters each.',
    );
    check(e.favorite === undefined || typeof e.favorite === 'boolean', 'Invalid note favorite.');
    check(
      e.folder === undefined || text(e.folder, 60),
      'The note folder must be at most 60 characters.',
    );
    check(e.pinned === undefined || typeof e.pinned === 'boolean', 'Invalid note pin.');
    for (const stamp of [e.createdAt, e.updatedAt])
      check(
        stamp === undefined || (text(stamp, 50) && Number.isFinite(Date.parse(stamp))),
        'Invalid note timestamp.',
      );
  }
  const credits = new Set<string>();
  for (const c of d.learningCredits) {
    const key = c.activityId + ':' + c.date;
    check(
      activities.some((a) => a.id === c.activityId) &&
        !credits.has(key) &&
        d.learning.some((e) => e.activityId === c.activityId && e.date === c.date),
      'Invalid or duplicate learning credit.',
    );
    credits.add(key);
  }
  d.jobs = d.jobs.map((job) => {
    const normalized = normalizeJob(job, today);
    validateJob(normalized, today);
    return normalized;
  });
  for (const g of d.goals) {
    check(
      named(g.title, 200) &&
        text(g.description, 5000) &&
        named(g.category, 60) &&
        validDate(g.startDate) &&
        (g.deadline === '' || (validDate(g.deadline) && g.deadline >= g.startDate)) &&
        ['low', 'medium', 'high'].includes(g.priority) &&
        Number.isFinite(g.progress) &&
        g.progress >= 0 &&
        g.progress <= 100 &&
        ['active', 'completed', 'paused'].includes(g.status) &&
        Array.isArray(g.milestones) &&
        text(g.activityId, 100) &&
        (!g.activityId || activities.some((a) => a.id === g.activityId)) &&
        text(g.savingsId, 100) &&
        (!g.savingsId || d.savingsGoals.some((s) => s.id === g.savingsId)) &&
        text(g.learningCategory, 60) &&
        past(g.updatedOn),
      'Invalid personal goal.',
    );
    const ids = new Set<string>();
    for (const m of g.milestones) {
      check(
        m &&
          named(m.id, 100) &&
          !ids.has(m.id) &&
          named(m.title, 200) &&
          typeof m.done === 'boolean' &&
          (m.done ? past(m.completedOn) : m.completedOn === ''),
        'Invalid milestone.',
      );
      ids.add(m.id);
    }
  }
  const journals = new Set<string>();
  for (const j of d.journal) {
    check(
      past(j.date) &&
        !journals.has(j.date) &&
        [j.accomplished, j.learned, j.challenges, j.ideas, j.improve, j.tomorrow].every((v) =>
          text(v, 5000),
        ) &&
        (j.mood === null || (Number.isInteger(j.mood) && j.mood >= 1 && j.mood <= 5)),
      'Invalid or duplicate journal day.',
    );
    check(
      (j.title === undefined || text(j.title, 120)) &&
        (j.tags === undefined ||
          (Array.isArray(j.tags) &&
            j.tags.length <= 20 &&
            j.tags.every((tag) => named(tag, 40)))) &&
        (j.favorite === undefined || typeof j.favorite === 'boolean') &&
        (j.format === undefined || j.format === 'html') &&
        (j.voiceId === undefined || (text(j.voiceId, 24) && /^[0-9a-f]{24}$/i.test(j.voiceId))),
      'Review the journal title, tags or voice recording.',
    );
    journals.add(j.date);
  }
  check(
    Array.isArray(d.goalEvents) &&
      d.goalEvents.every(
        (e) =>
          e &&
          named(e.id, 100) &&
          d.goals.some((g) => g.id === e.goalId) &&
          past(e.date) &&
          Number.isFinite(e.from) &&
          e.from >= 0 &&
          e.from <= 100 &&
          Number.isFinite(e.to) &&
          e.to >= 0 &&
          e.to <= 100,
      ),
    'Invalid goal progress history.',
  );
  check(
    new Set(d.goalEvents.map((e) => e.id)).size === d.goalEvents.length,
    'Duplicate goal progress event.',
  );
  for (const e of d.learning) {
    if (e.activityId)
      check(
        d.learningCredits.some((c) => c.activityId === e.activityId && c.date === e.date),
        'Linked learning is missing its streak credit.',
      );
  }
  check(
    d.targets === undefined || (Array.isArray(d.targets) && d.targets.length <= 10000),
    'Targets must be a list of at most 10,000 records.',
  );
  const targets = new Set<string>();
  const targetPeriods = new Set<string>();
  for (const t of d.targets ?? []) {
    check(
      named(t.id, 100) &&
        !targets.has(t.id) &&
        validDate(t.month + '-01') &&
        ['income', 'expense', 'savings'].includes(t.kind) &&
        amount(t.amount) &&
        text(t.source, 120),
      'A target needs a valid month, type and positive amount.',
    );
    const key = t.month + ':' + t.kind + ':' + t.source;
    check(
      !targetPeriods.has(key),
      'A target already exists for this month, type and source. Edit that target instead.',
    );
    targetPeriods.add(key);
    targets.add(t.id);
  }
  check(
    d.incomeSources === undefined ||
      (Array.isArray(d.incomeSources) && d.incomeSources.length <= 100000),
    'Invalid income sources.',
  );
  const sourceIds = new Set<string>();
  const sourceNames = new Set<string>();
  for (const source of d.incomeSources ?? []) {
    check(
      source &&
        named(source.id, 100) &&
        named(source.name) &&
        /^#[0-9a-f]{6}$/i.test(source.color) &&
        ['wallet', 'briefcase', 'chart', 'target', 'book', 'leaf'].includes(source.icon),
      'Review the income source name, icon and color.',
    );
    const key = incomeSourceKey(source.name);
    check(
      !sourceIds.has(source.id) && !sourceNames.has(key),
      'An income source already uses that name or identifier.',
    );
    sourceIds.add(source.id);
    sourceNames.add(key);
  }
  normalizeIncomeSources(d);
  const allocations = new Map<string, number>();
  const payments = new Map(d.transactions.filter(isSourceCredit).map((row) => [row.id, row]));
  for (const row of [...d.transactions, ...d.contributions]) {
    const parts = row.funding ?? [];
    check(Array.isArray(parts) && parts.length <= 50, 'Use up to 50 funding splits.');
    const isTransaction = 'kind' in row;
    if (isTransaction) {
      if (row.sourceTransferToId)
        check(
          row.kind === 'transfer' &&
            sourceIds.has(row.sourceTransferToId) &&
            !row.accountId &&
            !row.toAccountId &&
            parts.length > 0,
          'Choose a destination income source for the transfer.',
        );
      if (row.betting !== undefined)
        check(
          (row.kind === 'income' && ['win', 'refund'].includes(row.betting)) ||
            (row.kind === 'expense' && ['stake', 'lost'].includes(row.betting)) ||
            (!!row.sourceTransferToId && row.betting === 'withdrawal'),
          'Choose a valid betting activity.',
        );
    }
    check(
      !parts.length || !isTransaction || row.kind === 'expense' || !!row.sourceTransferToId,
      'Only expenses or savings contributions can be funded by income.',
    );
    let allocated = 0;
    const refs = new Set<string>();
    for (const p of parts) {
      const income = payments.get(p.incomeId);
      check(
        income &&
          income.id !== row.id &&
          income.date <= row.date &&
          (!isTransaction ||
            !row.sourceTransferToId ||
            paymentSourceId(income, d.incomeSources!) !== row.sourceTransferToId) &&
          amount(p.amount, false) &&
          p.amount !== 0 &&
          Math.sign(p.amount) === Math.sign(row.amount) &&
          !refs.has(p.incomeId),
        'Choose a distinct, earlier income payment and a valid funding amount.',
      );
      refs.add(p.incomeId);
      allocated += Math.abs(p.amount);
      allocations.set(p.incomeId, (allocations.get(p.incomeId) ?? 0) + p.amount);
    }
    if (isTransaction && row.sourceTransferToId)
      check(allocated === row.amount, 'Fund the full source transfer.');
    check(allocated <= Math.abs(row.amount), 'Funding splits cannot exceed the recorded amount.');
  }
  for (const [id, total] of allocations)
    check(
      total >= 0 && total <= payments.get(id)!.amount,
      'Income funding cannot be spent or saved twice. Release or adjust linked allocations first.',
    );
  if (d.journeys !== undefined) {
    check(Array.isArray(d.journeys) && d.journeys.length <= 1000, 'Invalid learning journeys.');
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const journey of d.journeys) {
      check(
        journey &&
          (journey.startDate === undefined || validDate(journey.startDate)) &&
          named(journey.id, 100) &&
          !ids.has(journey.id) &&
          named(journey.name, 60) &&
          !names.has(journey.name.trim().toLowerCase()) &&
          text(journey.objective, 2000) &&
          url(journey.resource) &&
          /^#[0-9a-f]{6}$/i.test(journey.color) &&
          named(journey.icon, 12),
        'Review the learning journey details.',
      );
      ids.add(journey.id);
      names.add(journey.name.trim().toLowerCase());
    }
  }
  if (d.knowledgeAttempts !== undefined) {
    check(
      Array.isArray(d.knowledgeAttempts) && d.knowledgeAttempts.length <= 10000,
      'Invalid knowledge history.',
    );
    const ids = new Set<string>();
    for (const attempt of d.knowledgeAttempts) {
      check(
        attempt &&
          named(attempt.id, 100) &&
          !ids.has(attempt.id) &&
          text(attempt.category, 60) &&
          past(attempt.date) &&
          Array.isArray(attempt.results) &&
          attempt.results.length > 0 &&
          attempt.results.length <= 20 &&
          attempt.results.every(
            (r) =>
              r && named(r.noteId, 100) && named(r.topic, 200) && typeof r.correct === 'boolean',
          ),
        'Invalid knowledge test results.',
      );
      ids.add(attempt.id);
    }
  }
  const transfers = new Map(
    d.transactions
      .filter((row) => !!row.sourceTransferToId)
      .map((row) => [
        row.id,
        (row.funding ?? [])
          .map((part) => part.incomeId)
          .filter((id) => payments.get(id)?.sourceTransferToId),
      ]),
  );
  const ready = [...transfers].filter(([, deps]) => !deps.length).map(([id]) => id);
  const dependents = new Map<string, string[]>();
  const remaining = new Map<string, number>();
  for (const [id, deps] of transfers) {
    remaining.set(id, deps.length);
    for (const dep of deps) {
      const list = dependents.get(dep) ?? [];
      list.push(id);
      dependents.set(dep, list);
    }
  }
  for (let index = 0; index < ready.length; index++) {
    for (const dependent of dependents.get(ready[index]) ?? []) {
      const count = remaining.get(dependent)! - 1;
      remaining.set(dependent, count);
      if (!count) ready.push(dependent);
    }
  }
  check(
    ready.length === transfers.size,
    'Transfers must be funded by earlier receipts or transfers.',
  );
  if (d.captures !== undefined) {
    check(Array.isArray(d.captures) && d.captures.length <= 20000, 'Invalid inbox entries.');
    const captureIds = new Set<string>();
    for (const capture of d.captures) {
      check(
        capture &&
          named(capture.id, 100) &&
          !captureIds.has(capture.id) &&
          named(capture.text, 5000) &&
          past(capture.date) &&
          [capture.createdAt, capture.updatedAt].every(
            (stamp) => text(stamp, 50) && Number.isFinite(Date.parse(stamp)),
          ) &&
          typeof capture.pinned === 'boolean' &&
          typeof capture.archived === 'boolean' &&
          (capture.convertedTo === undefined ||
            (capture.archived &&
              ['task', 'note', 'learning', 'goal', 'journal'].includes(capture.convertedTo))),
        'Review the inbox entry.',
      );
      captureIds.add(capture.id);
    }
  }
  for (const entry of [...d.goals, ...d.journal, ...(d.journeys ?? [])])
    check(
      entry.cover === undefined || WORKSPACE_COVERS.some((cover) => cover.value === entry.cover),
      'Choose a valid cover illustration.',
    );
  const vocabularyIds = new Set<string>();
  const uniqueWords = new Set<string>();
  check(
    d.vocabulary === undefined || (Array.isArray(d.vocabulary) && d.vocabulary.length <= 5000),
    'Invalid vocabulary library.',
  );
  for (const word of d.vocabulary ?? []) {
    check(
      word &&
        named(word.id, 100) &&
        !vocabularyIds.has(word.id) &&
        named(word.word, 120) &&
        named(word.language, 35) &&
        /^[a-z]{2,8}(-[a-z0-9]{2,8})*$/i.test(word.language) &&
        named(word.meaning, 500) &&
        past(word.createdOn) &&
        [word.pronunciation, word.transliteration].every(
          (value) => value === undefined || text(value, 200),
        ) &&
        [word.example, word.notes].every((value) => value === undefined || text(value, 1000)) &&
        (word.difficulty === undefined || ['easy', 'medium', 'hard'].includes(word.difficulty)) &&
        (word.journeyId === undefined ||
          (text(word.journeyId, 100) &&
            (!word.journeyId || d.journeys?.some((journey) => journey.id === word.journeyId)))),
      'Review the vocabulary word, language and meaning.',
    );
    const key =
      word.language.toLowerCase() + ':' + word.word.normalize('NFKC').trim().toLowerCase();
    check(!uniqueWords.has(key), 'This word already exists in this language.');
    uniqueWords.add(key);
    vocabularyIds.add(word.id);
  }
  const practiceIds = new Set<string>();
  check(
    d.vocabularyPractice === undefined ||
      (Array.isArray(d.vocabularyPractice) && d.vocabularyPractice.length <= 20000),
    'Invalid vocabulary practice.',
  );
  for (const item of d.vocabularyPractice ?? []) {
    check(
      item &&
        named(item.id, 100) &&
        !practiceIds.has(item.id) &&
        vocabularyIds.has(item.wordId) &&
        past(item.date) &&
        typeof item.correct === 'boolean' &&
        Number.isInteger(item.seconds) &&
        item.seconds >= 0 &&
        item.seconds <= 1800 &&
        [
          'flashcards',
          'meaning',
          'spelling',
          'listening',
          'speaking',
          'translation',
          'sentence',
          'revision',
        ].includes(item.mode),
      'Review the vocabulary practice result.',
    );
    practiceIds.add(item.id);
  }
  validateWorkflows(d, today);
  assertFinance(d);
}
