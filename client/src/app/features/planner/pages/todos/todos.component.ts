import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Todo } from '../../../../core/models/tracker';
import { TrackerService } from '../../../../core/services/tracker';
import {
  addDays,
  monthEnd,
  monthStart,
  prettyDate,
  validDate,
  weekStart,
} from '../../../../core/utils/dates';
import { dailyReport } from '../../../../core/utils/daily-report';
import { ConfirmDialog } from '../../../../shared/components/dialog/index';
import { Icon } from '../../../../shared/components/icon/icon.component';
import { EmptyState, Progress } from '../../../../shared/components/ui/index';
@Component({
  selector: 'app-todos',
  imports: [FormsModule, RouterLink, Icon, EmptyState, Progress, ConfirmDialog],
  templateUrl: './todos.component.html',
  styleUrl: './todos.component.scss',
})
export class Todos {
  tracker = inject(TrackerService);
  route = inject(ActivatedRoute);
  goalId = this.route.snapshot.queryParamMap.get('goal') ?? '';
  milestoneId = this.route.snapshot.queryParamMap.get('milestone') ?? '';
  syncMilestone = false;
  editGoalId = '';
  editMilestoneId = '';
  editSyncMilestone = false;
  title = '';
  dueDate = '';
  scheduledDate = this.tracker.today();
  repeat: Todo['repeat'] = '';
  editRepeat: Todo['repeat'] = '';
  priority: 'low' | 'medium' | 'high' = 'medium';
  scope = signal('all');
  view = signal<'tasks' | 'today' | 'week' | 'calendar' | 'timeline'>('tasks');
  day = computed(() =>
    dailyReport(this.tracker.data(), this.tracker.today(), this.tracker.today()),
  );
  tomorrowDate = computed(() => addDays(this.tracker.today(), 1));
  priorities = computed(() =>
    this.todayTasks().filter((task) => !task.done && task.priority === 'high'),
  );
  myDayItems = computed(() =>
    [...this.day().attention, ...this.day().completed].filter((item) => !item.taskId).slice(0, 10),
  );
  week = computed(() => {
    const today = this.tracker.today();
    const start = this.view() === 'calendar' ? weekStart(monthStart(today)) : weekStart(today);
    const end = this.view() === 'calendar' ? weekStart(monthEnd(today)) : start;
    const days = [];
    for (let date = start; date <= addDays(end, 6); date = addDays(date, 1)) {
      days.push({
        date,
        tasks: this.tasks().filter((t) => (t.scheduledDate || t.dueDate) === date),
      });
    }
    return days;
  });
  timeline = computed(() =>
    this.tasks()
      .filter((t) => t.scheduledDate || t.dueDate)
      .sort((a, b) => (a.scheduledDate || a.dueDate).localeCompare(b.scheduledDate || b.dueDate)),
  );
  chooseView(view: 'tasks' | 'today' | 'week' | 'calendar' | 'timeline') {
    this.view.set(view);
    this.scope.set(view === 'today' ? 'today' : 'all');
  }
  editScheduledDate = '';
  editPriority: 'low' | 'medium' | 'high' = 'medium';
  todayTasks = computed(() =>
    this.tasks().filter((t) => (t.scheduledDate || t.dueDate) === this.tracker.today()),
  );
  dailyProgress = computed(() =>
    this.todayTasks().length
      ? Math.round(
          (this.todayTasks().filter((t) => t.done).length / this.todayTasks().length) * 100,
        )
      : 0,
  );
  error = '';
  filter = signal<'all' | 'pending' | 'done'>('pending');
  editing = signal<Todo | null>(null);
  editTitle = '';
  editDueDate = '';
  editError = '';
  deleting = signal<Todo | null>(null);
  clearing = signal(false);
  pretty = prettyDate;
  isDoneTask = (t: Todo) => t.done;
  tasks = computed(() => this.tracker.data().todos ?? []);
  done = computed(() => this.tasks().filter((t) => t.done).length);
  remaining = computed(() => this.tasks().length - this.done());
  progress = computed(() =>
    this.tasks().length ? Math.round((this.done() / this.tasks().length) * 100) : 0,
  );
  list = computed(() =>
    this.tasks()
      .filter(
        (t) =>
          (this.filter() === 'all' || (this.filter() === 'done') === t.done) &&
          (this.scope() === 'all' ||
            (this.scope() === 'today' && (t.scheduledDate || t.dueDate) === this.tracker.today()) ||
            (this.scope() === 'unscheduled' && !t.scheduledDate && !t.dueDate) ||
            (this.scope() === 'upcoming' &&
              (t.scheduledDate || t.dueDate) > this.tracker.today()) ||
            (this.scope() === 'overdue' &&
              !t.done &&
              !!(t.dueDate || t.scheduledDate) &&
              (t.dueDate || t.scheduledDate!) < this.tracker.today())),
      )
      .slice()
      .sort(
        (a, b) =>
          Number(a.done) - Number(b.done) ||
          { high: 0, medium: 1, low: 2 }[a.priority ?? 'medium'] -
            { high: 0, medium: 1, low: 2 }[b.priority ?? 'medium'] ||
          (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
          b.createdAt.localeCompare(a.createdAt),
      ),
  );
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      if (params.get('action') === 'task')
        setTimeout(() => document.getElementById('task-capture')?.focus());
    });
  }
  async add() {
    this.error = '';
    if (!this.title.trim()) {
      this.error = 'Give your task a name.';
      return;
    }
    if (this.dueDate && !validDate(this.dueDate)) {
      this.error = 'Choose a valid due date.';
      return;
    }
    if (
      this.tracker.addTodo(
        this.title,
        this.dueDate,
        this.scheduledDate,
        this.priority,
        this.goalId,
        this.milestoneId,
        this.syncMilestone,
        this.repeat,
      ) &&
      (await this.tracker.settled())
    ) {
      this.title = '';
      this.dueDate = '';
      this.repeat = '';
      this.filter.set('pending');
    }
  }
  edit(todo: Todo) {
    this.editing.set(structuredClone(todo));
    this.editTitle = todo.title;
    this.editDueDate = todo.dueDate;
    this.editRepeat = todo.repeat ?? '';
    this.editScheduledDate = todo.scheduledDate ?? '';
    this.editPriority = todo.priority ?? 'medium';
    this.editGoalId = todo.goalId ?? '';
    this.editMilestoneId = todo.milestoneId ?? '';
    this.editSyncMilestone = todo.syncMilestone ?? false;
    this.editError = '';
  }
  async save() {
    if (!this.editTitle.trim() || (this.editDueDate && !validDate(this.editDueDate))) {
      this.editError = 'Add a task name and a valid optional due date.';
      return;
    }
    if (
      this.tracker.editTodo(
        this.editing()!,
        this.editTitle,
        this.editDueDate,
        this.editScheduledDate,
        this.editPriority,
        this.editGoalId,
        this.editMilestoneId,
        this.editSyncMilestone,
        this.editRepeat,
      ) &&
      (await this.tracker.settled())
    )
      this.editing.set(null);
    else
      this.editError =
        this.tracker.api.error() ||
        this.tracker.storage.error() ||
        'This task changed. Cancel and reopen it to use the latest version.';
  }
  goals() {
    return this.tracker.data().life!.goals;
  }
  milestones(id: string) {
    return this.goals().find((g) => g.id === id)?.milestones ?? [];
  }
  goalTitle(id: string) {
    return this.goals().find((g) => g.id === id)?.title;
  }
  async tomorrow(task: Todo) {
    const date = addDays(this.tracker.today(), 1);
    if (!(
      this.tracker.editTodo(
        task,
        task.title,
        task.dueDate && task.dueDate < date ? date : task.dueDate,
        date,
      ) && (await this.tracker.settled())
    ))
      this.error = this.tracker.api.error() || 'Could not reschedule this task.';
  }
  async remove() {
    if (this.tracker.deleteTodo(this.deleting()!.id) && (await this.tracker.settled()))
      this.deleting.set(null);
  }
  async clear() {
    if (this.tracker.clearCompletedTodos() && (await this.tracker.settled()))
      this.clearing.set(false);
  }
}
