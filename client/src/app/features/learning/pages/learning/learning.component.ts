import { WORKSPACE_COVERS, coverImage } from '../../../../core/utils/covers';
import { DestroyRef, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LearningEntry, LearningJourney } from '../../../../core/models/life';
import { LifeService, upsert } from '../../../../core/services/life';
import { nextRevision } from '../../../../core/utils/knowledge';
import { Dialog } from '../../../../shared/components/dialog/index';
import { Icon } from '../../../../shared/components/icon/icon.component';
import { Knowledge } from '../../components/knowledge/knowledge.component';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state.component';
import { LearningEditor } from '../../../../shared/components/learning-editor/learning-editor.component';
import { Markdown } from '../../../../shared/components/markdown/markdown.component';
@Component({
  selector: 'app-learning',
  imports: [
    FormsModule,
    RouterLink,
    LearningEditor,
    Markdown,
    EmptyState,
    ConfirmDialog,
    Knowledge,
    Dialog,
    Icon,
  ],
  templateUrl: './learning.component.html',
  styleUrl: './learning.component.scss',
})
export class Learning {
  life = inject(LifeService);
  revisionTime = '18:00';
  scheduleReview(note: LearningEntry) {
    const date = this.tracker.today();
    const title = ('Revise ' + (note.topic || note.category)).slice(0, 200);
    if (
      this.tracker
        .data()
        .todos?.some((t) => !t.done && t.title === title && t.scheduledDate === date)
    ) {
      this.tracker.notify('Revision already scheduled.');
      return;
    }
    this.tracker.addTodo(title, date, date, 'medium', note.goalId || '', '', false, '', {
      time: this.revisionTime,
      category: note.category,
      study: true,
      remindBefore: 0,
    });
  }
  focusTopic = '';
  focusGoal = '';
  focusActivity = '';
  elapsed = signal(0);
  started = signal(0);
  private accumulated = 0;
  private timer?: ReturnType<typeof setInterval>;
  private cleanup = inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  tick() {
    this.elapsed.set(Math.floor((this.accumulated + Date.now() - this.started()) / 1000));
  }
  toggleFocus() {
    if (this.started()) {
      this.accumulated += Date.now() - this.started();
      this.elapsed.set(Math.floor(this.accumulated / 1000));
      this.started.set(0);
      clearInterval(this.timer);
    } else {
      this.started.set(Date.now());
      this.timer = setInterval(() => this.tick(), 500);
    }
  }
  clock = computed(
    () => Math.floor(this.elapsed() / 60) + ':' + String(this.elapsed() % 60).padStart(2, '0'),
  );
  async logFocus() {
    if (this.started()) this.toggleFocus();
    const minutes = Math.floor(this.elapsed() / 60);
    if (
      minutes &&
      this.life.saveLearning({
        id: crypto.randomUUID(),
        date: this.tracker.today(),
        topic: this.focusTopic.trim() || this.category() || 'Focus session',
        category: this.category() || 'Learning',
        activityId: this.focusActivity,
        goalId: this.focusGoal || undefined,
        minutes,
        notes: '',
        description: 'Timed study session',
        resources: '',
        next: '',
      }) &&
      (await this.tracker.settled())
    ) {
      this.accumulated = 0;
      this.elapsed.set(0);
      this.focusTopic = '';
    }
  }

