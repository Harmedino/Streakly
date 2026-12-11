import { KnowledgeAttempt, LearningEntry } from '../models/life';
import { addDays } from './dates';

export type KnowledgeMode = 'choice' | 'blank' | 'true-false' | 'flashcards' | 'written';

export interface KnowledgeQuestion {
  noteId: string;
  topic: string;
  prompt: string;
  answer: string;
  explanation: string;
  options?: string[];
}

export function nextRevision(note: LearningEntry, attempts: KnowledgeAttempt[]) {
  const results = attempts
    .filter((attempt) => attempt.results.some((result) => result.noteId === note.id))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!results.length) return note.date;
  let correct = 0;
  for (const attempt of results) {
    if (attempt.results.some((result) => result.noteId === note.id && !result.correct)) break;
    correct++;
  }
  return addDays(results[0].date, correct ? Math.min(30, 2 ** correct) : 1);
}

export const normalizeAnswer = (answer: string) =>
  answer.trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();

export function buildQuestions(
  notes: LearningEntry[],
  mode: KnowledgeMode,
  random = Math.random,
): KnowledgeQuestion[] {
  const excerpts = notes.flatMap((note) => {
    const plain = [note.description, note.notes]
      .join(' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const excerpt =
      plain.match(/^[^.!?。！？]{8,240}(?:[.!?。！？]|$)/u)?.[0] ?? plain.slice(0, 160);
    const words = [...new Set(excerpt.match(/[\p{L}\p{M}]{4,}/gu) ?? [])].sort(
      (a, b) => b.length - a.length,
    );
    const otherWords = plain.match(/[\p{L}\p{M}]{4,}/gu) ?? [];
    return words.length ? [{ note, excerpt, word: words[0], words: otherWords }] : [];
  });
  return excerpts.slice(0, 10).map(({ note, excerpt, word, words }) => {
    const topic = note.topic || note.category || 'Untitled note';
    const base = { noteId: note.id, topic, explanation: excerpt, answer: word };
    if (mode === 'flashcards' || mode === 'written')
      return {
        ...base,
        prompt:
          'Recall one key idea from “' + topic + '”. Compare your answer with the note excerpt.',
        answer: excerpt,
      };
    const blank = excerpt.replace(word, '_____');
    const distractors = [
      ...new Map(
        [
          ...excerpts.filter((entry) => entry.note.id !== note.id).map((entry) => entry.word),
          ...words,
        ]
          .filter((candidate) => !normalizeAnswer(excerpt).includes(normalizeAnswer(candidate)))
          .map((candidate) => [normalizeAnswer(candidate), candidate]),
      ).values(),
    ].slice(0, 3);
    if (mode === 'choice') {
      const variant = word.slice(0, -1);
      if (!distractors.length) distractors.push(variant);
      const options = [...distractors];
      options.splice(Math.floor(random() * (options.length + 1)), 0, word);
      return { ...base, prompt: blank, options };
    }
    if (mode === 'true-false') {
      const falseCandidate = distractors[0] ?? [...word].reverse().join('');
      const correct = normalizeAnswer(falseCandidate) === normalizeAnswer(word) || random() < 0.5;
      return {
        ...base,
        prompt:
          'Does this statement match your note? ' +
          (correct ? excerpt : excerpt.replace(word, falseCandidate)),
        answer: correct ? 'True' : 'False',
        options: ['True', 'False'],
      };
    }
    return { ...base, prompt: blank };
  });
}
