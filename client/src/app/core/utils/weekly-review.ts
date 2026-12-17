import { emptyLife } from '../models/life';
import { AppData, WeeklyReview } from '../models/tracker';
import { addDays, weekStart } from './dates';
import { financeTotals } from './finance';

export const blankReview = (): WeeklyReview => ({
  accomplished: '',
  skill: '',
  wastedTime: '',
  improve: '',
  outsideApplications: 0,
});

export function reviewSummary(data: AppData, date: string, today: string) {
  const start = weekStart(date);
  const end = addDays(start, 6);
  const through = end < today ? end : today;
  const during = (key: string) => key >= start && key <= through;
  const life = data.life ?? emptyLife();
  const finance = financeTotals(life, start, through);
  const spending = new Map<string, number>();
  for (const row of life.transactions) {
    if (row.kind !== 'expense' || !during(row.date)) continue;
    const category = row.category || 'Uncategorised';
    spending.set(category, (spending.get(category) ?? 0) + row.amount);
  }
  return {
    start,
    end,
    through,
    earned: finance.income,
    spent: finance.expenses,
    saved: finance.savedInPeriod,
    topSpending: [...spending].sort((a, b) => b[1] - a[1]).slice(0, 3),
    tasks: (data.todos ?? []).filter(
      (task) => task.done && task.completedOn && during(task.completedOn),
    ).length,
    topics: [
      ...new Set(
        life.learning
          .filter((entry) => during(entry.date))
          .map((entry) => entry.topic)
          .filter(Boolean),
      ),
    ].slice(0, 5),
    applications: life.jobs.filter((job) => job.status !== 'Wishlist' && during(job.date)).length,
  };
}
