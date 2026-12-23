import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmationService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ChatMessage, Conversation, ConversationDetail, UserBrief } from '../../core/models';
import { AvatarComponent, EmptyStateComponent, FileSizePipe, TimeAgoPipe, fileIcon } from '../../shared/ui';
import { UserPickerComponent } from '../../shared/user-picker.component';
import { VoiceRecorder, isAudio } from '../../shared/voice-recorder';
import { ErrorService } from '../../core/error/error.service';

@Component({
  selector: 'app-chat',
  imports: [DatePipe, FormsModule, ButtonModule, InputTextModule, TextareaModule, DialogModule, TooltipModule, AvatarComponent, EmptyStateComponent,
    FileSizePipe, TimeAgoPipe, UserPickerComponent],
  templateUrl: './chat.component.html',
})
export class ChatComponent implements OnInit {
  id = input<string>();
  api = inject(ApiService);
  auth = inject(AuthService);
  private realtime = inject(RealtimeService);
  private router = inject(Router);
  private confirm = inject(ConfirmationService);
  private destroyRef = inject(DestroyRef);
  private scroller = viewChild<ElementRef<HTMLDivElement>>('scroller');

  conversations = signal<Conversation[]>([]);
  detail = signal<ConversationDetail | null>(null);
  messages = signal<ChatMessage[]>([]);
  hasMore = signal(true);
  typingName = signal<string | null>(null);
  sending = signal(false);
  filter = signal('');
  text = '';
  file: File | null = null;
  readonly recorder = new VoiceRecorder();
  isAudio = isAudio;
  private errors = inject(ErrorService);
  icon = fileIcon;

  // New chat dialogs
  directOpen = false;
  directPick: UserBrief | null = null;
  groupOpen = false;
  groupName = '';
  groupMembers: UserBrief[] = [];
  manageOpen = false;
  addPeople: UserBrief[] = [];

