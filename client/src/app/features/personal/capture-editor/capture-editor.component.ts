import { VoiceRecorder } from '../../../shared/components/voice-recorder/voice-recorder.component';
import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PersonalCapture } from '../../../core/models/life';
import { LifeService, upsert } from '../../../core/services/life';
import { Dialog } from '../../../shared/components/dialog/index';

@Component({
  selector: 'app-capture-editor',
  imports: [VoiceRecorder, FormsModule, Dialog],
  templateUrl: './capture-editor.component.html',
  styleUrl: './capture-editor.component.scss',
})
export class CaptureEditor implements OnInit, OnDestroy {
  private readonly life = inject(LifeService);
  readonly capture = input<PersonalCapture>();
  readonly close = output<void>();
  readonly state = signal('');
  readonly saving = signal(false);
  text = '';
  private savedText = '';
  private id = crypto.randomUUID().toString();
  private stamp = new Date().toISOString();
  private timer?: ReturnType<typeof setTimeout>;
  private destroyed = false;

  ngOnInit() {
    const entry = this.capture();
    if (!entry) return;
    this.text = this.savedText = entry.text;
    this.id = entry.id;
    this.stamp = entry.createdAt;
  }
  changed() {
    clearTimeout(this.timer);
    if (this.text.trim()) this.timer = setTimeout(() => void this.save(), 700);
  }
  async save(exit = false) {
    clearTimeout(this.timer);
    if (this.saving()) return;
    const text = this.text.trim();
    if (!text || text === this.savedText) {
      if (exit) this.close.emit();
      return;
    }
    this.saving.set(true);
    const tracker = this.life.tracker;
    try {
      if (tracker.api.busy()) await tracker.settled();
      const ok = this.life.commit((life) => {
        const rows = (life.captures ??= []);
        const prior = rows.find((entry) => entry.id === this.id);
        if (this.capture() && !prior) throw new Error('This capture was removed elsewhere.');
        upsert(rows, {
          id: this.id,
          text,
          createdAt: this.stamp,
          date: prior?.date ?? tracker.today(),
          updatedAt: new Date().toISOString(),
          pinned: prior?.pinned ?? false,
          archived: prior?.archived ?? false,
          convertedTo: prior?.convertedTo,
        });
      }, 'Saved to your inbox.');
      if (!ok || !(await tracker.settled())) {
        this.state.set(
          this.life.error() || tracker.api.error() || 'Could not save. Your text is still here.',
        );
        return;
      }
      this.savedText = text;
      this.state.set('Saved automatically to your inbox.');
      if (this.text.trim() !== text && !this.destroyed) this.changed();
      else if (exit) this.close.emit();
    } finally {
      this.saving.set(false);
    }
  }
  ngOnDestroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
  }
}
