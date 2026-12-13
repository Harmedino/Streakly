import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Account,
  Budget,
  Goal,
  JobApplication,
  JournalEntry,
  LearningEntry,
  LifeData,
  RecurringTransaction,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  emptyLife,
} from '../models/life';
import { AppData } from '../models/tracker';
import { dueRecurring, incomeSourceKey } from '../utils/finance';
import { syncLearning } from '../utils/learning';
import { TrackerService } from './tracker';
export function upsert<T extends { id: string }>(rows: T[], value: T) {
  const index = rows.findIndex((r) => r.id === value.id);
  if (index < 0) rows.push(value);
  else rows[index] = value;
}
export { goalPercent as goalProgress } from '../utils/workflows';
@Injectable({ providedIn: 'root' })
export class LifeService {
  readonly tracker = inject(TrackerService);
  readonly data = computed(() => this.tracker.data().life ?? emptyLife());
  readonly error = signal('');
  commit(
    change: (life: LifeData, data: AppData) => void,
    message = 'Saved. A little more clarity.',
  ): boolean {
    this.error.set('');
    try {
      const saved = this.tracker.update((d) => {
        d.life ??= emptyLife();
        change(d.life, d);
      });
      if (saved) this.tracker.notify(message);
      else
        this.error.set(
          this.tracker.api.error() ||
            this.tracker.storage.error() ||
            'Your data changed in another tab. Please retry.',
        );
      return saved;
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'This record could not be saved.');
      return false;
    }
  }
  saveAccount(a: Account) {
    return this.commit((l) => upsert(l.accounts, a));
  }
  saveTransaction(t: Transaction) {
    return this.commit((l) => {
      if (t.kind === 'expense' && t.category === 'Savings Transfers')
        throw new Error(
          'Use an account transfer or savings contribution. Savings transfers are not spending.',
        );
      if (t.kind === 'income') {
        const source = l.transactions.find(
          (record) =>
            record.kind === 'income' &&
            incomeSourceKey(record.source) === incomeSourceKey(t.source),
        );
        if (source) t = { ...t, source: source.source.trim() };
      }
      upsert(l.transactions, t);
      const categories = t.kind === 'income' ? l.incomeCategories : l.expenseCategories;
      if (t.kind !== 'transfer' && !categories.includes(t.category)) categories.push(t.category);
    });
  }
  saveRecurring(r: RecurringTransaction) {
    return this.commit((l) => {
      upsert(l.recurring, r);
      const categories = r.kind === 'income' ? l.incomeCategories : l.expenseCategories;
      if (!categories.includes(r.category)) categories.push(r.category);
    });
  }
  postRecurring() {
    return this.commit((l) => {
      for (const rule of l.recurring)
        for (const occurrence of dueRecurring(rule)) {
          if (
            l.transactions.some((t) => t.recurringId === rule.id && t.occurrence === occurrence)
          ) {
            if (!rule.posted.includes(occurrence)) rule.posted.push(occurrence);
            continue;
          }
          l.transactions.push({
            id: crypto.randomUUID(),
            kind: rule.kind,
            amount: rule.amount,
            date: occurrence,
            source: rule.source,
            category: rule.category,
            description: rule.description,
            accountId: rule.accountId,
            toAccountId: '',
            recurringId: rule.id,
            occurrence,
          });
          rule.posted.push(occurrence);
        }
    }, 'Due recurring records saved once. Review them in transaction history.');
  }
  saveBudget(b: Budget) {
    return this.commit((l) => {
      const existing = l.budgets.find(
        (x) => x.month === b.month && x.category === b.category && x.id !== b.id,
      );
      if (existing)
        throw new Error(
          'A budget already exists for this month and category. Edit that budget instead.',
        );
      upsert(l.budgets, b);
    });
  }
  saveSavings(g: SavingsGoal) {
    return this.commit((l) => {
      upsert(l.savingsGoals, g);
      l.savingsPlans = l.savingsPlans?.filter((x) => x.id !== g.id);
    });
  }
  contribute(c: SavingsContribution) {
    return this.commit(
      (l) => upsert(l.contributions, c),
      'Savings allocation updated. No income or expense was created.',
    );
  }
  saveLearning(e: LearningEntry) {
    return this.commit((l, d) => {
      const old = l.learning.find((x) => x.id === e.id);
      const pairs = [{ activityId: e.activityId, date: e.date }];
      if (old) pairs.push({ activityId: old.activityId, date: old.date });
      upsert(l.learning, e);
      syncLearning(d, pairs);
    });
  }
  saveJob(j: JobApplication) {
    return this.commit((l) => upsert(l.jobs, j));
  }
  saveGoal(g: Goal) {
    return this.commit((l) => upsert(l.goals, g));
  }
  toggleMilestone(g: Goal, id: string) {
    const next = structuredClone(g),
      m = next.milestones.find((m) => m.id === id)!;
    m.done = !m.done;
    m.manualDone = m.done;
    m.completedOn = m.done ? this.tracker.today() : '';
    return this.saveGoal(next);
  }
  saveJournal(j: JournalEntry) {
    return this.commit((l) => {
      const existing = l.journal.find((e) => e.date === j.date && e.id !== j.id);
      if (existing) throw new Error('This date already has a reflection. Edit that entry.');
      upsert(l.journal, j);
    });
  }
  remove(
    section:
      | 'accounts'
      | 'transactions'
      | 'recurring'
      | 'budgets'
      | 'savingsGoals'
      | 'contributions'
      | 'learning'
      | 'jobs'
      | 'goals'
      | 'journal',
    id: string,
  ) {
    return this.commit((l, d) => {
      if (
        section === 'accounts' &&
        (l.transactions.some((t) => t.accountId === id || t.toAccountId === id) ||
          l.contributions.some((c) => c.accountId === id) ||
          l.recurring.some((r) => r.accountId === id))
      )
        throw new Error(
          'This account has history. Remove or reassign its transactions, savings and recurring schedules first.',
        );
      if (section === 'savingsGoals' && l.contributions.some((c) => c.goalId === id))
        throw new Error(
          'This goal has contribution history. Keep the goal or remove its contributions first.',
        );
      if (section === 'recurring' && l.transactions.some((t) => t.recurringId === id))
        throw new Error('This schedule has posted history. Pause it instead of deleting it.');
      const old = section === 'learning' ? l.learning.find((e) => e.id === id) : null;
      (l[section] as { id: string }[]) = (l[section] as { id: string }[]).filter(
        (e) => e.id !== id,
      );
      if (old) syncLearning(d, [{ activityId: old.activityId, date: old.date }]);
      if (section === 'goals') l.goalEvents = l.goalEvents.filter((e) => e.goalId !== id);
      if (section === 'savingsGoals')
        for (const g of l.goals) if (g.savingsId === id) g.savingsId = '';
    }, 'Record removed.');
  }
}
