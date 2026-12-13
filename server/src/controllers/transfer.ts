import { z } from 'zod';
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import { Backup, commit, load } from '../services/workspace';
import {
  changes,
  previewTransfer,
  rollbackTransfer,
  exportFile,
  destinations,
} from '../services/transfer';

const revision = z.number().int().nonnegative();
const selection = z.array(z.string().refine((m) => Object.values(destinations).includes(m))).min(1);
function checkVersion(doc: { revision: number }, expected: number) {
  if (doc.revision !== expected)
    throw new ApiError(409, 'STALE', 'Your data changed. Refresh and preview again.');
}
function validate<T>(action: () => T) {
  try {
    return action();
  } catch (e) {
    throw new ApiError(422, 'IMPORT', e instanceof Error ? e.message : 'Invalid plan.');
  }
}
export async function history(req: AuthRequest, res: Response) {
  res.json({ ok: true, data: (await load(req.owner!)).imports });
}
export async function download(req: AuthRequest, res: Response) {
  const module = z.string().optional().parse(req.query.module);
  const doc = await load(req.owner!);
  res.json({ ok: true, data: validate(() => exportFile(doc.data, module)) });
}
export function upload(apply: boolean) {
  return async (req: AuthRequest, res: Response) => {
    const body = z
      .strictObject({
        file: z.unknown(),
        modules: selection.optional(),
        name: z.string().max(160),
        expectedRevision: revision,
        confirm: z.boolean().optional(),
      })
      .parse(req.body);
    const doc = await load(req.owner!);
    checkVersion(doc, body.expectedRevision);
    const { data, details } = validate(() => previewTransfer(body.file, doc.data, body.modules));
    const counts = Object.fromEntries(
      ['created', 'updated', 'skipped', 'failed'].map((k) => [
        k,
        details.filter((x) => x.status === k).length,
      ]),
    );
    if (!apply) {
      res.json({ ok: true, data: { details, counts } });
      return;
    }
    if (!body.confirm || !body.modules || counts.failed || !(counts.created + counts.updated))
      throw new ApiError(
        422,
        'INVALID_IMPORT',
        'Review the selected modules and correct errors before saving.',
      );
    const saved = await commit(req.owner!, doc.revision, data, 'before-import', undefined, {
      name: body.name,
      counts,
      diff: changes,
    });
    res.json({ ok: true, data: { workspace: saved, details, counts } });
  };
}
export async function undo(req: AuthRequest, res: Response) {
  const body = z
    .strictObject({
      id: z.string().regex(/^[a-f0-9]{24}$/),
      expectedRevision: revision,
      confirm: z.literal(true),
    })
    .parse(req.body);
  const doc = await load(req.owner!);
  checkVersion(doc, body.expectedRevision);
  if (!doc.imports.some((e) => e.id === body.id && !e.undone))
    throw new ApiError(404, 'MISSING', 'No active import found.');
  const backup = await Backup.findOne({ _id: body.id, userId: req.owner, reason: 'before-import' });
  if (!backup?.delta) throw new ApiError(404, 'MISSING', 'No matching backup.');
  const data = validate(() => rollbackTransfer(doc.data, backup.data, backup.delta));
  res.json({
    ok: true,
    data: await commit(req.owner!, doc.revision, data, 'before-rollback', undefined, {
      undo: body.id,
    }),
  });
}
