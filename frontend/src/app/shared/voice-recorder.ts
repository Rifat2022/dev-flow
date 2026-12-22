import { signal } from '@angular/core';

/**
 * Small wrapper around MediaRecorder. One instance per component:
 *   await rec.start();  ...  const file = await rec.stop('Voice note');
 * start() throws a user-friendly Error when the browser or the user blocks the microphone.
 */
export class VoiceRecorder {
  readonly recording = signal(false);
  readonly seconds = signal(0);

  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  async start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record audio.');
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      throw new Error('Allow microphone access in your browser to record.');
    }
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = e => e.data.size && this.chunks.push(e.data);
    this.recorder.start();
    this.recording.set(true);
    this.seconds.set(0);
    this.timer = setInterval(() => this.seconds.update(s => s + 1), 1000);
  }

  /** Stops and returns the clip as a File named "<name> <time>.<ext>", or null when nothing was recorded. */
  stop(name = 'Voice note'): Promise<File | null> {
    return new Promise(resolve => {
      const rec = this.recorder;
      this.cleanupTimer();
      if (!rec || rec.state !== 'recording') { this.release(); resolve(null); return; }
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type });
        this.release();
        if (!blob.size) { resolve(null); return; }
        const ext = type.includes('mp4') || type.includes('aac') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '-');
        resolve(new File([blob], `${name} ${stamp}.${ext}`, { type }));
      };
      rec.stop();
    });
  }

  /** Stops without keeping anything (e.g. when the dialog closes). */
  cancel() {
    this.cleanupTimer();
    if (this.recorder?.state === 'recording') { this.recorder.onstop = null; this.recorder.stop(); }
    this.release();
  }

  private cleanupTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private release() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.recorder = null;
    this.recording.set(false);
  }
}

export const isAudio = (contentType?: string | null) => !!contentType && contentType.startsWith('audio/');
