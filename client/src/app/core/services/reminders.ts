import { reminderTasks } from '../utils/series';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Todo } from '../models/tracker';
import { zonedTaskStart, tomorrowForTask } from '../utils/task-time';
import { todayKey } from '../utils/dates';
import { dueOn } from '../utils/streaks';
import { TrackerService } from './tracker';
@Injectable({ providedIn: 'root' })
export class ReminderService {
  tracker = inject(TrackerService);
  readonly permission = signal<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  private readonly now = signal(Date.now());
  readonly ringing = signal<Todo | null>(null);
  readonly pushState = signal('');
  private readonly played = new Set<string>();
  private readonly snoozed = new Map<string, number>();
  private audio?: AudioContext;
  private timer = window.setInterval(() => {
    this.now.set(Date.now());
    void this.check();
  }, 15000);
  readonly next = computed(
    () =>
      reminderTasks(this.tracker.data())
        .filter((task) => !task.done)
        .map((task) => ({
          task,
          start: zonedTaskStart(task, this.tracker.data().preferences.timeZone),
        }))
        .filter((item) => item.start >= this.now())
        .sort((a, b) => a.start - b.start)[0],
  );
  readonly remaining = computed(() =>
    Math.max(0, Math.ceil(((this.next()?.start ?? this.now()) - this.now()) / 60000)),
  );
  async audioPreview(choice = this.tracker.data().preferences.reminderSound ?? 'chime') {
    if (choice === 'silent' || !('AudioContext' in window)) return;
    try {
      this.audio ??= new AudioContext();
      await this.audio.resume();
      if (this.audio.state !== 'running') return;
      const ctx = this.audio;
      (choice === 'pulse' ? [540, 540, 720] : [523, 659, 784]).forEach((frequency, index) => {
        const tone = ctx.createOscillator(),
          gain = ctx.createGain();
        const start = ctx.currentTime + index * 0.18;
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.13, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
        tone.connect(gain).connect(ctx.destination);
        tone.start(start);
        tone.stop(start + 0.27);
      });
    } catch {
      /* Sound requires a browser audio gesture. */
    }
  }
  setSound(choice: 'chime' | 'pulse' | 'silent') {
    this.tracker.update((data) => {
      data.preferences.reminderSound = choice;
    });
  }
  async testNotification() {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      this.tracker.notify('Allow notifications in your browser before testing.');
      return;
    }
    await this.deliver(
      'Streakly reminder test',
      'You’ll receive reminders on this device.',
      'streakly-test',
    );
  }
  snooze(minutes: number) {
    const task = this.ringing();
    if (task) this.snoozed.set(task.id, Date.now() + minutes * 60000);
    this.ringing.set(null);
  }
  dismiss() {
    this.ringing.set(null);
  }
  finishTask() {
    const task = this.ringing();
    if (task && this.tracker.toggleTodo(task.id)) this.dismiss();
  }
  postpone() {
    const task = this.ringing();
    if (!task) return;
    const next = tomorrowForTask(task, this.tracker.today());
    if (this.tracker.editTodo(task, task.title, next.due, next.date)) this.dismiss();
  }
  async enablePush() {
    try {
      if (!this.tracker.api.enabled() || !navigator.serviceWorker || !('PushManager' in window))
        throw new Error('Background push requires a signed-in workspace and a supported browser.');
      if (this.permission() !== 'granted') await this.enable();
      if (this.permission() !== 'granted')
        throw new Error('Allow notifications in your browser first.');
      const { key } = await this.tracker.api.request<{ key: string }>('/push/key');
      if (!key) throw new Error('Background push is not configured on this server.');
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active)
        throw new Error('Open the installed or production web app to enable background push.');
      const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
        char.charCodeAt(0),
      );
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        }));
      await this.tracker.api.request('/push/subscriptions', 'POST', subscription.toJSON());
      this.pushState.set('Background notifications are enabled on this device.');
    } catch (error) {
      this.pushState.set((error as Error).message);
    }
  }
  private async deliver(title: string, body: string, tag: string) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration)
        await registration.showNotification(title, { body, tag, icon: '/icons/icon-192.png' });
      else new Notification(title, { body, tag, icon: '/icons/icon-192.png' });
    } catch {
      /* The in-app reminder remains available. */
    }
  }
  async enable() {
    if (typeof Notification !== 'undefined') {
      try {
        this.permission.set(await Notification.requestPermission());
      } catch {
        this.permission.set('denied');
      }
    }
    this.tracker.update((d) => {
      d.preferences.remindersEnabled = true;
      d.preferences.timeZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
    });
    void this.audioPreview();
    this.check();
  }
  disable() {
    this.tracker.update((d) => (d.preferences.remindersEnabled = false));
  }
  async check(now = new Date()) {
    if (!this.tracker.data().preferences.remindersEnabled) return;
    const timestamp = now.getTime();
    for (const task of reminderTasks(this.tracker.data())) {
      if (this.ringing() || task.done || task.schedule?.remindBefore === undefined) continue;
      const start = zonedTaskStart(task, this.tracker.data().preferences.timeZone);
      const listed = start - task.schedule.remindBefore * 60000;
      const snooze = this.snoozed.get(task.id);
      const due = snooze ?? listed;
      const key = task.id + ':' + due;
      if (
        !Number.isFinite(due) ||
        due > timestamp ||
        timestamp - due > 120000 ||
        this.played.has(key)
      )
        continue;
      this.played.add(key);
      this.snoozed.delete(task.id);
      this.ringing.set(task);
      void this.audioPreview();
      // A background subscription owns system notifications, while the open app supplies the banner.
      const registration = await navigator.serviceWorker?.getRegistration();
      if (!(await registration?.pushManager?.getSubscription()?.catch(() => null)))
        await this.deliver('Planner reminder', task.title, 'planner:' + task.id + ':' + start);
    }
    const zone = this.tracker.data().preferences.timeZone;
    const today = todayKey(zone, now),
      time = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        hourCycle: 'h23',
        hour: '2-digit',
        minute: '2-digit',
      }).format(now);
    for (const a of this.tracker.active()) {
      const key = a.id + ':' + today;
      if (
        !a.reminder ||
        a.reminder > time ||
        !dueOn(a, this.tracker.data().completions, today) ||
        this.tracker.completed(a, today) ||
        this.tracker.data().reminderLog?.includes(key)
      )
        continue;
      // Storage's compare-before-write prevents two stale tabs from both claiming a reminder.
      if (
        !this.tracker.update((d) => {
          d.reminderLog = [...(d.reminderLog ?? []).filter((x) => x.endsWith(today)), key];
        })
      )
        continue;
      this.tracker.notify('A little reminder: ' + a.name);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          const registration = await navigator.serviceWorker?.getRegistration();
          if (registration)
            await registration.showNotification('A little moment for you', {
              body: a.name,
              tag: key,
              icon: '/icons/icon-192.png',
            });
          else
            new Notification('A little moment for you', {
              body: a.name,
              tag: key,
              icon: '/icons/icon-192.png',
            });
        } catch {
          /* The in-app reminder above remains available. */
        }
      }
    }
  }
  ngOnDestroy() {
    clearInterval(this.timer);
    void this.audio?.close();
  }
}
