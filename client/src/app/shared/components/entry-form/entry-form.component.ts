import { signal } from '@angular/core';
import { recognitionEngine, Recognizer } from '../../../core/utils/speech';
import { Component, OnInit, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api';
import { Dialog } from '../dialog/index';
export interface FormField {
  key: string;
  label: string;
  type?:
    'text' | 'textarea' | 'date' | 'month' | 'number' | 'url' | 'color' | 'select' | 'checkbox';
  required?: boolean;
  advanced?: boolean;
  maxLength?: number;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  hint?: string;
  suggestions?: string[];
  showWhen?: { key: string; value: string };
  options?: { value: string; label: string }[];
}
export type FormValues = Record<string, string | number | boolean>;
@Component({
  selector: 'app-entry-form',
  imports: [FormsModule, Dialog],
  templateUrl: './entry-form.component.html',
  styleUrl: './entry-form.component.scss',
})
export class EntryForm implements OnInit {
  api = inject(ApiService);
  title = input.required<string>();
  fields = input.required<FormField[]>();
  initial = input<FormValues>({});
  error = input('');
  submitLabel = input('Save record');
  save = output<FormValues>();
  close = output<void>();
  values: FormValues = {};
  more = false;
  hasOptions() {
    return this.fields().some((f) => f.advanced);
  }
  hasAmount = (f: FormField) => f.key === 'amount';
  speech = recognitionEngine();
  recording = signal(false);
  private mic?: Recognizer;
  ngOnDestroy() {
    this.mic?.abort();
  }
  dictate() {
    if (this.recording()) {
      this.mic?.stop();
      return;
    }
    if (!this.speech) return;
    const mic = (this.mic = new this.speech());
    mic.lang = navigator.language;
    mic.interimResults = false;
    mic.onresult = (e) => {
      this.values = {
        ...this.values,
        description: [this.values['description'], e.results[e.resultIndex][0].transcript]
          .filter(Boolean)
          .join(' '),
      };
      this.recording.set(false);
    };
    mic.onerror = () => {
      this.localError = 'Dictation unavailable. Type the note instead.';
      this.recording.set(false);
    };
    mic.onend = () => this.recording.set(false);
    try {
      mic.start();
      this.recording.set(true);
    } catch {
      this.localError = 'Cannot start dictation.';
    }
  }
  localError = '';
  ngOnInit() {
    for (const f of this.fields())
      this.values[f.key] = this.initial()[f.key] ?? (f.type === 'checkbox' ? false : '');
  }
  visible(field: FormField) {
    return !field.showWhen || this.values[field.showWhen.key] === field.showWhen.value;
  }
  submit() {
    if (
      this.fields().some(
        (f) =>
          this.visible(f) &&
          f.required &&
          f.type !== 'checkbox' &&
          !String(this.values[f.key] ?? '').trim(),
      )
    ) {
      this.localError = 'Complete the required fields.';
      return;
    }
    this.localError = '';
    this.save.emit({ ...this.values });
  }
}
