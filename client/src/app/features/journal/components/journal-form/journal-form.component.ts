import { VoiceRecorder } from '../../../../shared/components/voice-recorder/voice-recorder.component';
import { WORKSPACE_COVERS } from '../../../../core/utils/covers';
import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { RichEditor } from '../../../../shared/components/rich-editor/rich-editor.component';
import { markdown } from '../../../../shared/components/markdown/markdown.component';
import { FormsModule } from '@angular/forms';
import { JournalEntry } from '../../../../core/models/life';
import { LifeService } from '../../../../core/services/life';
import { ConfirmDialog } from '../../../../shared/components/dialog/index';
import { Dialog } from '../../../../shared/components/dialog/dialog.component';
@Component({
  selector: 'app-journal-form',
  imports: [VoiceRecorder, RichEditor, FormsModule, Dialog, ConfirmDialog],
  templateUrl: './journal-form.component.html',
  styleUrl: './journal-form.component.scss',
})
export class JournalForm implements OnInit, OnDestroy {
  life = inject(LifeService);
  tracker = this.life.tracker;
  entry = input<JournalEntry | null>(null);
  initialDate = input('');
  voiceFirst = input(false);
  tags = '';
  discard = signal(false);
  draftStatus = signal('');
  private epoch?: number;
  private draftTimer?: ReturnType<typeof setTimeout>;
  private pending = Promise.resolve();
  private baseline = '';
  private dirty = false;
  private disposed = false;
  private path = '';
  private version = '';
  close = output<void>();
  value!: JournalEntry;
  covers = WORKSPACE_COVERS;
  error = signal('');
  prompts = [
    { key: 'accomplished', label: 'What I accomplished' },
    { key: 'learned', label: 'What I learned' },
    { key: 'challenges', label: 'Challenges' },
    { key: 'ideas', label: 'Ideas' },
    { key: 'improve', label: 'What I want to improve' },
    { key: 'tomorrow', label: 'Tomorrow’s priorities' },
  ] as const;
  ngOnInit() {
    this.value = this.entry()
      ? structuredClone(this.entry()!)
      : {
          id: crypto.randomUUID(),
          date: this.initialDate() || this.tracker.today(),
          content: '',
          accomplished: '',
          learned: '',
          challenges: '',
          ideas: '',
          improve: '',
          tomorrow: '',
          mood: null,
        };
    this.tags = this.value.tags?.join(', ') ?? '';
    this.baseline = this.fingerprint();
    this.version = this.value.updatedAt ?? '';
    this.recoverDraft();
  }
  private fingerprint() {
    return JSON.stringify({ value: this.value, tags: this.tags });
  }
  requestClose() {
    if (this.fingerprint() !== this.baseline) this.discard.set(true);
    else this.close.emit();
  }
  private recoverDraft() {
    if (!this.tracker.api.enabled()) return;
    this.path = '/drafts/journal/' + this.value.date;
    void this.tracker.api
      .request<{
        epoch: number;
        content?: string;
        format?: 'html';
        version?: string;
        voiceId?: string | null;
      }>(this.path)
      .then((saved) => {
        if (this.disposed) return;
        this.epoch = saved.epoch;
        if (!this.dirty && saved.content !== undefined && saved.version === this.version) {
          this.value.content = saved.content;
          this.value.format = saved.format;
          if (saved.voiceId !== undefined) this.value.voiceId = saved.voiceId ?? undefined;
          this.draftStatus.set('Journal draft recovered.');
        } else if (this.dirty) this.draft();
      })
      .catch(() => this.draftStatus.set('Draft recovery is currently unavailable.'));
  }
  draft() {
    this.dirty = true;
    clearTimeout(this.draftTimer);
    if (this.epoch === undefined || this.path !== '/drafts/journal/' + this.value.date) return;
    this.draftTimer = setTimeout(() => {
      const payload = {
        epoch: this.epoch,
        date: this.value.date,
        content: this.value.content ?? '',
        format: this.value.format,
        version: this.version,
        voiceId: this.value.voiceId ?? null,
      };
      this.pending = this.pending.then(async () => {
        try {
          await this.tracker.api.request(this.path, 'PUT', payload);
          this.draftStatus.set('Private draft saved.');
        } catch {
          this.draftStatus.set('Could not autosave this draft. Your writing is still open.');
        }
      });
    }, 750);
  }
  async clearDraft() {
    clearTimeout(this.draftTimer);
    await this.pending;
    if (this.epoch !== undefined)
      await this.tracker.api
        .request(this.path, 'DELETE', { epoch: this.epoch, version: this.version })
        .catch(() => {});
  }
  async discardChanges() {
    await this.clearDraft();
    this.close.emit();
  }
  ngOnDestroy() {
    this.disposed = true;
    clearTimeout(this.draftTimer);
  }
  useRichText() {
    this.value.content = markdown(this.value.content ?? '');
    this.value.format = 'html';
    this.draft();
  }
  addTranscript(text: string) {
    this.value.content =
      this.value.format === 'html'
        ? (this.value.content ?? '') + markdown(text)
        : [this.value.content, text].filter(Boolean).join('\n\n');
    this.draft();
  }
  removeRecording(id: string) {
    if (this.value.voiceId === id) {
      this.value.voiceId = undefined;
      this.draft();
    }
  }
  hasText() {
    return (
      !!this.value.content?.replace(/<[^>]*>/g, '').trim() ||
      !!this.value.voiceId ||
      this.prompts.some((p) => this.value[p.key].trim())
    );
  }
  async save() {
    if (!this.hasText()) {
      this.error.set('Write a little about your day before saving.');
      return;
    }
    clearTimeout(this.draftTimer);
    await this.pending;
    const stamp = new Date().toISOString();
    if (
      this.life.saveJournal({
        ...this.value,
        tags: [
          ...new Set(
            this.tags
              .split(',')
              .map((tag) => tag.trim())
              .filter(Boolean),
          ),
        ],
        createdAt: this.value.createdAt || stamp,
        updatedAt: stamp,
      }) &&
      (await this.tracker.settled())
    ) {
      await this.clearDraft();
      this.close.emit();
    } else
      this.error.set(
        this.life.error() ||
          this.tracker.api.error() ||
          'Could not save. Your writing is still here.',
      );
  }
}
