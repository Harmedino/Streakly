import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TrackerService } from '../../../../core/services/tracker';
import { prettyDate, weekStart } from '../../../../core/utils/dates';
import { naira } from '../../../../core/utils/finance';
import { blankReview, reviewSummary } from '../../../../core/utils/weekly-review';

@Component({
  selector: 'app-weekly-review',
  imports: [FormsModule],
  templateUrl: './weekly-review.component.html',
  styleUrl: './weekly-review.component.scss',
})
export class WeeklyReviewForm {
  date = input.required<string>();
  tracker = inject(TrackerService);
  week = computed(() => weekStart(this.date()));
  saved = computed(() => this.tracker.data().weeklyReviews?.[this.week()]);
  summary = computed(() => reviewSummary(this.tracker.data(), this.date(), this.tracker.today()));
  form = blankReview();
  busy = signal(false);
  error = signal('');
  dirty = false;
  private loadedWeek = '';
  pretty = prettyDate;
  cash = (amount: number) => naira(amount, this.tracker.data().preferences.currency);

  constructor() {
    effect(() => {
      const week = this.week();
      const saved = this.saved();
      if (this.loadedWeek !== week || !this.dirty) {
        this.loadedWeek = week;
        this.form = saved ? { ...saved } : blankReview();
        this.error.set('');
        this.dirty = false;
      }
    });
  }

  async save() {
    const week = this.week();
    if (this.busy() || week > this.tracker.today()) return;
    const review = { ...this.form, outsideApplications: this.form.outsideApplications ?? 0 };
    if (
      !Number.isInteger(review.outsideApplications) ||
      review.outsideApplications < 0 ||
      review.outsideApplications > 10000
    ) {
      this.error.set(
        'Enter a whole number between 0 and 10,000 for applications logged elsewhere.',
      );
      return;
    }
    if (
      ![review.accomplished, review.skill, review.wastedTime, review.improve].every((answer) =>
        answer.trim(),
      )
    ) {
      this.error.set(
        'Answer the four reflection questions before saving. “None this week” is fine.',
      );
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const accepted = this.tracker.update((data) => {
        (data.weeklyReviews ??= {})[week] = review;
      });
      const saved = accepted && (await this.tracker.settled());
      if (saved) {
        if (week === this.week()) this.dirty = false;
        this.tracker.notify('Weekly review saved.');
      } else if (week === this.week()) {
        this.error.set(this.tracker.api.error() || 'Could not save. Your answers are still here.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
