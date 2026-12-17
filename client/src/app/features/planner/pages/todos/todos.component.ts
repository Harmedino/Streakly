import { planned } from '../../../../core/utils/series';
import { VoiceRecorder } from '../../../../shared/components/voice-recorder/voice-recorder.component';
import { NgTemplateOutlet } from '@angular/common';
import { Component, afterNextRender, computed, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Todo, TodoSchedule } from '../../../../core/models/tracker';
import { ReminderService } from '../../../../core/services/reminders';
import { taskClock, zonedTaskStart } from '../../../../core/utils/task-time';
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
  imports: [
    VoiceRecorder,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    Icon,
    EmptyState,
    Progress,
    ConfirmDialog,
  ],
  templateUrl: './todos.component.html',
  styleUrl: './todos.component.scss',
})
export class Todos {
  tracker = inject(TrackerService);
  reminders = inject(ReminderService);
  details: TodoSchedule & { customLead?: number } = {};
  editDetails: TodoSchedule & { customLead?: number } = {};
  reminderChoices = [
    { value: 0, label: 'At start' },
    ...[5, 10, 15, 30, 60].map((value) => ({ value, label: value + ' minutes before' })),
  ];
  clock(task: Todo) {
    return taskClock(task, this.tracker.data().preferences.timeZone);
  }
  route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  readonly reminderTaskId = signal('');
  goalId = this.route.snapshot.queryParamMap.get('goal') ?? '';
  milestoneId = this.route.snapshot.queryParamMap.get('milestone') ?? '';
  syncMilestone = false;
  editGoalId = '';
  editMilestoneId = '';
  editSyncMilestone = false;
  title = '';
  dueDate = '';
  scheduledDate = this.tracker.today();
  repeat: '' | 'daily' | 'weekly' | 'monthly' | 'custom' = '';
  interval = 1;
  weekdays: number[] = [];
  days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  editRepeat: Todo['repeat'] = '';
  priority: 'low' | 'medium' | 'high' = 'medium';
  scope = signal(window.matchMedia('(max-width: 700px)').matches ? 'nearby' : 'all');
  view = signal<'tasks' | 'today' | 'tomorrow' | 'week' | 'calendar' | 'timeline'>('tasks');
  day = computed(() =>
    dailyReport(this.tracker.data(), this.tracker.today(), this.tracker.today()),
  );
  tomorrowTasks = computed(() =>
    this.tasks().filter(
      (task) => !task.done && (task.scheduledDate || task.dueDate) === this.tomorrowDate(),
    ),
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
        tasks: planned(this.tracker.data(), date).filter(
          (t) => (t.scheduledDate || t.dueDate) === date,
        ),
      });
    }
    return days;
  });
  timelineDate = signal(this.tracker.today());
  timeline = computed(() =>
    planned(this.tracker.data(), addDays(this.timelineDate(), -1), this.timelineDate())
      .filter((task) => {
        const date = task.scheduledDate || task.dueDate;
        return (
          date === this.timelineDate() ||
          (date === addDays(this.timelineDate(), -1) &&
            !!task.schedule?.time &&
            Number(task.schedule.time.slice(0, 2)) * 60 +
              Number(task.schedule.time.slice(3)) +
              (task.schedule.duration ?? 0) >
              1440)
        );
      })
      .sort(
        (a, b) =>
          (zonedTaskStart(a, this.tracker.data().preferences.timeZone) || Infinity) -
          (zonedTaskStart(b, this.tracker.data().preferences.timeZone) || Infinity),
      ),
  );
  chooseView(view: 'tasks' | 'today' | 'tomorrow' | 'week' | 'calendar' | 'timeline') {
    this.view.set(view);
    this.scope.set(view === 'today' || view === 'tomorrow' ? view : 'all');
    if (view === 'tomorrow' || view === 'today')
      this.scheduledDate = view === 'tomorrow' ? this.tomorrowDate() : this.tracker.today();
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
  tasks = computed(() => {
    const tasks = planned(
      this.tracker.data(),
      addDays(this.tracker.today(), -7),
      addDays(this.tracker.today(), 42),
    );
    const editing = this.editing();
    if (editing && !tasks.some((t) => t.id === editing.id)) tasks.push(editing);
    return tasks;
  });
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
            (this.scope() === 'nearby' &&
              (!(t.scheduledDate || t.dueDate) ||
                ((t.scheduledDate || t.dueDate) >= this.tracker.today() &&
                  (t.scheduledDate || t.dueDate) <= addDays(this.tracker.today(), 2)))) ||
            (this.scope() === 'today' && (t.scheduledDate || t.dueDate) === this.tracker.today()) ||
            (this.scope() === 'tomorrow' &&
              (t.scheduledDate || t.dueDate) === this.tomorrowDate()) ||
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
  taskGroups = computed(() => {
    const groups = new Map<string, Todo[]>();
    for (const task of this.list()) {
      const date = task.scheduledDate || task.dueDate;
      const key = date > this.tracker.today() ? date : '';
      const rows = groups.get(key) ?? [];
      rows.push(task);
      groups.set(key, rows);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  });
  taskLabel(task: Todo) {
    const day = task.scheduledDate || task.dueDate;
    return task.title + (task.seriesId && day ? ' · ' + day : '');
  }
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const taskId = params.get('task') ?? '';
      this.reminderTaskId.set(taskId);
      if (taskId) {
        this.chooseView('tasks');
        this.filter.set('all');
        afterNextRender(
          () => {
            const card = document.getElementById('planner-task-' + taskId);
            card?.focus();
            card?.scrollIntoView({ block: 'center' });
          },
          { injector: this.injector },
        );
      }
      if (params.get('action') === 'task')
        setTimeout(() => document.getElementById('task-capture')?.focus());
    });
  }
  pauseSeries(id: string) {
    this.tracker.update((d) => {
      const rule = d.series!.find((r) => r.id === id)!;
      if (rule.pausedFrom) delete rule.pausedFrom;
      else rule.pausedFrom = this.tracker.today();
    });
  }
  toggleDay(i: number) {
    this.weekdays = this.weekdays.includes(i)
      ? this.weekdays.filter((d) => d !== i)
      : [...this.weekdays, i];
  }
  addSeries(frequency: import('../../../../core/utils/series').Series['frequency']) {
    const rule: import('../../../../core/utils/series').Series = {
      id: crypto.randomUUID(),
      title: this.title.trim(),
      frequency,
      startDate: this.scheduledDate,
      endDate: this.dueDate || undefined,
      priority: this.priority,
      createdAt: new Date().toISOString(),
      schedule: this.clean(this.details),
      goalId: this.goalId,
      milestoneId: this.milestoneId,
      syncMilestone: this.syncMilestone,
    };
    if (frequency === 'custom') rule.interval = this.interval;
    if ((frequency === 'weekly' || frequency === 'custom') && this.weekdays.length)
      rule.weekdays = [...this.weekdays];
    return this.tracker.update((d) => (d.series ??= []).push(rule));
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
      (this.repeat
        ? this.addSeries(this.repeat)
        : this.tracker.addTodo(
            this.title,
            this.dueDate,
            this.scheduledDate,
            this.priority,
            this.goalId,
            this.milestoneId,
            this.syncMilestone,
            '',
            this.clean(this.details),
          )) &&
      (await this.tracker.settled())
    ) {
      this.title = '';
      this.dueDate = '';
      this.repeat = '';
      this.weekdays = [];
      this.interval = 1;
      this.details = {};
      this.filter.set('pending');
    } else
      this.error =
        this.tracker.api.error() || this.tracker.storage.error() || 'Check the task details.';
  }
  edit(todo: Todo) {
    this.scope.set('all');
    this.editing.set(structuredClone(todo));
    this.editTitle = todo.title;
    this.editDueDate = todo.dueDate;
    this.editRepeat = todo.repeat ?? '';
    this.editDetails = { ...todo.schedule };
    if (
      todo.schedule?.remindBefore !== undefined &&
      !this.reminderChoices.some((option) => option.value === todo.schedule?.remindBefore)
    )
      this.editDetails = {
        ...todo.schedule,
        remindBefore: -1,
        customLead: todo.schedule.remindBefore,
      };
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
        this.clean(this.editDetails),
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
  addVoiceTask(text: string) {
    const [title, ...body] = text.split(/\r?\n/);
    if (!this.title) this.title = title.trim().slice(0, 200);
    this.details.description = [this.details.description, body.length ? body.join('\n') : text]
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000);
  }
  clean(details: TodoSchedule & { customLead?: number }): TodoSchedule {
    return {
      timezone: details.timezone,
      activityId: details.activityId || undefined,
      study: details.study || undefined,
      time: details.time || undefined,
      duration: details.duration ?? undefined,
      category: details.category?.trim() || undefined,
      description: details.description?.trim() || undefined,
      remindBefore:
        details.remindBefore === -1
          ? (details.customLead ?? -1)
          : (details.remindBefore ?? undefined),
    };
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
