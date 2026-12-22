import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmationService } from 'primeng/api';
import { ApiService } from '../core/api.service';
import { ErrorService } from '../core/error/error.service';
import { Note } from '../core/models';
import { EmptyStateComponent, TimeAgoPipe } from '../shared/ui';

const NOTE_COLORS: Record<string, string> = {
  default: 'transparent', yellow: '#fde68a', green: '#bbf7d0', blue: '#bfdbfe', pink: '#fbcfe8', purple: '#ddd6fe',
};

/** Personal notes, opened from the top bar. Each note can hold a voice recording. */
@Component({
  selector: 'app-notes-panel',
  imports: [FormsModule, ButtonModule, InputTextModule, TextareaModule, TooltipModule, EmptyStateComponent, TimeAgoPipe],
  template: `
    <div class="flex flex-col gap-3">
      <!-- Editor -->
      <div class="card p-3 flex flex-col gap-2" [style.background]="tint(draft.color)">
        <input pInputText [(ngModel)]="draft.title" placeholder="Title" class="!border-0 !shadow-none !bg-transparent font-semibold" />
        <textarea pTextarea [(ngModel)]="draft.content" rows="4" placeholder="Write a note..." [autoResize]="true"
                  class="!border-0 !shadow-none !bg-transparent"></textarea>

        @if (recording()) {
          <div class="flex items-center gap-2 text-red-500 text-sm font-semibold">
            <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span> Recording {{ seconds() }}s
          </div>
        }
        @if (recordedUrl()) {
          <div class="flex items-center gap-2">
            <audio [src]="recordedUrl()" controls class="h-9 flex-1"></audio>
            <p-button icon="pi pi-times" [text]="true" [rounded]="true" severity="secondary" (onClick)="discardRecording()" />
          </div>
        }

        <div class="flex items-center gap-1">
          @for (c of colorKeys; track c) {
            <button type="button" (click)="draft.color = c" class="w-5 h-5 rounded-full border cursor-pointer"
                    [style.background]="c === 'default' ? 'var(--p-content-background)' : colors[c]"
                    [style.borderColor]="draft.color === c ? 'var(--p-primary-color)' : 'var(--app-border)'"></button>
          }
          <p-button [icon]="draft.isPinned ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'" [text]="true" [rounded]="true" size="small"
                    (onClick)="draft.isPinned = !draft.isPinned" [severity]="draft.isPinned ? 'primary' : 'secondary'" />
          <p-button [icon]="recording() ? 'pi pi-stop-circle' : 'pi pi-microphone'" [text]="true" [rounded]="true" size="small"
                    [severity]="recording() ? 'danger' : 'secondary'" (onClick)="recording() ? stopRecording() : startRecording()" />
          <span class="flex-1"></span>
          @if (draft.id) { <p-button label="Cancel" [text]="true" size="small" severity="secondary" (onClick)="resetDraft()" /> }
          <p-button [label]="draft.id ? 'Update' : 'Save'" size="small" icon="pi pi-check" [loading]="saving()" (onClick)="save()" />
        </div>
      </div>

      <input pInputText [(ngModel)]="search" (ngModelChange)="load()" placeholder="Search notes" class="w-full" />

      <!-- List -->
      @for (n of notes(); track n.id) {
        <div class="card p-3 card-hover cursor-pointer" [style.background]="tint(n.color)" (click)="edit(n)">
          <div class="flex items-start gap-2">
            <div class="flex-1 min-w-0">
              @if (n.title) { <div class="font-semibold truncate">{{ n.title }}</div> }
              @if (n.content) { <div class="text-sm whitespace-pre-line line-clamp-4">{{ n.content }}</div> }
            </div>
            @if (n.isPinned) { <i class="pi pi-bookmark-fill text-primary"></i> }
          </div>
          @if (n.hasAudio) {
            <div class="flex items-center gap-1 mt-2" (click)="$event.stopPropagation()">
              <audio [src]="api.noteAudioUrl(n.id, n.updatedAt ?? n.createdAt)" controls class="h-9 flex-1 min-w-0"></audio>
              <a [href]="api.noteAudioUrl(n.id, n.updatedAt ?? n.createdAt)" [attr.download]="audioFileName(n)"
                 class="p-button p-button-text p-button-rounded p-button-secondary p-button-sm p-button-icon-only no-underline"
                 pTooltip="Download recording" tooltipPosition="left" aria-label="Download recording"><i class="pi pi-download"></i></a>
              <p-button icon="pi pi-trash" [text]="true" [rounded]="true" size="small" severity="danger"
                        pTooltip="Delete recording" tooltipPosition="left" ariaLabel="Delete recording" (onClick)="removeAudio(n)" />
            </div>
          }
          <div class="flex items-center justify-between mt-2 text-xs muted">
            <span>{{ (n.updatedAt ?? n.createdAt) | timeAgo }}</span>
            <p-button icon="pi pi-trash" [text]="true" [rounded]="true" size="small" severity="danger" (onClick)="remove(n, $event)" />
          </div>
        </div>
      } @empty {
        <app-empty icon="pi pi-book" title="No notes yet" text="Jot down ideas, todos or record a voice memo." />
      }
    </div>
  `,
})
export class NotesPanelComponent implements OnInit, OnDestroy {
  api = inject(ApiService);
  private confirm = inject(ConfirmationService);
  private errors = inject(ErrorService);

