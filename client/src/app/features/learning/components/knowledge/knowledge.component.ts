import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LearningEntry } from '../../../../core/models/life';
import { LifeService } from '../../../../core/services/life';
import {
  buildQuestions,
  KnowledgeMode,
  nextRevision,
  normalizeAnswer,
} from '../../../../core/utils/knowledge';
import { Dialog } from '../../../../shared/components/dialog/index';

@Component({
  selector: 'app-knowledge',
  imports: [FormsModule, Dialog],
  templateUrl: './knowledge.component.html',
  styleUrl: './knowledge.component.scss',
})
export class Knowledge {
  life = inject(LifeService);
  notes = input.required<LearningEntry[]>();
  category = input('');
  close = output<void>();
  mode: KnowledgeMode = 'blank';
  scope = 'topic';
  topic = '';
  topics = computed(() =>
    [
      ...new Set(
        this.notes()
          .map((note) => note.topic)
          .filter(Boolean),
      ),
    ].sort(),
  );
  questions = signal<ReturnType<typeof buildQuestions>>([]);
  answers = signal<{ correct: boolean; answer: string }[]>([]);
  finished = signal(false);
  revealed = signal(false);
  error = signal('');
  answer = '';
  question = computed(() => this.questions()[this.answers().length]);
  score = computed(() => this.answers().filter((a) => a.correct).length);
  start() {
    const attempts = this.life.data().knowledgeAttempts ?? [];
    const notes = this.notes().filter((note) => !this.topic || note.topic === this.topic);
    if (this.scope === 'revision') {
      notes.sort((a, b) => nextRevision(a, attempts).localeCompare(nextRevision(b, attempts)));
    } else if (this.scope === 'random') {
      for (let index = notes.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [notes[index], notes[other]] = [notes[other], notes[index]];
      }
    }
    this.questions.set(buildQuestions(notes, this.mode));
    this.error.set(
      this.questions().length
        ? ''
        : 'Write a note with at least one complete thought before starting.',
    );
  }
  grade(correct?: boolean) {
    const q = this.question();
    if (!q) return;
    this.answers.update((answers) => [
      ...answers,
      {
        answer: this.answer,
        correct: correct ?? normalizeAnswer(this.answer) === normalizeAnswer(q.answer),
      },
    ]);
    this.answer = '';
    this.revealed.set(false);
  }
  async finish() {
    const attempt = {
      id: crypto.randomUUID(),
      category: this.category(),
      date: this.life.tracker.today(),
      results: this.questions().map((q, index) => ({
        noteId: q.noteId,
        topic: q.topic,
        correct: this.answers()[index].correct,
      })),
    };
    if (
      this.life.commit((data) => (data.knowledgeAttempts ??= []).unshift(attempt)) &&
      (await this.life.tracker.settled())
    )
      this.finished.set(true);
    else this.error.set(this.life.error() || this.life.tracker.api.error());
  }
}
