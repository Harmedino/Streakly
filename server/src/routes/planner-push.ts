import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config/index';
import { AuthRequest, protect } from '../middleware/auth';
import { ApiError } from '../middleware/errors';
import { PlannerSubscription, pushEnabled } from '../services/planner-push';
export const plannerPush = Router();
plannerPush.use(protect);
plannerPush.get('/key', (_req, res) =>
  res.json({ ok: true, data: { key: pushEnabled() ? config.VAPID_PUBLIC_KEY : '' } }),
);
plannerPush.post('/status', async (req: AuthRequest, res) => {
  const { endpoint } = z
    .object({ endpoint: z.string().max(2048) })
    .strict()
    .parse(req.body);
  const registered =
    pushEnabled() && !!(await PlannerSubscription.exists({ owner: req.owner, endpoint }));
  res.json({ ok: true, data: { registered } });
});
plannerPush.post('/subscriptions', async (req: AuthRequest, res) => {
  if (!pushEnabled())
    throw new ApiError(
      503,
      'PUSH_UNAVAILABLE',
      'Background push is not configured on this server.',
    );
  const body = z
    .object({
      endpoint: z.string().url().max(2048),
      expirationTime: z.number().nullable().optional(),
      keys: z.object({
        p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
        auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/),
      }),
    })
    .strict()
    .parse(req.body);
  const url = new URL(body.endpoint);
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !(
      host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com')
    )
  )
    throw new ApiError(422, 'PUSH_ENDPOINT', 'This browser push service is not supported.');
  const owner = req.owner!;
  if (
    (await PlannerSubscription.countDocuments({ owner })) >= 12 &&
    !(await PlannerSubscription.exists({ owner, endpoint: body.endpoint }))
  )
    throw new ApiError(422, 'PUSH_LIMIT', 'This workspace already has 12 registered devices.');
  await PlannerSubscription.updateOne(
    { endpoint: body.endpoint },
    { $set: { owner, ...body.keys } },
    { upsert: true },
  );
  res.json({ ok: true, data: null });
});
plannerPush.delete('/subscriptions', async (req: AuthRequest, res) => {
  const { endpoint } = z
    .object({ endpoint: z.string().max(2048) })
    .strict()
    .parse(req.body);
  await PlannerSubscription.deleteOne({ owner: req.owner, endpoint });
  res.json({ ok: true, data: null });
});
