import { CaptureDestination } from '../models/life';
import { AppData } from '../models/tracker';

export function convertCapture(data: AppData, id: string, kind: CaptureDestination, today: string) {
  const life = data.life!;
  const item = life.captures?.find((capture) => capture.id === id);
  if (!item || item.convertedTo) throw new Error('This capture has already been organized.');
  const now = new Date().toISOString();
  const targetId = crypto.randomUUID();
  const title = item.text.trim().split(/\r?\n/)[0].slice(0, 200);
  if (kind === 'task') {
    (data.todos ??= []).push({
      id: targetId,
      title,
      scheduledDate: today,
      dueDate: '',
      done: false,
      createdAt: now,
      updatedAt: now,
    });
  } else if (kind === 'goal') {
    life.goals.push({
      id: targetId,
      title,
      description: item.text,
      category: 'Personal',
      startDate: today,
      deadline: '',
      priority: 'medium',
      progress: 0,
      status: 'active',
      milestones: [],
      activityId: '',
      savingsId: '',
      learningCategory: '',
      updatedOn: today,
    });
  } else if (kind === 'journal') {
    const journal = life.journal.find((entry) => entry.date === today);
    if (journal) {
      if (journal.format === 'html') {
        const text = item.text
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;');
        journal.content = (journal.content ?? '') + '<p>' + text.replace(/\r?\n/g, '<br>') + '</p>';
      } else journal.content = [journal.content, item.text].filter(Boolean).join('\n\n');
      journal.updatedAt = now;
    } else {
      life.journal.push({
        id: targetId,
        date: today,
        content: item.text,
        accomplished: '',
        learned: '',
        challenges: '',
        ideas: '',
        improve: '',
        tomorrow: '',
        mood: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  } else {
    life.learning.push({
      id: targetId,
      topic: title,
      description: item.text,
      category: kind === 'learning' ? 'Learning' : 'Personal',
      format: 'markdown',
      date: today,
      minutes: 0,
      resources: '',
      notes: '',
      next: '',
      activityId: '',
      createdAt: now,
      updatedAt: now,
    });
  }
  item.archived = true;
  item.convertedTo = kind;
  item.updatedAt = now;
}
