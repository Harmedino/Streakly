import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CaptureDestination, PersonalCapture } from '../../../core/models/life';
import { LifeService } from '../../../core/services/life';
import { convertCapture } from '../../../core/utils/capture';
import { prettyDate } from '../../../core/utils/dates';
import { CaptureEditor } from '../capture-editor/capture-editor.component';

@Component({
  selector: 'app-inbox',
  imports: [FormsModule, RouterLink, CaptureEditor],
  templateUrl: './inbox.component.html',
  styleUrl: './inbox.component.scss',
})
export class Inbox {
  life = inject(LifeService);
  query = signal('');
  archive = signal(false);
  editing = signal<PersonalCapture | null | undefined>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('action') === 'capture' ? null : undefined,
  );
  error = signal('');
  pretty = prettyDate;
  entries = computed(() =>
    (this.life.data().captures ?? [])
      .filter(
        (entry) =>
          entry.archived === this.archive() &&
          entry.text.toLowerCase().includes(this.query().trim().toLowerCase()),
      )
      .sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt),
      ),
  );
  async change(capture: PersonalCapture, action: 'pin' | 'archive' | CaptureDestination) {
    this.error.set('');
    const ok = this.life.commit((life, data) => {
      const current = life.captures?.find((entry) => entry.id === capture.id);
      if (!current) throw new Error('This capture is no longer available.');
      if (action === 'pin') current.pinned = !current.pinned;
      else if (action === 'archive') current.archived = !current.archived;
      else convertCapture(data, current.id, action, this.life.tracker.today());
      current.updatedAt = new Date().toISOString();
    });
    if (!ok || !(await this.life.tracker.settled()))
      this.error.set(this.life.error() || this.life.tracker.api.error());
  }
}
