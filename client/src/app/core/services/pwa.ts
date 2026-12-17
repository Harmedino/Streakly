import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
@Injectable({ providedIn: 'root' })
export class PwaService {
  private updates = inject(SwUpdate);
  readonly updateReady = signal(false);
  readonly reloadRequired = signal(false);
  private lastUpdateCheck = 0;
  private readonly checkForUpdate = () => {
    const now = Date.now();
    if (
      !this.updates.isEnabled ||
      document.visibilityState !== 'visible' ||
      !navigator.onLine ||
      now - this.lastUpdateCheck < 60_000
    )
      return;
    this.lastUpdateCheck = now;
    void this.updates.checkForUpdate().catch(() => {
      // The installed version remains available. Try again next time the app returns.
    });
  };
  readonly installPrompt = signal<InstallPrompt | null>(null);
  private beforeInstall = (e: Event) => {
    e.preventDefault();
    this.installPrompt.set(e as InstallPrompt);
  };
  private installed = () => this.installPrompt.set(null);
  constructor() {
    window.addEventListener('beforeinstallprompt', this.beforeInstall);
    window.addEventListener('appinstalled', this.installed);
    if (this.updates.isEnabled) {
      document.addEventListener('visibilitychange', this.checkForUpdate);
      window.addEventListener('online', this.checkForUpdate);
      this.updates.unrecoverable.subscribe(() => {
        this.reloadRequired.set(true);
        this.updateReady.set(true);
      });
      this.updates.versionUpdates.subscribe((event) => {
        if (event.type === 'VERSION_READY') this.updateReady.set(true);
      });
    }
  }
  async install() {
    const event = this.installPrompt();
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    this.installPrompt.set(null);
  }
  reload() {
    location.reload();
  }
  ngOnDestroy() {
    window.removeEventListener('beforeinstallprompt', this.beforeInstall);
    window.removeEventListener('appinstalled', this.installed);
    document.removeEventListener('visibilitychange', this.checkForUpdate);
    window.removeEventListener('online', this.checkForUpdate);
  }
}
