import { languageName } from './vocabulary';
import { Activity, AppData } from '../models/tracker';
import { todayKey } from './dates';
import { noteHasContent } from './note-content';
import { isFrozen, isPaused, isRest, isScheduled } from './streaks';
export const automaticOnly = (activity: Activity) =>
  !!activity.automation && !activity.automation.hybrid;

export function reconcileAutomation(data: AppData) {
  const prior = data.autoCredits ?? [];
  for (const c of prior) {
    if (!data.activities.some((a) => a.id === c.activityId)) continue;
    data.completions = data.completions.filter(
      (e) => e.activityId !== c.activityId || e.date !== c.date,
    );
    if (c.baseQuantity > 0)
      data.completions.push({
        activityId: c.activityId,
        date: c.date,
        quantity: c.baseQuantity,
        note: c.baseNote,
      });
  }
  data.autoCredits = [];
  const life = data.life!;
  const today = todayKey(data.preferences.timeZone);
  const key = (value: string) => value.trim().toLowerCase();
  const matches = (actual: string, expected?: string) => !expected || key(actual) === key(expected);
  for (const a of data.activities.filter((a) => a.automation)) {
    if (!['daily', 'weekly'].includes(a.frequency) || a.quantityTarget !== 1)
      throw new Error('Automatic streaks support daily or weekly Yes/No tracking.');
    if (life.learning.some((e) => e.activityId === a.id))
      throw new Error('Unlink manual learning credits before enabling this automatic rule.');
    const rule = a.automation!,
      minimum = rule.minimum ?? 0;
    let events: { id: string; date: string; score: number }[] = [];
    if (rule.trigger === 'learning' || rule.trigger === 'reading')
      events = life.learning
        .filter(
          (e) =>
            noteHasContent(e) &&
            (rule.trigger === 'learning'
              ? matches(e.category, rule.category)
              : [e.category, ...(e.tags ?? [])].some((tag) =>
                  matches(tag, rule.category || 'Reading'),
                )) &&
            matches(e.topic, rule.topic),
        )
        .map((e) => ({ id: e.id, date: e.date, score: e.minutes }));
    if (rule.trigger === 'learning') {
      const words = new Map((life.vocabulary ?? []).map((word) => [word.id, word]));
      for (const item of life.vocabularyPractice ?? []) {
        const word = words.get(item.wordId);
        if (!word || !matches(word.word, rule.topic)) continue;
        const journey = life.journeys?.find((entry) => entry.id === word.journeyId);
        if (
          !matches(journey?.name ?? languageName(word.language), rule.category) &&
          !matches(languageName(word.language), rule.category)
        )
          continue;
        events.push({ id: item.id, date: item.date, score: item.seconds / 60 });
      }
    }
    if (rule.trigger === 'jobs')
      events = life.jobs
        .filter((e) => e.status !== 'Wishlist')
        .map((e) => ({ id: e.id, date: e.date || today, score: 1 }));
    if (rule.trigger === 'expenses')
      events = life.transactions
        .filter((e) => e.kind === 'expense' && matches(e.category, rule.category))
        .map((e) => ({ id: e.id, date: e.date, score: e.amount }));
    if (rule.trigger === 'savings')
      events = life.contributions
        .filter((e) =>
          matches(life.savingsGoals.find((g) => g.id === e.goalId)?.name ?? '', rule.category),
        )
        .map((e) => ({ id: e.id, date: e.date, score: e.amount }));
    if (rule.trigger === 'journal')
      events = life.journal
        .filter((e) =>
          [
            e.content ?? '',
            e.accomplished,
            e.learned,
            e.challenges,
            e.ideas,
            e.improve,
            e.tomorrow,
          ].some((t) => t.trim()),
        )
        .map((e) => ({ id: e.id, date: e.date, score: 1 }));
    if (rule.trigger === 'planning')
      events = (data.todos ?? [])
        .filter((e) => e.done)
        .map((e) => ({ id: e.id, date: e.completedOn || today, score: 1 }));
    const groups = new Map<string, typeof events>();
    for (const e of events) {
      const g = groups.get(e.date) ?? [];
      g.push(e);
      groups.set(e.date, g);
    }
    for (const [date, rows] of groups) {
      if (a.archived && !prior.some((c) => c.activityId === a.id && c.date === date)) continue;
      if (
        rows.reduce((n, e) => n + e.score, 0) <
          (rule.trigger === 'savings' ? Math.max(1, minimum) : minimum) ||
        !isScheduled(a, date) ||
        isPaused(a, date) ||
        isRest(a, date) ||
        isFrozen(a, date)
      )
        continue;
      const base = data.completions.find((e) => e.activityId === a.id && e.date === date);
      data.autoCredits.push({
        activityId: a.id,
        date,
        baseQuantity: base?.quantity ?? 0,
        baseNote: base?.note ?? '',
        sources: rows.map((e) => e.id),
        trigger: rule.trigger,
      });
      data.completions = data.completions.filter((e) => e.activityId !== a.id || e.date !== date);
      data.completions.push({
        activityId: a.id,
        date,
        quantity: Math.max(1, base?.quantity ?? 0),
        note:
          base?.note ||
          'Automatic · ' + rule.trigger + ' · ' + rows.length + ' qualifying record(s)',
      });
    }
  }
}
