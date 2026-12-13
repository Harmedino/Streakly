import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LifeService, upsert } from '../../core/services/life';
import { Production, stages } from '../../core/models/life';
import { naira } from '../../core/utils/finance';
import { Dialog, ConfirmDialog } from '../../shared/components/dialog/index';
@Component({
  selector: 'app-studio',
  imports: [FormsModule, RouterLink, Dialog, ConfirmDialog],
  templateUrl: './studio.component.html',
  styleUrl: './studio.component.scss',
})
export class Studio {
  life = inject(LifeService);
  stages = stages;
  filter = '';
  fields = [
    ['research', 'Research & sources'],
    ['script', 'Script'],
    ['characterPrompt', 'AI UGC character prompt'],
    ['productPrompt', 'Product prompt'],
    ['videoPrompt', 'Video generation prompt'],
    ['editing', 'Editing notes'],
  ] as const;
  draft = signal<Production | null>(null);
  removing = signal<Production | null>(null);
  edit(item?: Production) {
    this.life.error.set('');
    this.draft.set(
      item
        ? structuredClone(item)
        : {
            id: crypto.randomUUID(),
            title: '',
            category: 'Content creation',
            stage: 'Idea',
            project: false,
            research: '',
            script: '',
            characterPrompt: '',
            productPrompt: '',
            videoPrompt: '',
            editing: '',
            publishDate: '',
            platform: '',
            views: 0,
            engagements: 0,
            transactionIds: [],
          },
    );
  }
  save(item: Production) {
    if (this.life.commit((l) => upsert((l.productions ??= []), item))) this.draft.set(null);
  }
  remove(item: Production) {
    if (
      this.life.commit(
        (l) => (l.productions = l.productions?.filter((x) => x.id !== item.id)),
        'Removed from studio.',
      )
    )
      this.removing.set(null);
  }
  money(value: number) {
    return naira(value, this.life.tracker.data().preferences.currency);
  }
  total(item: Production, kind: string) {
    return this.money(
      this.life
        .data()
        .transactions.filter((t) => t.kind === kind && item.transactionIds.includes(t.id))
        .reduce((n, t) => n + t.amount, 0),
    );
  }
}
