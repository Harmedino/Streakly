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
  readonly pushBusy = signal(false);
  readonly pushAvailable = signal(false);
  private pushSetup?: {
    manager: PushManager;
    key: Uint8Array<ArrayBuffer>;
    subscription: PushSubscription | null;
  };
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible' && this.pushState()) void this.refreshPush();
  };
  constructor() {
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private readonly played = new Set<string>();
  private readonly snoozed = new Map<string, { listed: number; due: number }>();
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
      'This tests notification display while Streakly is open.',
      'streakly-test',
    );
  }
  snooze(minutes: number) {
    const task = this.ringing();
    if (task) {
      const listed = this.scheduledReminder(task);
      if (Number.isFinite(listed))
        this.snoozed.set(task.id, { listed, due: Date.now() + minutes * 60000 });
    }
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
  async refreshPush() {
    if (this.pushBusy()) return;
    this.pushBusy.set(true);
    try {
      await this.readPushStatus();
    } catch {
      this.pushState.set('Could not check background notifications. Try again when connected.');
    } finally {
      this.pushBusy.set(false);
    }
  }
  private async readPushStatus() {
    this.pushSetup = undefined;
    this.pushAvailable.set(false);
    this.permission.set(
      typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
    );
    if (this.permission() === 'denied') {
      this.pushState.set(
        'Notification permission was denied. Allow Streakly notifications in your device or browser settings.',
      );
      return;
    }
    if (!this.tracker.api.user()) {
      this.pushState.set('Sign in to check background notifications.');
      return;
    }
    const { key } = await this.tracker.api.request<{ key: string }>('/push/key');
    if (!key) {
      this.pushState.set('Background push is not configured on this server.');
      return;
    }
    if (!navigator.serviceWorker || this.permission() === 'unsupported') {
      this.pushState.set(
        'Background notifications are unavailable here. On iPhone, open Streakly from the Home Screen on iOS 16.4 or later.',
      );
      return;
    }
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active || !registration.pushManager) {
      this.pushState.set(
        'Background notifications are unavailable here. On iPhone, open Streakly from the Home Screen. If already installed, reload while online.',
      );
      return;
    }
    const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
      char.charCodeAt(0),
    );
    let subscription = await registration.pushManager.getSubscription();
    const existingKey = subscription?.options.applicationServerKey;
    if (existingKey && !bytes.every((byte, index) => byte === new Uint8Array(existingKey)[index])) {
      await subscription?.unsubscribe();
      subscription = null;
    }
    this.pushSetup = { manager: registration.pushManager, key: bytes, subscription };
    if (subscription && this.permission() === 'granted') {
      const { registered } = await this.tracker.api.request<{ registered: boolean }>(
        '/push/status',
        'POST',
        { endpoint: subscription.endpoint },
      );
      if (registered) {
        this.pushAvailable.set(true);
        this.pushState.set(
          this.tracker.data().preferences.remindersEnabled
            ? 'Background notifications are enabled on this device.'
            : 'This device is registered. Turn on reminders to receive scheduled notifications.',
        );
        return;
      }
    }
    this.pushState.set('Background notifications are off on this device.');
  }
  async enablePush() {
    const setup = this.pushSetup;
    if (!setup || this.pushBusy()) return;
    this.pushBusy.set(true);
    try {
      // Call subscribe directly from the tap. Installed iOS web apps require a user gesture.
      const subscription =
        setup.subscription ??
        (await setup.manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: setup.key,
        }));
      await this.tracker.api.request('/push/subscriptions', 'POST', subscription.toJSON());
      this.enable();
      if (!(await this.tracker.settled())) throw new Error('Could not save reminder settings.');
      await this.readPushStatus();
    } catch {
      this.permission.set(Notification.permission);
      this.pushAvailable.set(false);
      this.pushState.set(
        this.permission() === 'denied'
          ? 'Notification permission was denied. Allow Streakly notifications in your device or browser settings.'
          : 'Could not enable background notifications on this device. Refresh the status and try again.',
      );
    } finally {
      this.pushBusy.set(false);
    }
  }
  canEnablePush() {
    return !!this.pushSetup && this.permission() !== 'denied';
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
  enable() {
    this.tracker.update((d) => {
      d.preferences.remindersEnabled = true;
      d.preferences.timeZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
    });
    void this.audioPreview();
    void this.check();
    if (this.pushAvailable() && !this.pushBusy()) void this.refreshPush();
  }
  disable() {
    this.tracker.update((d) => (d.preferences.remindersEnabled = false));
    this.dismiss();
    if (this.pushAvailable()) void this.refreshPush();
  }
  private scheduledReminder(task: Todo) {
    const start = zonedTaskStart(task, this.tracker.data().preferences.timeZone);
    return start - (task.schedule?.remindBefore ?? NaN) * 60000;
  }
  async check(now = new Date()) {
    if (!this.tracker.data().preferences.remindersEnabled) {
      this.dismiss();
      this.snoozed.clear();
      return;
    }
    const timestamp = now.getTime();
    const tasks = reminderTasks(this.tracker.data());
    const ringing = this.ringing();
    if (ringing) {
      const updated = tasks.find((task) => task.id === ringing.id);
      if (
        !updated ||
        updated.done ||
        this.scheduledReminder(updated) !== this.scheduledReminder(ringing)
      )
        this.dismiss();
    }
    for (const [id, snooze] of this.snoozed) {
      const task = tasks.find((item) => item.id === id);
      if (!task || task.done || this.scheduledReminder(task) !== snooze.listed)
        this.snoozed.delete(id);
    }
    for (const task of tasks) {
      if (this.ringing() || task.done || task.schedule?.remindBefore === undefined) continue;
      const due = this.snoozed.get(task.id)?.due ?? this.scheduledReminder(task);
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
      // The scheduler owns Planner system notifications. The open app shows an inline alarm.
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
    document.removeEventListener('visibilitychange', this.onVisible);
    clearInterval(this.timer);
    void this.audio?.close();
  }
}