  tracker = this.life.tracker;
  route = inject(ActivatedRoute);
  covers = WORKSPACE_COVERS;
  coverImage = coverImage;
  notesOnly = this.route.snapshot.data['notesOnly'] === true;
  search = signal('');
  category = signal(this.route.snapshot.queryParamMap.get('category') ?? '');
  sort = signal('newest');
  folder = signal('');
  folders = computed(() =>
    [
      ...new Set(
        this.life
          .data()
          .learning.map((note) => note.folder)
          .filter(Boolean),
      ),
    ].sort(),
  );
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      if (params.get('action') === 'note') this.create();
      else if (params.has('note')) this.selectedId.set(params.get('note') ?? '');
    });
  }
  noteColor(note: LearningEntry) {
    const name = note.folder || note.category;
    const journey = this.journeys().find(
      (item) => item.name.toLowerCase() === note.category.toLowerCase(),
    );
    const configured = journey?.id ? journey.color : '';
    const colors = ['#6d4aff', '#3978ed', '#168067', '#bd6024', '#c32b7e'];
    const index = [...name].reduce(
      (total, letter) => (total + letter.codePointAt(0)!) % colors.length,
      0,
    );
    return configured || colors[index];
  }
  date = signal('');
  selectedId = signal(this.route.snapshot.queryParamMap.get('note') ?? '');
  editing = signal(
    this.route.snapshot.queryParamMap.has('goal') ||
      this.route.snapshot.queryParamMap.get('action') === 'note',
  );
  creating = signal(
    this.route.snapshot.queryParamMap.has('goal') ||
      this.route.snapshot.queryParamMap.get('action') === 'note',
  );
  initialGoal = this.route.snapshot.queryParamMap.get('goal') ?? '';
  deleting = signal<LearningEntry | null>(null);
  error = signal('');
  grid = signal(false);
  favorites = signal(false);
  fullscreen = signal(false);
  testing = signal(false);
  journeyEditor = signal<LearningJourney | null>(null);
  journeys = computed(() => {
    const configured = this.life.data().journeys ?? [];
    const categories = [
      ...new Set(
        this.life
          .data()
          .learning.map((note) => note.category)
          .filter(Boolean),
      ),
    ];
    return [
      ...configured,
      ...categories
        .filter(
          (name) =>
            !configured.some((journey) => journey.name.toLowerCase() === name.toLowerCase()),
        )
        .map((name) => ({
          id: '',
          cover: undefined,
          startDate: undefined,
          name,
          color: '#6d4aff',
          icon: '📚',
          objective: '',
          resource: '',
        })),
    ];
  });
  attempts = computed(() =>
    (this.life.data().knowledgeAttempts ?? []).filter(
      (attempt) => !this.category() || attempt.category === this.category(),
    ),
  );
  journeyNotes = computed(() =>
    this.life
      .data()
      .learning.filter(
        (note) =>
          !this.category() ||
          note.category.toLowerCase() === this.category().toLowerCase() ||
          note.tags?.includes(this.category()),
      ),
  );
  due = computed(() =>
    this.journeyNotes().filter(
      (note) =>
        nextRevision(note, this.life.data().knowledgeAttempts ?? []) <= this.tracker.today(),
    ),
  );
  journeyStreaks(name: string) {
    const normalized = name.trim().toLowerCase();
    const manual = new Set(
      this.life
        .data()
        .learning.filter((note) => note.category.trim().toLowerCase() === normalized)
        .map((note) => note.activityId)
        .filter(Boolean),
    );
    return this.tracker
      .active()
      .filter(
        (activity) =>
          manual.has(activity.id) ||
          (['learning', 'reading'].includes(activity.automation?.trigger ?? '') &&
            activity.automation?.category?.trim().toLowerCase() === normalized),
      );
  }
  revisionDate(note: LearningEntry) {
    return nextRevision(note, this.life.data().knowledgeAttempts ?? []);
  }
  journeyStats(name: string) {
    const notes = this.life
      .data()
      .learning.filter((note) => note.category.toLowerCase() === name.toLowerCase());
    const ids = new Set(notes.map((note) => note.id));
    const latest = new Map<string, boolean>();
    for (const attempt of this.life.data().knowledgeAttempts ?? [])
      for (const result of attempt.results)
        if (ids.has(result.noteId) && !latest.has(result.noteId))
          latest.set(result.noteId, result.correct);
    return {
      studied: notes.length,
      practiced: latest.size,
      recalled: [...latest.values()].filter(Boolean).length,
    };
  }
  openJourney(journey?: LearningJourney) {
    this.error.set('');
    this.journeyEditor.set(
      journey
        ? { ...journey }
        : {
            id: '',
            name: '',
            color: '#6d4aff',
            icon: '📚',
            objective: '',
            resource: '',
          },
    );
  }
  async saveJourney(journey: LearningJourney) {
    const updated = {
      ...journey,
      name: journey.name.trim(),
      resource: journey.resource.trim(),
      id: journey.id || crypto.randomUUID(),
    };
    if (
      this.life.commit((life) => upsert((life.journeys ??= []), updated)) &&
      (await this.tracker.settled())
    ) {
      this.category.set(updated.name);
      this.journeyEditor.set(null);
    } else this.error.set(this.life.error() || this.tracker.api.error());
  }
  async favorite(note: LearningEntry) {
    if (!(
      this.life.saveLearning({ ...note, favorite: !note.favorite }) &&
      (await this.tracker.settled())
    ))
      this.error.set(this.life.error() || this.tracker.api.error());
  }
  selected = computed(() => this.life.data().learning.find((n) => n.id === this.selectedId()));
  categories = computed(() => [
    ...new Set(
      [
        this.life
          .data()
          .learning.flatMap((n) => [n.category, ...(n.tags ?? [])])
          .filter(Boolean),
        this.journeys().map((journey) => journey.name),
      ].flat(),
    ),
  ]);
  list = computed(() =>
    this.life
      .data()
      .learning.filter(
        (n) =>
          (!this.category() ||
            n.category.toLowerCase() === this.category().toLowerCase() ||
            n.tags?.includes(this.category())) &&
          (!this.folder() || n.folder === this.folder()) &&
          (!this.favorites() || n.favorite) &&
          (!this.date() || n.date === this.date()) &&
          (n.topic + ' ' + this.plain(n.description) + ' ' + (n.tags ?? []).join(' '))
            .toLowerCase()
            .includes(this.search().toLowerCase()),
      )
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (this.sort() === 'oldest'
            ? a.date.localeCompare(b.date)
            : (b.updatedAt ?? b.date).localeCompare(a.updatedAt ?? a.date)),
      ),
  );
  plain(s: string) {
    return s
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  open(n: LearningEntry) {
    this.selectedId.set(n.id);
    this.creating.set(false);
    this.editing.set(false);
  }
  create() {
    this.selectedId.set('');
    this.creating.set(true);
    this.editing.set(true);
  }
  close() {
    this.editing.set(false);
    this.creating.set(false);
  }
  saved(id: string) {
    this.selectedId.set(id);
    this.creating.set(false);
  }
  async pin(n: LearningEntry) {
    if (!(this.life.saveLearning({ ...n, pinned: !n.pinned }) && (await this.tracker.settled())))
      this.error.set(this.life.error() || this.tracker.api.error());
  }
  async remove() {
    if (this.life.remove('learning', this.deleting()!.id) && (await this.tracker.settled())) {
      if (this.deleting()!.id === this.selectedId()) this.selectedId.set('');
      this.deleting.set(null);
    } else this.error.set(this.life.error() || this.tracker.api.error());
  }
  urls(s: string) {
    return s.split(/\s+/).filter(Boolean);
  }
  goalTitle(id: string) {
    return this.life.data().goals.find((g) => g.id === id)?.title;
  }
}
