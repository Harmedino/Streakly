import { Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api';
import { Recognizer, recognitionEngine } from '../../../core/utils/speech';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog.component';
import { Icon } from '../icon/icon.component';

interface SavedRecording {
  id: string;
  createdAt: string;
  originalTranscript: string;
}

@Component({
  selector: 'app-voice-recorder',
  imports: [FormsModule, ConfirmDialog, Icon],
  templateUrl: './voice-recorder.component.html',
  styleUrl: './voice-recorder.component.scss',
})
export class VoiceRecorder implements OnDestroy {
  private readonly api = inject(ApiService);
  readonly expanded = input(false);
  readonly transcript = output<string>();
  readonly recordingSaved = output<string>();
  readonly recordingRemoved = output<string>();
  readonly active = signal(false);
  readonly paused = signal(false);
  readonly seconds = signal(0);
  readonly audio = signal('');
  readonly error = signal('');
  readonly listening = signal(false);
  readonly micSupported =
    typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  readonly speechSupported = !!recognitionEngine();
  readonly library = signal<SavedRecording[] | null>(null);
  readonly deleting = signal<string | null>(null);
  readonly saving = signal(false);
  readonly savedId = signal('');
  readonly originalReady = signal(false);
  readonly loggedIn = this.api.user;
  consent = false;
  language = navigator.language || 'en-GB';
  text = '';
  private original = '';
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private blob?: Blob;
  private recognizer?: Recognizer;
  private clock?: ReturnType<typeof setInterval>;
  private destroyed = false;
  private pending = false;

  async start() {
    if (!this.micSupported || this.pending || this.active()) return;
    this.pending = true;
    this.error.set('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (this.destroyed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 64000,
      });
      const chunks: Blob[] = [];
      let bytes = 0;
      this.clearAudio();
      this.recorder = recorder;
      recorder.ondataavailable = ({ data }) => {
        if (!data.size) return;
        bytes += data.size;
        if (bytes <= 5 * 1024 * 1024) chunks.push(data);
        else this.stop();
      };
      recorder.onerror = () => {
        this.error.set('Recording was interrupted. Start a new recording to retry.');
        this.stop();
      };
      recorder.onstop = () => {
        this.stopTracks();
        if (this.destroyed) return;
        this.active.set(false);
        this.paused.set(false);
        if (bytes > 5 * 1024 * 1024) {
          this.error.set('This audio exceeded the 5 MB limit. Keep the next recording shorter.');
          return;
        }
        if (!chunks.length) return;
        this.blob = new Blob(chunks, { type: recorder.mimeType.split(';')[0] || 'audio/webm' });
        this.audio.set(URL.createObjectURL(this.blob));
      };
      recorder.start(500);
      this.active.set(true);
      this.seconds.set(0);
      this.clock = setInterval(() => {
        if (recorder.state !== 'recording') return;
        this.seconds.update((seconds) => seconds + 1);
        if (this.seconds() >= 120) this.stop();
      }, 1000);
    } catch {
      this.stopTracks();
      this.error.set('Microphone access failed. Check this site’s permission and try again.');
    } finally {
      this.pending = false;
    }
  }
  togglePause() {
    const recorder = this.recorder;
    if (recorder?.state === 'recording') {
      recorder.pause();
      this.paused.set(true);
    } else if (recorder?.state === 'paused') {
      recorder.resume();
      this.paused.set(false);
    }
  }
  stop() {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }
  private stopTracks() {
    clearInterval(this.clock);
    this.stream?.getTracks().forEach((track) => track.stop());
  }
  clearAudio() {
    if (this.audio().startsWith('blob:')) URL.revokeObjectURL(this.audio());
    this.audio.set('');
    this.blob = undefined;
    this.savedId.set('');
  }
  transcribe() {
    const Engine = recognitionEngine();
    if (!Engine || !this.consent || this.listening()) return;
    this.error.set('');
    const engine = (this.recognizer = new Engine());
    engine.lang = this.language;
    engine.continuous = true;
    engine.interimResults = false;
    engine.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        if (!result.isFinal) continue;
        const value = result[0].transcript.trim();
        this.original = [this.original, value].filter(Boolean).join(' ').slice(0, 5000);
        this.originalReady.set(!!this.original);
        this.text = [this.text, value].filter(Boolean).join(' ').slice(0, 5000);
      }
    };
    engine.onerror = (event) => {
      if (event.error !== 'aborted')
        this.error.set(
          'Speech recognition ended: ' + event.error + '. Your audio recording is still separate.',
        );
      this.listening.set(false);
    };
    engine.onend = () => this.listening.set(false);
    try {
      engine.start();
      this.listening.set(true);
    } catch {
      this.error.set(
        'Speech recognition could not start. Try dictation from your device keyboard.',
      );
    }
  }
  stopSpeech() {
    this.recognizer?.stop();
  }
  async saveAudio() {
    if (!this.blob || !this.loggedIn() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      let id = this.savedId();
      if (!id) {
        const response = await fetch('/api/voice', {
          method: 'POST',
          credentials: 'same-origin',
          signal: AbortSignal.timeout(20000),
          headers: { 'Content-Type': this.blob.type, 'X-CSRF-Token': this.api.csrf },
          body: this.blob,
        });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error?.message || 'Could not save the recording.');
        id = value.data.id;
        this.savedId.set(id);
      }
      if (this.original) {
        await this.api.request('/voice/' + id, 'PATCH', { originalTranscript: this.original });
        this.original = '';
        this.originalReady.set(false);
      }
      this.recordingSaved.emit(id);
      await this.loadLibrary();
    } catch (error) {
      this.error.set((error as Error).message);
    } finally {
      this.saving.set(false);
    }
  }
  async loadLibrary() {
    try {
      this.library.set(await this.api.request<SavedRecording[]>('/voice'));
    } catch (error) {
      this.error.set((error as Error).message);
    }
  }
  play(row: SavedRecording) {
    this.clearAudio();
    this.audio.set('/api/voice/' + row.id + '/audio');
    this.text = row.originalTranscript;
    this.original = '';
    this.originalReady.set(false);
  }
  async remove() {
    const id = this.deleting();
    if (!id) return;
    try {
      await this.api.request('/voice/' + id, 'DELETE', {});
      if (this.audio().includes(id) || this.savedId() === id) this.clearAudio();
      this.recordingRemoved.emit(id);
      this.deleting.set(null);
      await this.loadLibrary();
    } catch (error) {
      this.error.set((error as Error).message);
    }
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.recognizer?.abort();
    this.stop();
    this.stopTracks();
    this.clearAudio();
  }
}
