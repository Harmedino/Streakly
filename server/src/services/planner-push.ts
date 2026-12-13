import { reminderTasks } from '../../../client/src/app/core/utils/series';
import mongoose, { Schema } from 'mongoose';
import webPush from 'web-push';
import type { AppData } from '../../../client/src/app/core/models/tracker';
import { zonedTaskStart } from '../../../client/src/app/core/utils/task-time';
import { config } from '../config/index';
import { Workspace } from '../models/index';
import { digest } from './auth';

const subscriptionSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  p256dh: { type: String, required: true },
  auth: { type: String, required: true },
});
export const PlannerSubscription = mongoose.model('PlannerSubscription', subscriptionSchema);
const deliverySchema = new Schema({
  key: { type: String, required: true, unique: true },
  expireAt: { type: Date, required: true, expires: 0 },
});
const Delivery = mongoose.model('PlannerDelivery', deliverySchema);

export const pushEnabled = () =>
  !!(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY && config.VAPID_SUBJECT);

export async function startPlannerPush() {
  if (!pushEnabled()) return () => {};
  webPush.setVapidDetails(
    config.VAPID_SUBJECT!,
    config.VAPID_PUBLIC_KEY!,
    config.VAPID_PRIVATE_KEY!,
  );
  await Promise.all([Delivery.init(), PlannerSubscription.init()]);
  let active = false;
  const poll = async () => {
    if (active) return;
    active = true;
    try {
      for await (const device of PlannerSubscription.find().cursor()) {
        const workspace = await Workspace.findOne({ userId: device.owner }).select('data').lean();
        const data = workspace?.data as AppData | undefined;
        if (!data?.preferences.remindersEnabled || !data.preferences.timeZone) continue;
        const now = Date.now();
        for (const task of reminderTasks(data)) {
          if (task.done || task.schedule?.remindBefore === undefined) continue;
          const start = zonedTaskStart(task, data.preferences.timeZone);
          const due = start - task.schedule.remindBefore * 60000;
          if (!Number.isFinite(due) || due > now || now - due > 120000) continue;
          const key = digest(device.endpoint + ':' + task.id + ':' + due);
          try {
            await Delivery.create({ key, expireAt: new Date(now + 7 * 86400000) });
          } catch (error) {
            if ((error as { code?: number }).code === 11000) continue;
            throw error;
          }
          try {
            await webPush.sendNotification(
              { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
              JSON.stringify({
                plannerReminder: true,
                title: 'A scheduled task is due soon. Open Streakly for the details.',
                tag: 'planner:' + task.id + ':' + start,
              }),
              { TTL: 120, timeout: 5000 },
            );
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410)
              await PlannerSubscription.deleteOne({ _id: device._id });
            else await Delivery.deleteOne({ key });
          }
        }
      }
    } catch {
      console.error('Streakly could not check planner push reminders.');
    } finally {
      active = false;
    }
  };
  const timer = setInterval(() => void poll(), 20000);
  void poll();
  return () => clearInterval(timer);
}
