import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LifeService } from '../../../core/services/life';
import {
  addDays,
  monthEnd,
  monthShift,
  monthStart,
  prettyDate,
  validDate,
  weekStart,
} from '../../../core/utils/dates';
import { naira } from '../../../core/utils/finance';

interface LifeEvent {
  id: string;
  date: string;
  kind: string;
  title: string;
  detail?: string;
  path: string;
}

@Component({
  selector: 'app-timeline',
  imports: [FormsModule, RouterLink],
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.scss',
})
export class Timeline {
  life = inject(LifeService);
  date = signal(this.life.tracker.today());
  span = signal('day');
  pretty = prettyDate;
  range = computed(() => {
    const date = this.date();
    if (this.span() === 'year')
      return { from: date.slice(0, 4) + '-01-01', through: date.slice(0, 4) + '-12-31' };
    if (this.span() === 'month') return { from: monthStart(date), through: monthEnd(date) };
    if (this.span() === 'week')
      return { from: weekStart(date), through: addDays(weekStart(date), 6) };
    return { from: date, through: date };
  });
  days = computed(() => {
    const data = this.life.tracker.data();
    const life = this.life.data();
    const { from, through } = this.range();
    const activity = new Map(data.activities.map((item) => [item.id, item]));
    const goal = new Map(life.goals.map((item) => [item.id, item]));
    const amount = (value: number) => naira(value, data.preferences.currency);
    const entries: LifeEvent[] = [
      ...(life.captures ?? []).map((row) => ({
        id: 'capture:' + row.id,
        date: row.date,
        kind: 'Capture',
        title: row.text,
        path: '/inbox',
      })),
      ...life.journal.map((row) => ({
        id: 'journal:' + row.id,
        date: row.date,
        kind: 'Journal',
        title: 'Personal reflection',
        detail: (row.content || row.accomplished).replace(/<[^>]*>/g, ' ').slice(0, 160),
        path: '/journal',
      })),
      ...life.transactions.map((row) => ({
        id: 'finance:' + row.id,
        date: row.date,
        kind: 'Finance',
        title: row.description || row.source || row.category,
        detail: amount(row.amount) + ' · ' + row.kind,
        path: '/finance',
      })),
      ...(data.todos ?? []).flatMap((row) =>
        row.done && row.completedOn
          ? [
              {
                id: 'task:' + row.id,
                date: row.completedOn,
                kind: 'Task',
                title: row.title,
                path: '/planner',
              },
            ]
          : [],
      ),
      ...life.learning.map((row) => ({
        id: 'note:' + row.id,
        date: row.date,
        kind: 'Note',
        title: row.topic || 'Untitled note',
        detail: row.category,
        path: '/notes?note=' + encodeURIComponent(row.id),
      })),
      ...(life.knowledgeAttempts ?? []).map((row) => ({
        id: 'quiz:' + row.id,
        date: row.date,
        kind: 'Practice',
        title: row.category || 'Knowledge test',
        detail:
          row.results.filter((result) => result.correct).length +
          ' of ' +
          row.results.length +
          ' correct',
        path: '/learning',
      })),
      ...life.jobs
        .filter((row) => row.status !== 'Wishlist')
        .map((row) => ({
          id: 'job:' + row.id,
          date: row.date,
          kind: 'Career',
          title: row.position,
          detail: row.company,
          path: '/jobs/' + row.id,
        })),
      ...data.completions.flatMap((row) => {
        const habit = activity.get(row.activityId);
        return habit && row.quantity >= habit.quantityTarget
          ? [
              {
                id: 'streak:' + row.activityId + ':' + row.date,
                date: row.date,
                kind: 'Streak',
                title: habit.name,
                path: '/activities/' + habit.id,
              },
            ]
          : [];
      }),
      ...life.goalEvents.flatMap((row) => {
        const target = goal.get(row.goalId);
        return target && (row.to > row.from || row.milestoneId)
          ? [
              {
                id: 'goal:' + row.id,
                date: row.date,
                kind: 'Goal',
                title: target.title,
                detail: row.label || row.to + '% complete',
                path: '/goals/' + target.id,
              },
            ]
          : [];
      }),
    ];
    const groups = new Map<string, LifeEvent[]>();
    entries
      .filter((row) => row.date >= from && row.date <= through)
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((row) => {
        const group = groups.get(row.date) ?? [];
        group.push(row);
        groups.set(row.date, group);
      });
    return [...groups.entries()];
  });
  choose(date: string) {
    if (validDate(date)) this.date.set(date);
  }
  move(by: number) {
    this.choose(
      this.span() === 'year'
        ? monthShift(this.date(), by * 12)
        : this.span() === 'month'
          ? monthShift(this.date(), by)
          : addDays(this.date(), this.span() === 'week' ? by * 7 : by),
    );
  }
}
