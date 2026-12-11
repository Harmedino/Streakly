import { Router } from 'express';
import { z } from 'zod';
import type { AppData } from '../../../client/src/app/core/models/tracker';
import { AuthRequest, protect } from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import { Workspace } from '../models/index';
import { digest as slotFor } from '../services/auth';
import { load } from '../services/workspace';
import { cleanRichText } from '../utils/rich-text';

interface Draft {
  title: string;
  content: string;
  format?: 'html' | 'markdown';
  baseVersion?: string;
}

const noteQuery = z.string().min(1).max(100).optional();
const resetError = () =>
  new ApiError(
    409,
    'DRAFT_RESET',
    'This workspace changed. Reopen the editor to continue saving drafts.',
  );
const noteVersion = (data: AppData, id: string) => {
  const note = data.life?.learning.find((entry) => entry.id === id);
  if (!note) throw new ApiError(404, 'NOTE_MISSING', 'This note no longer exists.');
  return note.updatedAt ?? note.createdAt ?? '';
};

export const drafts = Router();
drafts.use(protect);
drafts.get('/learning', async (req: AuthRequest, res) => {
  const note = noteQuery.parse(req.query.note);
  const workspace = await load(req.owner!);
  if (note) noteVersion(workspace.data as AppData, note);
  const d = note
    ? (workspace.noteDrafts as Record<string, Draft> | undefined)?.[slotFor(note)]
    : (workspace.draft as Draft | null);
  res.json({
    ok: true,
    data: {
      epoch: workspace.draftEpoch ?? 0,
      title: d?.title ?? '',
      content: d?.content ?? '',
      format: d?.format ?? 'markdown',
      baseVersion: d?.baseVersion,
    },
  });
});
drafts.put('/learning', async (req: AuthRequest, res) => {
  const note = noteQuery.parse(req.query.note);
  const { epoch, ...draft } = z
    .object({
      epoch: z.number().int().nonnegative(),
      title: z.string().max(200),
      content: z.string().max(50000),
      format: z.enum(['html', 'markdown']).optional(),
      baseVersion: z.string().max(50).optional(),
    })
    .strict()
    .parse(req.body);
  if (draft.format === 'html') draft.content = cleanRichText(draft.content);
  if (note) {
    const workspace = await load(req.owner!);
    if (
      workspace.draftEpoch !== epoch ||
      draft.baseVersion !== noteVersion(workspace.data as AppData, note)
    )
      throw resetError();
    const path = 'noteDrafts.' + slotFor(note);
    const result = await Workspace.updateOne(
      {
        userId: req.owner!,
        revision: workspace.revision,
        draftEpoch: epoch,
        $or: [
          { [path]: { $exists: true } },
          { $expr: { $lt: [{ $size: { $objectToArray: { $ifNull: ['$noteDrafts', {}] } } }, 24] } },
        ],
      },
      { $set: { [path]: draft } },
    );
    if (!result.matchedCount)
      throw new ApiError(
        409,
        'DRAFT_CONFLICT',
        'The workspace changed or holds 24 edit drafts. Save a draft as a note before creating another.',
      );
  } else {
    const result = await Workspace.updateOne(
      { userId: req.owner!, draftEpoch: epoch },
      { $set: { draft } },
    );
    if (!result.matchedCount) throw resetError();
  }
  res.json({ ok: true, data: null });
});
drafts.delete('/learning', async (req: AuthRequest, res) => {
  const note = noteQuery.parse(req.query.note);
  const { epoch, baseVersion } = z
    .object({ epoch: z.number().int().nonnegative(), baseVersion: z.string().max(50).optional() })
    .strict()
    .parse(req.body);
  const path = note ? 'noteDrafts.' + slotFor(note) : 'draft';
  const result = await Workspace.updateOne(
    {
      userId: req.owner!,
      draftEpoch: epoch,
      ...(note ? { [path + '.baseVersion']: baseVersion ?? '' } : {}),
    },
    { $unset: { [path]: 1 } },
  );
  // A saved edit can race with a newer draft. Leave the newer draft available.
  if (!result.matchedCount && !note) throw resetError();
  res.json({ ok: true, data: null });
});

const journalDrafts = z
  .object({
    epoch: z.number().int().nonnegative(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    content: z.string().max(50000),
    format: z.literal('html').optional(),
    version: z.string().max(50),
    voiceId: z
      .string()
      .regex(/^[a-f0-9]{24}$/)
      .nullable()
      .optional(),
  })
  .strict();

drafts.get('/journal/:date', async (req: AuthRequest, res) => {
  const date = journalDrafts.shape.date.parse(req.params.date);
  const workspace = await load(req.owner!);
  const saved = (
    workspace.journalDrafts as
      Record<string, { content: string; format?: 'html'; version: string }> | undefined
  )?.[date];
  res.json({ ok: true, data: { epoch: workspace.draftEpoch ?? 0, ...saved } });
});
drafts.put('/journal/:date', async (req: AuthRequest, res) => {
  const { epoch, date, content, version, format, voiceId } = journalDrafts.parse(req.body);
  if (req.params.date !== date) throw resetError();
  const workspace = await load(req.owner!);
  const current = (workspace.data as AppData).life?.journal.find((entry) => entry.date === date);
  if ((current?.updatedAt ?? '') !== version) throw resetError();
  const path = 'journalDrafts.' + date;
  const result = await Workspace.updateOne(
    {
      userId: req.owner!,
      revision: workspace.revision,
      draftEpoch: epoch,
      $or: [
        { [path]: { $exists: true } },
        {
          $expr: { $lt: [{ $size: { $objectToArray: { $ifNull: ['$journalDrafts', {}] } } }, 14] },
        },
      ],
    },
    {
      $set: {
        [path]: {
          content: format === 'html' ? cleanRichText(content) : content,
          version,
          ...(format ? { format } : {}),
          ...(voiceId !== undefined ? { voiceId } : {}),
        },
      },
    },
  );
  if (!result.matchedCount)
    throw new ApiError(
      409,
      'JOURNAL_DRAFT',
      'The workspace changed or already holds 14 journal drafts.',
    );
  res.json({ ok: true, data: null });
});
drafts.delete('/journal/:date', async (req: AuthRequest, res) => {
  const date = journalDrafts.shape.date.parse(req.params.date);
  const { epoch, version } = journalDrafts.pick({ epoch: true, version: true }).parse(req.body);
  const path = 'journalDrafts.' + date;
  await Workspace.updateOne(
    { userId: req.owner!, draftEpoch: epoch, [path + '.version']: version },
    { $unset: { [path]: 1 } },
  );
  res.json({ ok: true, data: null });
});
