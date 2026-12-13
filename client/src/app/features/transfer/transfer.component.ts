import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api';
import { AppData } from '../../core/models/tracker';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { Icon } from '../../shared/components/icon/icon.component';
import { downloadFile } from '../../shared/download';
type Status = 'created' | 'updated' | 'skipped' | 'failed';
type Counts = Record<Status, number>;
type Details = { module: string; label: string; status: Status; message?: string };
interface Preview {
  details: Details[];
  counts: Counts;
  workspace?: AppData;
}
interface Entry {
  id: string;
  at: string;
  name: string;
  counts: Counts;
  undone?: boolean;
}
@Component({
  selector: 'app-transfer',
  imports: [FormsModule, ConfirmDialog, Icon],
  templateUrl: './transfer.component.html',
  styleUrl: './transfer.component.scss',
})
export class Transfer {
  api = inject(ApiService);
  sections = [
    'Goals',
    'Planner',
    'Streaks',
    'Learning',
    'Notes',
    'Finance',
    'Savings',
    'Career',
    'Journal',
    'Reminders',
    'Content',
    'Inbox',
    'Settings',
  ];
  tab = signal('Import');
  tabs = ['Import', 'Export', 'History'];
  history = signal<Entry[]>([]);
  error = signal('');
  notice = signal('');
  phase = signal('');
  drag = signal(false);
  result = signal<Preview | null>(null);
  selection = signal<string[]>([]);
  confirmation = signal<Entry | 'save' | null>(null);
  groups = signal<string[]>([]);
  cards = computed(() =>
    this.groups().map((name) => {
      const rows = this.all().filter((x) => x.module === name);
      return {
        name,
        added: rows.filter((x) => x.status === 'created').length,
        updated: rows.filter((x) => x.status === 'updated').length,
        skipped: rows.filter((x) => x.status === 'skipped').length,
        failed: rows.filter((x) => x.status === 'failed').length,
      };
    }),
  );
  all = signal<Details[]>([]);
  file: unknown;
  name = '';
  revision = -1;
  owner = '';
  paste = '';
  module = '';
  saved = signal(false);
  busy = computed(() => this.api.busy() || !!this.phase());
  choose(tab: string) {
    this.tab.set(tab);
    this.error.set('');
    this.notice.set('');
    if (tab === 'History')
      void this.perform('Loading history', async () =>
        this.history.set(await this.api.request<Entry[]>('/transfer/history')),
      );
  }
  async perform(label: string, action: () => Promise<void>) {
    if (this.busy()) return;
    this.error.set('');
    this.notice.set('');
    this.phase.set(label);
    try {
      await action();
    } catch (e) {
      this.error.set(
        e instanceof SyntaxError
          ? 'This file is not valid JSON. Check quotes, commas and brackets.'
          : e instanceof Error
            ? e.message
            : 'Request failed. Refresh and try again.',
      );
    } finally {
      this.phase.set('');
    }
  }
  drop(event: DragEvent) {
    event.preventDefault();
    this.drag.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.read(file);
  }
  pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) this.read(file);
  }
  read(source: File | string) {
    void this.perform('Checking records', async () => {
      this.result.set(null);
      this.saved.set(false);
      const file = source instanceof File ? source : null;
      this.name = file?.name ?? (source === 'sample' ? '2027 plan' : 'Pasted JSON');
      if (file && file.size > 8 * 1024 * 1024) throw Error('Use a file under 8 MB.');
      const raw = file
        ? await file.text()
        : source === 'sample'
          ? await (await fetch('/streakly_2027_goals.json')).text()
          : this.paste;
      this.file = JSON.parse(raw);
      this.owner = this.api.user()?.id ?? '';
      this.revision = this.api.snapshot()?.revision ?? 0;
      const result = await this.preview();
      this.all.set(result.details);
      const groups = Array.from(new Set(result.details.map((x) => x.module))).filter((m) =>
        this.sections.includes(m),
      );
      this.groups.set(groups);
      this.selection.set(groups);
      this.result.set(result);
    });
  }
  payload() {
    if (
      !this.owner ||
      this.api.user()?.id !== this.owner ||
      this.revision !== (this.api.snapshot()?.revision ?? 0)
    )
      throw Error('Workspace changed. Refresh and preview again.');
    return { file: this.file, name: this.name, expectedRevision: this.revision };
  }
  preview(modules?: string[]) {
    return this.api.request<Preview>('/transfer/preview', 'POST', { ...this.payload(), modules });
  }
  toggle(m: string) {
    void this.perform('Checking selected modules', async () => {
      const selected = this.selection().includes(m)
        ? this.selection().filter((x) => x !== m)
        : [...this.selection(), m];

      if (selected.length) this.result.set(await this.preview(selected));
      else
        this.result.set({ details: [], counts: { created: 0, updated: 0, failed: 0, skipped: 0 } });
      this.selection.set(selected);
    });
  }
  download() {
    void this.perform('Preparing export', async () => {
      const data = await this.api.request(
        '/transfer/export' + (this.module ? '?module=' + encodeURIComponent(this.module) : ''),
      );
      downloadFile(JSON.stringify(data, null, 2), 'streakly-' + (this.module || 'all') + '.json');
      this.notice.set('Export prepared. Keep the downloaded file private.');
    });
  }
  confirm() {
    const action = this.confirmation();
    this.confirmation.set(null);
    if (!action) return;
    void this.perform(
      action === 'save' ? 'Backing up and importing' : 'Checking for edits and rolling back',
      async () => {
        this.api.busy.set(true);
        try {
          if (action === 'save') {
            const result = await this.api.request<Preview>('/transfer/import', 'POST', {
              ...this.payload(),
              modules: this.selection(),
              confirm: true,
            });
            this.api.snapshot.set(result.workspace!);
            this.result.set(result);
            this.saved.set(true);
            this.paste = '';
            this.file = null;
            this.notice.set('Import saved. You can review it in History.');
          } else {
            this.api.snapshot.set(
              await this.api.request<AppData>('/transfer/rollback', 'POST', {
                id: action.id,
                expectedRevision: this.api.snapshot()?.revision,
                confirm: true,
              }),
            );
            this.history.update((rows) =>
              rows.map((x) => (x.id === action.id ? { ...x, undone: true } : x)),
            );
            this.notice.set('Import rolled back.');
            this.result.set(null);
          }
        } finally {
          this.api.busy.set(false);
        }
      },
    );
  }
}
