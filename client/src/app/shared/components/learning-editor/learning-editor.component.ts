import { VoiceRecorder } from '../voice-recorder/voice-recorder.component';
import { NgTemplateOutlet } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LearningEntry, LearningVerification } from '../../../core/models/life';
import { LifeService } from '../../../core/services/life';
import { Dialog } from '../dialog/index';
import { markdown } from '../markdown/markdown.component';
import { RichEditor } from '../rich-editor/rich-editor.component';
interface EditorDraft {
  epoch: number;
  title: string;
  content: string;
  format?: 'markdown' | 'html';
  baseVersion?: string;
}
@Component({
  selector: 'app-learning-editor',
  imports: [VoiceRecorder, FormsModule, Dialog, RichEditor, NgTemplateOutlet],
  templateUrl: './learning-editor.component.html',
  styleUrl: './learning-editor.component.scss',
})
export class LearningEditor implements OnInit, OnDestroy {
  life = inject(LifeService);
  entry = input<LearningEntry | null>(null);
  close = output<void>();
  saved = output<string>();
  embedded = input(false);
  initialGoal = input('');
  initialCategory = input('');
  initialFolder = input('');
  categories() {
    const life = this.life.data();
    return [
      ...new Set(
        [
          ...(life.journeys ?? []).map((journey) => journey.name),
          ...life.learning.map((note) => note.category),
        ].filter(Boolean),
      ),
    ];
  }
  goalId = '';
  milestoneId = '';
  title = '';
  content = '';
  verificationKind: LearningVerification['kind'] | '' = '';
  evidence = '';
  verifiedComplete = false;
  category = 'Learning';
  folder = '';
  folders() {
    return [
      ...new Set(
        this.life
          .data()
          .learning.map((note) => note.folder)
          .filter(Boolean),
      ),
    ].sort();
  }
  tags = '';
  date = this.life.tracker.today();
  minutes = 0;
  resources = '';
  activityId = '';
  next = '';
  pinned = false;
  preview = signal(false);
  error = signal('');
  draftState = signal('');
  olderDraft = signal<EditorDraft | null>(null);
  private dirty = false;
  private baseVersion = '';
  private draftUrl = '/drafts/learning';
  private timer?: ReturnType<typeof setTimeout>;
  revision = 0;
  draftEpoch = 0;
  private destroyed = false;
  private draftRequest: Promise<unknown> = Promise.resolve();
  ngOnInit() {
    this.revision = this.life.tracker.data().revision ?? 0;
    const e = this.entry();
    if (e) {
      this.title = e.topic;
      this.verificationKind = e.verification?.kind ?? '';
      this.evidence = e.verification?.evidence ?? '';
      this.verifiedComplete = e.verification?.completed ?? false;
      this.content =
        e.format === 'html'
          ? [e.description, e.notes].filter(Boolean).join('')
          : markdown([e.description, e.notes].filter(Boolean).join('\n\n'));
      this.goalId = e.goalId ?? '';
      this.milestoneId = e.milestoneId ?? '';
      this.category = e.category;
      this.folder = e.folder ?? '';
      this.tags = e.tags?.join(', ') ?? '';
      this.date = e.date;
      this.minutes = e.minutes;
      this.resources = e.resources;
      this.activityId = e.activityId;
      this.next = e.next;
      this.pinned = !!e.pinned;
    } else {
      this.goalId = this.initialGoal();
      this.category = this.initialCategory() || 'Learning';
      this.folder = this.initialFolder();
    }
    if (e) {
      this.draftUrl += '?note=' + encodeURIComponent(e.id);
      this.baseVersion = e.updatedAt ?? e.createdAt ?? '';
    }
    if (this.life.tracker.api.enabled())
      void this.life.tracker.api
        .request<EditorDraft>(this.draftUrl)
        .then((draft) => {
          this.draftEpoch = draft.epoch;
          if (this.destroyed || this.dirty || (!draft.title && !draft.content)) return;
          if (e && draft.baseVersion !== this.baseVersion) this.olderDraft.set(draft);
          else this.restoreDraft(draft);
        })
        .catch(() => this.draftState.set('Draft recovery is unavailable.'));
  }
  restoreDraft(draft: EditorDraft) {
    this.title = draft.title;
    this.content = draft.format === 'html' ? draft.content : markdown(draft.content);
    this.olderDraft.set(null);
    this.draftState.set('Recovered your saved draft.');
  }
  draft() {
    this.dirty = true;
    clearTimeout(this.timer);
    if (!this.life.tracker.api.enabled()) return;
    this.draftState.set('Saving draft…');
    this.timer = setTimeout(() => this.persistDraft(), 700);
  }
  private persistDraft() {
    const draft = {
      title: this.title,
      content: this.content,
      format: 'html',
      epoch: this.draftEpoch,
      ...(this.entry() ? { baseVersion: this.baseVersion } : {}),
    };
    this.draftRequest = this.draftRequest
      .then(() => this.life.tracker.api.request(this.draftUrl, 'PUT', draft))
      .then(() => {
        if (!this.destroyed) this.draftState.set('Draft saved to your server.');
      })
      .catch(() => {
        if (!this.destroyed)
          this.draftState.set('Draft could not be saved. Your edits are still open.');
      });
  }
  async save() {
    clearTimeout(this.timer);
    await this.draftRequest;
    if (!this.content.replace(/<[^>]*>/g, '').trim() || this.life.tracker.api.busy()) return;
    if (this.content.length > 50000) {
      this.error.set('This note is too long. Split it into smaller notes before saving.');
      return;
    }
    this.error.set('');
    if ((this.life.tracker.data().revision ?? 0) !== this.revision) {
      this.error.set(
        'Your workspace changed while writing. Copy your note or reload the latest data before retrying.',
      );
      return;
    }
    const evidence = this.evidence.trim();
    if (
      (this.verificationKind || evidence || this.verifiedComplete) &&
      (!this.verificationKind || !evidence)
    ) {
      this.error.set(
        'Choose an evidence type and enter the result, or clear both fields to save the note by itself.',
      );
      return;
    }
    const e = this.entry();
    const id = e?.id ?? crypto.randomUUID();
    const saved = this.life.saveLearning({
      ...e,
      id,
      topic: this.title.trim(),
      verification:
        this.verificationKind && evidence
          ? {
              kind: this.verificationKind,
              evidence,
              completed: this.verifiedComplete,
            }
          : undefined,
      format: 'html',
      goalId: this.goalId,
      milestoneId: this.milestoneId,
      description: this.content,
      notes: '',
      category: this.category.trim() || 'Learning',
      folder: this.folder.trim() || undefined,
      minutes: Number(this.minutes) || 0,
      date: this.date,
      resources: this.resources.trim(),
      activityId: this.activityId,
      next: this.next,
      pinned: this.pinned,
      tags: [
        ...new Set(
          this.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ],
      createdAt: e?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (saved && (await this.life.tracker.settled())) {
      if (this.life.tracker.api.enabled())
        await this.life.tracker.api
          .request(this.draftUrl, 'DELETE', {
            epoch: this.draftEpoch,
            ...(e ? { baseVersion: this.baseVersion } : {}),
          })
          .catch(() => {});
      this.saved.emit(id);
      this.close.emit();
    } else
      this.error.set(
        this.life.error() ||
          this.life.tracker.api.error() ||
          'Could not save this note. Your text is still here.',
      );
  }
  addTranscript(text: string) {
    this.content += markdown(text);
    this.draft();
  }
  milestones() {
    return this.life.data().goals.find((g) => g.id === this.goalId)?.milestones ?? [];
  }
  ngOnDestroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
  }
}
