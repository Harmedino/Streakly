import { Markdown } from '../../../../shared/components/markdown/markdown.component';
import { coverImage } from '../../../../core/utils/covers';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { JournalEntry } from '../../../../core/models/life';
import { LifeService } from '../../../../core/services/life';
import { prettyDate } from '../../../../core/utils/dates';
import { Calendar } from '../../../../shared/components/calendar/calendar.component';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyState } from '../../../../shared/components/empty-state/empty-state.component';
import { JournalForm } from '../../components/journal-form/journal-form.component';
@Component({
  selector: 'app-journal',
  imports: [Markdown, FormsModule, Calendar, ConfirmDialog, EmptyState, JournalForm],
  templateUrl: './journal.component.html',
  styleUrl: './journal.component.scss',
})
export class Journal {
  coverImage = coverImage;
  life = inject(LifeService);
  tracker = this.life.tracker;
  search = signal('');
  date = signal('');
  view = signal('timeline');
  onlyFavorites = signal(false);
  voiceFirst = signal(false);
  moodRecent = computed(() =>
    this.list()
      .filter((entry) => !!entry.mood)
      .slice(0, 5),
  );
  time(stamp: string) {
    return new Date(stamp).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: this.tracker.data().preferences.timeZone,
    });
  }
  async favorite(entry: JournalEntry) {
    if (
      !this.life.saveJournal({ ...entry, favorite: !entry.favorite }) ||
      !(await this.tracker.settled())
    )
      this.error.set(this.life.error() || this.tracker.api.error());
  }
  editing = signal<JournalEntry | null | undefined>(undefined);
  deleting = signal<JournalEntry | null>(null);
  pretty = prettyDate;
  error = signal('');
  prompts = [
    { key: 'accomplished', label: 'Accomplished' },
    { key: 'learned', label: 'Learned' },
    { key: 'challenges', label: 'Challenges' },
    { key: 'ideas', label: 'Ideas' },
    { key: 'improve', label: 'Improve' },
    { key: 'tomorrow', label: 'Tomorrow' },
  ] as const;
  list = computed(() =>
    this.life
      .data()
      .journal.filter(
        (j) =>
          (!this.date() || j.date === this.date()) &&
          (!this.onlyFavorites() || j.favorite) &&
          [j.title ?? '', ...(j.tags ?? []), j.content ?? '', ...this.prompts.map((p) => j[p.key])]
            .join(' ')
            .toLowerCase()
            .includes(this.search().toLowerCase()),
      )
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  dates = computed(() => this.life.data().journal.map((j) => j.date));
  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        if (params.get('action') === 'journal') this.create();
      });
  }
  create(voice = false) {
    this.voiceFirst.set(voice);
    const date = this.date() || this.tracker.today(),
      existing = this.life.data().journal.find((j) => j.date === date);
    this.editing.set(existing ?? null);
  }
  async remove() {
    if (this.life.remove('journal', this.deleting()!.id) && (await this.tracker.settled()))
      this.deleting.set(null);
    else this.error.set(this.life.error() || this.tracker.api.error());
  }
}