  colors = NOTE_COLORS;
  colorKeys = Object.keys(NOTE_COLORS);
  notes = signal<Note[]>([]);
  saving = signal(false);
  search = '';
  draft = this.emptyDraft();

  recording = signal(false);
  seconds = signal(0);
  recordedUrl = signal<string | null>(null);
  private recordedBlob: Blob | null = null;
  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit() { this.load(); }
  ngOnDestroy() { this.stopRecording(); }

  tint(color: string) {
    return color && color !== 'default' ? `color-mix(in srgb, ${NOTE_COLORS[color]} 35%, var(--app-card))` : undefined;
  }

  load() { this.api.notes(this.search).subscribe(n => this.notes.set(n)); }

  edit(n: Note) {
    this.discardRecording();
    this.draft = { id: n.id, title: n.title ?? '', content: n.content ?? '', color: n.color, isPinned: n.isPinned };
  }

  resetDraft() { this.draft = this.emptyDraft(); this.discardRecording(); }

  save() {
    if (!this.draft.title?.trim() && !this.draft.content?.trim() && !this.recordedBlob) {
      this.errors.show('Write something or record a voice memo first.', 'Empty note');
      return;
    }
    this.saving.set(true);
    this.api.saveNote(this.draft).subscribe({
      next: id => {
        const blob = this.recordedBlob;
        if (blob) {
          this.api.uploadNoteAudio(id, blob, this.seconds()).subscribe({ next: () => this.done(), error: () => this.saving.set(false) });
        } else this.done();
      },
      error: () => this.saving.set(false),
    });
  }

  remove(n: Note, event: Event) {
    event.stopPropagation();
    this.confirm.confirm({
      header: 'Delete note?', message: 'This note will be removed.', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteNote(n.id).subscribe(() => { if (this.draft.id === n.id) this.resetDraft(); this.load(); }),
    });
  }

  /** e.g. "Sprint ideas - 2026-12-22.webm"; falls back to "Voice note" when the note has no title. */
  audioFileName(n: Note) {
    const name = (n.title?.trim() || 'Voice note').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim();
    const date = (n.updatedAt ?? n.createdAt).slice(0, 10);
    const type = n.audioContentType ?? '';
    const ext = type.includes('mp4') || type.includes('aac') ? 'm4a' : type.includes('ogg') ? 'ogg'
      : type.includes('mpeg') ? 'mp3' : type.includes('wav') ? 'wav' : 'webm';
    return `${name} - ${date}.${ext}`;
  }

  /** Deletes only the voice recording; a note with nothing else left is deleted entirely. */
  removeAudio(n: Note) {
    const onlyAudio = !n.title?.trim() && !n.content?.trim();
    this.confirm.confirm({
      header: 'Delete recording?',
      message: onlyAudio ? 'This note has nothing but the recording, so the whole note will be deleted.' : 'The voice recording will be removed. The note text stays.',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        const req = onlyAudio ? this.api.deleteNote(n.id) : this.api.deleteNoteAudio(n.id);
        req.subscribe(() => { if (onlyAudio && this.draft.id === n.id) this.resetDraft(); this.load(); });
      },
    });
  }

  async startRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.errors.show('This browser cannot record audio.', 'Recording not supported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      this.discardRecording();
      this.recorder = new MediaRecorder(stream);
      this.recorder.ondataavailable = e => chunks.push(e.data);
      this.recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        this.recordedBlob = new Blob(chunks, { type: this.recorder?.mimeType || 'audio/webm' });
        this.recordedUrl.set(URL.createObjectURL(this.recordedBlob));
      };
      this.recorder.start();
      this.recording.set(true);
      this.seconds.set(0);
      this.timer = setInterval(() => this.seconds.update(s => s + 1), 1000);
    } catch {
      this.errors.show('Allow microphone access in your browser to record a voice note.', 'Microphone blocked');
    }
  }

  stopRecording() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.recording.set(false);
  }

  discardRecording() {
    const url = this.recordedUrl();
    if (url) URL.revokeObjectURL(url);
    this.recordedUrl.set(null);
    this.recordedBlob = null;
  }

  private done() { this.saving.set(false); this.resetDraft(); this.load(); }

  private emptyDraft() {
    return { id: undefined as string | undefined, title: '', content: '', color: 'default', isPinned: false };
  }
}
