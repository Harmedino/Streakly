import { reminderTasks } from '../../../client/src/app/core/utils/series';
import { createECDH } from 'node:crypto';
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

let ready = false;
export const pushEnabled = () => ready;

export async function startPlannerPush() {
  const {
    VAPID_SUBJECT: subject,
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
  } = config;
  if (!subject || !publicKey || !privateKey) return () => {};
  try {
    const keyPair = createECDH('prime256v1');
    keyPair.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (!keyPair.getPublicKey().equals(Buffer.from(publicKey, 'base64url')))
      throw new Error('VAPID key pair does not match');
    webPush.setVapidDetails(subject, publicKey, privateKey);
  } catch {
    console.error('Streakly planner push has invalid VAPID settings.');
    return () => {};
  }
  await Promise.all([Delivery.init(), PlannerSubscription.init()]);
  ready = true;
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
          if (task.done || typeof task.schedule?.remindBefore !== 'number') continue;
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
          // A save may have changed the occurrence while this poll was claiming it.
          const latest = await Workspace.findOne({ userId: device.owner }).select('data').lean();
          const current = latest?.data as AppData | undefined;
          const currentTask = current && reminderTasks(current).find((t) => t.id === task.id);
          if (
            !current?.preferences.remindersEnabled ||
            !currentTask ||
            currentTask.done ||
            typeof currentTask.schedule?.remindBefore !== 'number' ||
            zonedTaskStart(currentTask, current.preferences.timeZone) !== start ||
            start - currentTask.schedule.remindBefore * 60000 !== due ||
            !(await PlannerSubscription.exists({ _id: device._id, owner: device.owner }))
          ) {
            await Delivery.deleteOne({ key });
            continue;
          }
          try {
            await webPush.sendNotification(
              { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
              JSON.stringify({
                plannerReminder: true,
                title: 'A scheduled task is due soon. Open Streakly for the details.',
                tag: 'planner:' + key,
                taskId: task.id,
              }),
              { TTL: 120, timeout: 5000, topic: key.slice(0, 32) },
            );
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410)
              await PlannerSubscription.deleteOne({ _id: device._id });
            else if (status === 429 || (status !== undefined && status >= 500))
              await Delivery.deleteOne({ key });
            else
              console.error(
                'Streakly planner push was rejected or delivery could not be confirmed.',
              );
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
  return () => {
    ready = false;
    clearInterval(timer);
  };
}