  me = computed(() => this.auth.user()?.id);
  memberIds = computed(() => this.detail()?.members.map(m => m.userId) ?? []);
  visibleConversations = computed(() => {
    const q = this.filter().toLowerCase();
    return this.conversations().filter(c => !q || c.name.toLowerCase().includes(q));
  });

  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTypingSent = 0;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.recorder.cancel(); // a recording belongs to the chat it was started in
        if (id) this.open(id); else { this.detail.set(null); this.messages.set([]); }
      });
    });
    inject(DestroyRef).onDestroy(() => this.recorder.cancel()); // release the microphone
  }

  ngOnInit() {
    this.loadConversations();
    this.realtime.message$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(m => {
      if (m.conversationId === this.id()) {
        if (!this.messages().some(x => x.id === m.id)) { this.messages.update(list => [...list, m]); this.scrollDown(); }
        if (m.sender.id !== this.me()) this.api.markRead(m.conversationId).subscribe();
        this.typingName.set(null);
      }
      this.loadConversations();
    });
    this.realtime.messageDeleted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(d =>
      this.messages.update(list => list.filter(m => m.id !== d.id)));
    this.realtime.conversationsChanged$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadConversations();
      if (this.id()) this.api.conversation(this.id()!).subscribe({ next: d => this.detail.set(d), error: () => this.router.navigate(['/chat']) });
    });
    this.realtime.typing$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(t => {
      if (t.conversationId !== this.id()) return;
      this.typingName.set(t.name);
      if (this.typingTimer) clearTimeout(this.typingTimer);
      this.typingTimer = setTimeout(() => this.typingName.set(null), 3000);
    });
  }

  loadConversations() { this.api.conversations().subscribe(c => this.conversations.set(c)); }

  open(id: string) {
    this.messages.set([]);
    this.hasMore.set(true);
    this.api.conversation(id).subscribe(d => this.detail.set(d));
    this.api.messages(id).subscribe(m => {
      this.messages.set(m);
      this.hasMore.set(m.length >= 50);
      this.scrollDown();
      this.api.markRead(id).subscribe(() => this.loadConversations());
    });
  }

  loadOlder() {
    const first = this.messages()[0];
    if (!first || !this.id()) return;
    this.api.messages(this.id()!, first.createdAt).subscribe(m => {
      this.messages.update(list => [...m, ...list]);
      this.hasMore.set(m.length >= 50);
    });
  }

  select(c: Conversation) { this.router.navigate(['/chat', c.id]); }
  back() { this.router.navigate(['/chat']); }

  onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); return; }
    if (Date.now() - this.lastTypingSent > 2000 && this.id()) { this.realtime.typing(this.id()!); this.lastTypingSent = Date.now(); }
  }

  pickFile(e: Event) {
    this.file = (e.target as HTMLInputElement).files?.[0] ?? null;
    (e.target as HTMLInputElement).value = '';
  }

  send() {
    const id = this.id();
    if (!id || (!this.text.trim() && !this.file) || this.sending()) return;
    this.sending.set(true);
    this.api.sendMessage(id, this.text.trim(), this.file).subscribe({
      next: m => {
        this.text = ''; this.file = null; this.sending.set(false);
        if (!this.messages().some(x => x.id === m.id)) this.messages.update(list => [...list, m]);
        this.scrollDown();
      },
      error: () => this.sending.set(false),
    });
  }

  deleteMessage(m: ChatMessage) {
    this.confirm.confirm({
      header: 'Delete message?', message: 'It will be removed for everyone.', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteMessage(m.id).subscribe(),
    });
  }

  startDirect() {
    if (!this.directPick) return;
    this.api.startDirect(this.directPick.id).subscribe(id => { this.directOpen = false; this.directPick = null; this.loadConversations(); this.router.navigate(['/chat', id]); });
  }

  createGroup() {
    this.api.createGroup(this.groupName, this.groupMembers.map(u => u.id)).subscribe(id => {
      this.groupOpen = false; this.groupName = ''; this.groupMembers = [];
      this.loadConversations(); this.router.navigate(['/chat', id]);
    });
  }

  addToGroup() {
    const id = this.id()!;
    this.api.updateGroup(id, { add: this.addPeople.map(u => u.id), remove: [] }).subscribe(() => { this.addPeople = []; this.open(id); });
  }

  removeFromGroup(userId: string) {
    const id = this.id()!;
    const leaving = userId === this.me();
    this.confirm.confirm({
      header: leaving ? 'Leave group?' : 'Remove member?', message: leaving ? 'You will stop receiving messages from this group.' : 'They will be removed from the group.',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.updateGroup(id, { add: [], remove: [userId] }).subscribe(() => {
        if (leaving) { this.manageOpen = false; this.back(); this.loadConversations(); } else this.open(id);
      }),
    });
  }

  /** Show a date divider when the day changes between two messages. */
  newDay(i: number) {
    const list = this.messages();
    return i === 0 || new Date(list[i - 1].createdAt).toDateString() !== new Date(list[i].createdAt).toDateString();
  }

  /** Group consecutive messages from the same person. */
  sameSender(i: number) {
    const list = this.messages();
    return i > 0 && list[i - 1].sender.id === list[i].sender.id && !this.newDay(i);
  }

  async startRecording() {
    try {
      await this.recorder.start();
    } catch (e) {
      this.errors.show((e as Error).message, 'Cannot record');
    }
  }

  cancelRecording() { this.recorder.cancel(); }

  /** Stops the recording and sends it right away, with any text that was typed. */
  async sendRecording() {
    const clip = await this.recorder.stop('Voice message');
    if (!clip) return;
    this.file = clip;
    this.send();
  }

  clock(s: number) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  isImage(m: ChatMessage) { return !!m.attachmentContentType?.startsWith('image/'); }

  private scrollDown() {
    setTimeout(() => { const el = this.scroller()?.nativeElement; if (el) el.scrollTop = el.scrollHeight; }, 30);
  }
}
