import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { VocabularyMode, VocabularyWord } from '../../../../core/models/life';
import { LifeService, upsert } from '../../../../core/services/life';
import { Recognizer, recognitionEngine, speak } from '../../../../core/utils/speech';
import {
  languageName,
  matchVocabulary,
  vocabularyModes,
  wordProgress,
} from '../../../../core/utils/vocabulary';
import { ConfirmDialog, Dialog } from '../../../../shared/components/dialog/index';

@Component({
  selector: 'app-vocabulary',
  imports: [FormsModule, RouterLink, Dialog, ConfirmDialog],
  templateUrl: './vocabulary.component.html',
  styleUrl: './vocabulary.component.scss',
})
export class Vocabulary implements OnDestroy {
  life = inject(LifeService);
  tracker = this.life.tracker;
  query = signal('');
  language = signal('');
  editor = signal<VocabularyWord | null>(null);
  deleting = signal<VocabularyWord | null>(null);
  error = signal('');
  mode = signal<VocabularyMode>('flashcards');
  modes = vocabularyModes;
  label = languageName;
  active = signal<VocabularyWord | null>(null);
  revealed = signal(false);
  feedback = signal('');
  submitting = signal(false);
  listening = signal(false);
  recognized = signal(false);
  practiceOpen = signal(false);
  answer = '';
  speechConsent = false;
  speechSupported = !!recognitionEngine();
  private voice?: Recognizer;
  private started = 0;
  private practiced = new Set<string>();
  history = computed(() => this.life.data().vocabularyPractice ?? []);
  library = computed(() => this.life.data().vocabulary ?? []);
  languages = computed(() => [...new Set(this.library().map((word) => word.language))]);
  list = computed(() =>
    this.library().filter(
      (word) =>
        (!this.language() || word.language === this.language()) &&
        (word.word + ' ' + word.meaning).toLowerCase().includes(this.query().trim().toLowerCase()),
    ),
  );
  metrics = computed(() => {
    const words = this.library();
    let due = 0,
      mastered = 0,
      difficult = 0,
      learned = 0;
    for (const word of words) {
      const progress = wordProgress(word, this.history());
      due += Number(progress.due <= this.tracker.today());
      mastered += Number(progress.mastered);
      learned += Number(progress.correct > 0);
      difficult += Number(word.difficulty === 'hard' || progress.mistakes > progress.correct);
    }
    const spelling = this.history().filter((item) => item.mode === 'spelling');
    return {
      due,
      mastered,
      difficult,
      learned,
      spelling: spelling.length
        ? Math.round((100 * spelling.filter((item) => item.correct).length) / spelling.length) + '%'
        : '—',
    };
  });
  progress(word: VocabularyWord) {
    return wordProgress(word, this.history());
  }
  newWord(word?: VocabularyWord) {
    this.error.set('');
    this.editor.set(
      word
        ? { ...word }
        : {
            id: crypto.randomUUID(),
            word: '',
            meaning: '',
            language: this.language() || 'ru-RU',
            difficulty: 'medium',
            createdOn: this.tracker.today(),
          },
    );
  }
  async save(word: VocabularyWord) {
    this.error.set('');
    const next = {
      ...word,
      word: word.word.trim(),
      meaning: word.meaning.trim(),
      language: word.language.trim(),
    };
    if (
      this.life.commit((life) => upsert((life.vocabulary ??= []), next)) &&
      (await this.tracker.settled())
    )
      this.editor.set(null);
    else this.error.set(this.life.error() || this.tracker.api.error());
  }
  async remove(word: VocabularyWord) {
    if (
      this.life.commit((life) => {
        life.vocabulary = (life.vocabulary ?? []).filter((item) => item.id !== word.id);
        life.vocabularyPractice = (life.vocabularyPractice ?? []).filter(
          (item) => item.wordId !== word.id,
        );
      }) &&
      (await this.tracker.settled())
    )
      this.deleting.set(null);
    else this.error.set(this.life.error() || this.tracker.api.error());
  }
  say(word: VocabularyWord, slow = false) {
    if (!speak(word.word, word.language, slow))
      this.feedback.set('This browser does not provide speech playback.');
  }
  start(mode: VocabularyMode) {
    this.mode.set(mode);
    this.practiced.clear();
    this.practiceOpen.set(true);
    this.next();
  }
  next() {
    this.voice?.abort();
    const words = this.list().filter(
      (word) => !this.practiced.has(word.id) && (this.mode() !== 'sentence' || !!word.example),
    );
    if (this.mode() === 'revision')
      words.sort((a, b) => this.progress(a).due.localeCompare(this.progress(b).due));
    this.active.set(words[0] ?? null);
    this.recognized.set(false);
    this.answer = '';
    this.feedback.set('');
    this.revealed.set(false);
    this.started = Date.now();
  }
  speaking(word: VocabularyWord) {
    const Engine = recognitionEngine();
    if (!Engine || !this.speechConsent || this.listening()) return;
    const voice = (this.voice = new Engine());
    voice.lang = word.language;
    voice.continuous = false;
    voice.interimResults = false;
    voice.onresult = (event) => {
      this.answer = event.results[event.resultIndex][0].transcript;
      this.recognized.set(true);
      this.feedback.set(
        'Recognized: ' + this.answer + '. Check the text before recording your result.',
      );
    };
    voice.onerror = (event) => this.feedback.set('Speech recognition: ' + event.error);
    voice.onend = () => this.listening.set(false);
    try {
      voice.start();
      this.listening.set(true);
    } catch {
      this.feedback.set('Speech recognition could not start.');
    }
  }
  sentence(word: VocabularyWord) {
    const source = word.example ?? '';
    const index = source.toLowerCase().indexOf(word.word.toLowerCase());
    return index < 0
      ? source
      : source.slice(0, index) + '_____' + source.slice(index + word.word.length);
  }
  async grade(word: VocabularyWord, selfAssessment?: boolean) {
    if (
      this.submitting() ||
      this.practiced.has(word.id) ||
      (this.mode() === 'speaking' && !this.recognized())
    )
      return;
    const mode = this.mode();
    const expected = mode === 'meaning' ? word.meaning : word.word;
    const correct = selfAssessment ?? matchVocabulary(this.answer, expected);
    this.submitting.set(true);
    const result = {
      id: crypto.randomUUID(),
      wordId: word.id,
      date: this.tracker.today(),
      mode,
      correct,
      seconds: Math.min(1800, Math.floor((Date.now() - this.started) / 1000)),
    };
    if (
      this.life.commit(
        (life) => (life.vocabularyPractice ??= []).push(result),
        'Vocabulary practice saved.',
      ) &&
      (await this.tracker.settled())
    ) {
      this.practiced.add(word.id);
      this.feedback.set(
        correct ? 'Correct. Revision schedule updated.' : 'Keep practising. Expected: ' + expected,
      );
      this.revealed.set(true);
    } else this.feedback.set(this.life.error() || this.tracker.api.error());
    this.submitting.set(false);
  }
  answered(word: VocabularyWord) {
    return this.practiced.has(word.id);
  }
  closePractice() {
    this.voice?.abort();
    this.practiceOpen.set(false);
  }
  ngOnDestroy() {
    this.voice?.abort();
  }
}
