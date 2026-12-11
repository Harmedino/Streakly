import { VocabularyMode, VocabularyPractice, VocabularyWord } from '../models/life';
import { addDays } from './dates';

export const vocabularyModes: { value: VocabularyMode; label: string }[] = [
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'meaning', label: 'Meaning' },
  { value: 'spelling', label: 'Spelling' },
  { value: 'listening', label: 'Listening' },
  { value: 'speaking', label: 'Speaking' },
  { value: 'translation', label: 'Translation' },
  { value: 'sentence', label: 'Use in a sentence' },
  { value: 'revision', label: 'Revision' },
];

export function languageName(language: string) {
  try {
    return (
      new Intl.DisplayNames(['en'], { type: 'language' }).of(language.split('-')[0]) ?? language
    );
  } catch {
    return language;
  }
}

export function wordProgress(word: VocabularyWord, history: VocabularyPractice[]) {
  let run = 0,
    mistakes = 0,
    correct = 0;
  let last: VocabularyPractice | undefined;
  for (const item of history) {
    if (item.wordId !== word.id) continue;
    last = item;
    if (item.correct) {
      correct++;
      run++;
    } else {
      mistakes++;
      run = 0;
    }
  }
  const interval = Math.min(30, word.difficulty === 'hard' ? 2 ** Math.max(0, run - 1) : 2 ** run);
  return {
    correct,
    mistakes,
    run,
    due: last ? addDays(last.date, interval) : word.createdOn,
    mastered: run >= 4,
  };
}

export function matchVocabulary(answer: string, expected: string) {
  const clean = (value: string) =>
    value
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, '')
      .trim()
      .replace(/\s+/g, ' ');
  return expected.split(/[;/]/).some((value) => clean(value) === clean(answer));
}
