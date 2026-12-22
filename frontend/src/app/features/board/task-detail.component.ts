import { Component, OnDestroy, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { TextareaModule } from 'primeng/textarea';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { TabsModule } from 'primeng/tabs';
import { SkeletonModule } from 'primeng/skeleton';
import { ConfirmationService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ErrorService } from '../../core/error/error.service';
import { CommentType, PRIORITY_META, ProjectMember, STATUS_META, TaskDetail, TaskStatus, TYPE_META } from '../../core/models';
import { AvatarComponent, FileSizePipe, TimeAgoPipe, fileIcon } from '../../shared/ui';
import { VoiceRecorder, isAudio } from '../../shared/voice-recorder';

@Component({
  selector: 'app-task-detail',
  imports: [DatePipe, FormsModule, ButtonModule, TextareaModule, SelectButtonModule, SelectModule, TabsModule, SkeletonModule,
    AvatarComponent, FileSizePipe, TimeAgoPipe],
  template: `
    @if (task(); as t) {
      @let c = t.card;
      <div class="flex flex-col gap-5">
        <!-- Title -->
        <div>
          <div class="flex items-center gap-2 text-sm muted mb-1">
            <i [class]="typeMeta[c.type].icon" [style.color]="typeMeta[c.type].color"></i>
            <span class="font-mono">{{ c.code }}</span> · <span>{{ t.projectName }}</span>
            @if (c.reDevelopmentCount) { <span class="chip bg-pink-500/10 text-pink-600"><i class="pi pi-replay"></i>{{ c.reDevelopmentCount }}× returned</span> }
          </div>
          <h2 class="text-xl font-bold m-0 leading-snug">{{ c.title }}</h2>
        </div>

        <!-- Status + moves -->
        <div class="card p-3">
          <div class="flex items-center gap-2 mb-3">
            <span class="chip text-white" [style.background]="statusMeta[c.status].color"><i [class]="statusMeta[c.status].icon"></i>{{ statusMeta[c.status].label }}</span>
            <span class="text-xs muted">Move to:</span>
          </div>
          <div class="flex flex-wrap gap-2">
            @for (s of nextStatuses(); track s) {
              <p-button size="small" [outlined]="true" [label]="statusMeta[s].label" [icon]="statusMeta[s].icon" (onClick)="move.emit(s)" />
            } @empty { <span class="text-sm muted">No further moves.</span> }
          </div>
        </div>

        <!-- People -->
        <div class="grid grid-cols-2 gap-3">
          @for (part of parts; track part.key) {
            @let person = part.key === 'developer' ? c.developer : c.tester;
            <div class="card p-3">
              <div class="text-xs muted mb-2">{{ part.label }}</div>
              @if (isLead()) {
                <p-select [options]="part.key === 'developer' ? developers() : testers()" [ngModel]="person?.id ?? null"
                          (ngModelChange)="assign(part.key, $event)" optionLabel="fullName" optionValue="userId" [showClear]="true"
                          placeholder="Unassigned" appendTo="body" size="small" styleClass="w-full" />
              } @else if (person) {
                <div class="flex items-center gap-2">
                  <app-avatar [name]="person.fullName" [src]="person.avatarUrl" [size]="1.75" />
                  <span class="text-sm font-medium truncate flex-1">{{ person.fullName }}</span>
                  @if (person.id === me()) { <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" severity="secondary" (onClick)="assign(part.key, null)" pTooltip="Release" /> }
                </div>
              } @else {
                @if (canTake(part.key)) {
                  <p-button label="Take it" icon="pi pi-hand-pointer" size="small" [text]="true" (onClick)="assign(part.key, me())" />
                } @else { <span class="text-sm muted">Unassigned</span> }
              }
            </div>
          }
        </div>

        <!-- Meta -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><div class="text-xs muted">Priority</div><i [class]="prioMeta[c.priority].icon" [style.color]="prioMeta[c.priority].color"></i> {{ c.priority }}</div>
          <div><div class="text-xs muted">Due</div>{{ c.dueDate ? (c.dueDate | date: 'd MMM y') : '—' }}</div>
          <div><div class="text-xs muted">Estimate</div>{{ c.estimatedHours ? c.estimatedHours + ' h' : '—' }}</div>
          <div><div class="text-xs muted">Created by</div>{{ t.createdBy.fullName }}</div>
        </div>

        <!-- Description -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <span class="font-semibold text-sm">Description</span>
            <span class="flex gap-1">
              <p-button icon="pi pi-pencil" label="Edit" size="small" [text]="true" (onClick)="edit.emit()" />
              @if (canDelete()) { <p-button icon="pi pi-trash" size="small" [text]="true" severity="danger" (onClick)="remove()" /> }
            </span>
          </div>
          <div class="text-sm whitespace-pre-line max-h-64 overflow-y-auto scroll-thin pr-1" [class.muted]="!t.description">{{ t.description || 'No description.' }}</div>
        </div>

        <!-- Attachments -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <span class="font-semibold text-sm">Attachments ({{ t.attachments.length }})</span>
            <div class="flex items-center gap-3">
              @if (rec.recording()) {
                <button type="button" (click)="stopRecording()" class="text-sm text-red-500 font-medium bg-transparent border-0 cursor-pointer p-0">
                  <span class="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse mr-1"></span>Stop · {{ rec.seconds() }}s
                </button>
              } @else {
                <button type="button" (click)="startRecording()" [disabled]="uploading()" class="text-sm text-primary font-medium bg-transparent border-0 cursor-pointer p-0">
                  <i class="pi pi-microphone mr-1"></i>Record
                </button>
              }
              <label class="text-sm text-primary cursor-pointer font-medium"><i class="pi pi-upload mr-1"></i>{{ uploading() ? 'Uploading...' : 'Upload' }}
                <input type="file" class="hidden" multiple (change)="upload($event)" [disabled]="uploading()" />
              </label>
            </div>
          </div>
          <div class="flex flex-col gap-1.5">
            @for (a of t.attachments; track a.id) {
              <div class="rounded-xl px-3 py-2 bg-surface-50 dark:bg-surface-800/60">
                <div class="flex items-center gap-3">
                  <i [class]="(isAudio(a.contentType) ? 'pi pi-microphone' : icon(a.fileName)) + ' text-lg text-primary'"></i>
                  <a [href]="api.attachmentUrl(a.id)" class="flex-1 min-w-0 no-underline text-[var(--p-text-color)]" target="_blank">
                    <div class="text-sm font-medium truncate">{{ a.fileName }}</div>
                    <div class="text-xs muted">{{ a.size | fileSize }} · {{ a.uploadedBy.fullName }} · {{ a.createdAt | timeAgo }}</div>
                  </a>
                  <a [href]="api.attachmentUrl(a.id)" [attr.download]="a.fileName" aria-label="Download" title="Download"
                     class="p-button p-button-text p-button-rounded p-button-secondary p-button-sm p-button-icon-only no-underline"><i class="pi pi-download"></i></a>
                  @if (a.uploadedBy.id === me() || isLead()) {
                    <p-button icon="pi pi-trash" [text]="true" [rounded]="true" size="small" severity="danger" ariaLabel="Delete" (onClick)="deleteAttachment(a.id)" />
                  }
                </div>
                @if (isAudio(a.contentType)) {
                  <audio [src]="api.attachmentUrl(a.id)" controls preload="none" class="h-9 w-full mt-2"></audio>
                }
              </div>
            }
          </div>
        </div>

        <!-- Comments & history -->
        <p-tabs value="comments">
          <p-tablist>
            <p-tab value="comments">Comments ({{ t.comments.length }})</p-tab>
            <p-tab value="history">History</p-tab>
          </p-tablist>
          <p-tabpanels class="!px-0 !bg-transparent">
            <p-tabpanel value="comments">
              <div class="flex flex-col gap-3">
                @for (cm of t.comments; track cm.id) {
                  <div class="flex gap-3">
                    <app-avatar [name]="cm.author.fullName" [src]="cm.author.avatarUrl" [size]="2" />
                    <div class="flex-1 min-w-0 rounded-2xl px-3 py-2" [class]="cm.type === 'TestReview' ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-surface-50 dark:bg-surface-800/60'">
                      <div class="flex items-center gap-2 text-xs mb-0.5">
                        <b>{{ cm.author.fullName }}</b>
                        @if (cm.type === 'TestReview') { <span class="chip bg-amber-500/20 text-amber-700 dark:text-amber-400"><i class="pi pi-search"></i>Test review</span> }
                        <span class="muted">{{ cm.createdAt | timeAgo }}</span>
                      </div>
                      <div class="text-sm whitespace-pre-line">{{ cm.content }}</div>
                    </div>
                  </div>
                }
                <div class="flex flex-col gap-2">
                  @if (canReview()) {
                    <p-selectbutton [options]="commentTypes" [(ngModel)]="commentType" optionLabel="label" optionValue="value" [allowEmpty]="false" size="small" />
                  }
                  <textarea pTextarea [(ngModel)]="comment" rows="2" [autoResize]="true"
                            [placeholder]="commentType === 'TestReview' ? 'Test overview: what you tested, what passed, what failed...' : 'Write a comment...'"></textarea>
                  <div class="flex justify-end"><p-button label="Post" icon="pi pi-send" size="small" [disabled]="!comment.trim()" (onClick)="postComment()" /></div>
                </div>
              </div>
            </p-tabpanel>
            <p-tabpanel value="history">
              <ol class="relative border-l border-[var(--app-border)] ml-3 pl-5 m-0 list-none flex flex-col gap-4">
                @for (h of t.history; track h.id) {
                  <li class="relative">
                    <span class="absolute -left-[1.68rem] top-1 w-3 h-3 rounded-full ring-4 ring-[var(--app-bg)]"
                          [style.background]="h.toStatus ? statusMeta[h.toStatus].color : 'var(--p-primary-color)'"></span>
                    <div class="text-sm">
                      <b>{{ h.actor.fullName }}</b>
                      @if (h.toStatus && h.fromStatus) { moved <b>{{ statusMeta[h.fromStatus].label }}</b> → <b>{{ statusMeta[h.toStatus].label }}</b> }
                      @else { <span class="muted">{{ h.action.toLowerCase() }}</span> }
                    </div>
                    @if (h.note) { <div class="text-sm mt-1 rounded-xl px-3 py-2 bg-surface-50 dark:bg-surface-800/60 whitespace-pre-line">{{ h.note }}</div> }
                    <div class="text-xs muted mt-0.5">{{ h.createdAt | date: 'd MMM y, HH:mm' }}</div>
                  </li>
                }
              </ol>
            </p-tabpanel>
          </p-tabpanels>
        </p-tabs>
      </div>
    } @else {
      <div class="flex flex-col gap-3"><p-skeleton height="2rem" /><p-skeleton height="6rem" /><p-skeleton height="12rem" /></div>
    }
  `,
})
export class TaskDetailComponent implements OnDestroy {
  api = inject(ApiService);
  private auth = inject(AuthService);
  private confirm = inject(ConfirmationService);
  private errors = inject(ErrorService);

  taskId = input.required<string>();
  members = input<ProjectMember[]>([]);
  flow = input<Record<TaskStatus, TaskStatus[]> | null>(null);
  /** Bumped by the board when a live update arrives, to reload. */
  refreshKey = input(0);
  changed = output<void>();
  edit = output<void>();
  move = output<TaskStatus>();
  deleted = output<void>();

  task = signal<TaskDetail | null>(null);
  uploading = signal(false);
  comment = '';
  commentType: CommentType = 'Comment';

  statusMeta = STATUS_META;
  typeMeta = TYPE_META;
  prioMeta = PRIORITY_META;
  icon = fileIcon;
  isAudio = isAudio;
  rec = new VoiceRecorder();
  parts = [{ key: 'developer' as const, label: 'Developer' }, { key: 'tester' as const, label: 'Tester' }];
  commentTypes = [{ label: 'Comment', value: 'Comment' }, { label: 'Test review', value: 'TestReview' }];

  me = computed(() => this.auth.user()?.id ?? '');
  isLead = computed(() => this.task()?.myRole === 'TeamLead');
  canReview = computed(() => this.task()?.myRole === 'Tester' || this.isLead());
  canDelete = computed(() => {
    const t = this.task();
    return !!t && (this.isLead() || (t.createdBy.id === this.me() && t.card.status === 'Assigned'));
  });
  nextStatuses = computed(() => {
    const t = this.task(); const f = this.flow();
    return t && f ? f[t.card.status] ?? [] : [];
  });
  developers = computed(() => this.members().filter(m => m.role === 'Developer' || m.role === 'TeamLead'));
  testers = computed(() => this.members().filter(m => m.role === 'Tester' || m.role === 'TeamLead'));

  constructor() {
    effect(() => { this.refreshKey(); this.load(this.taskId()); });
  }

  canTake(part: 'developer' | 'tester') {
    const role = this.task()?.myRole;
    return part === 'developer' ? role === 'Developer' : role === 'Tester';
  }

  load(id = this.taskId()) {
    this.api.task(id).subscribe(t => { this.task.set(t); if (t.myRole === 'Tester') this.commentType = 'TestReview'; });
  }

  assign(part: 'developer' | 'tester', userId: string | null) {
    this.api.assignTask(this.taskId(), part, userId).subscribe({ next: () => { this.load(); this.changed.emit(); }, error: () => this.load() });
  }

  postComment() {
    this.api.commentTask(this.taskId(), this.comment, this.commentType).subscribe(() => { this.comment = ''; this.load(); this.changed.emit(); });
  }

  upload(event: Event) {
    const files = Array.from((event.target as HTMLInputElement).files ?? []);
    if (!files.length) return;
    this.uploading.set(true);
    let left = files.length;
    const done = () => { if (--left === 0) { this.uploading.set(false); this.load(); this.changed.emit(); } };
    files.forEach(f => this.api.attachToTask(this.taskId(), f).subscribe({ next: done, error: done }));
    (event.target as HTMLInputElement).value = '';
  }

  async startRecording() {
    try { await this.rec.start(); }
    catch (e) { this.errors.show((e as Error).message, 'Cannot record'); }
  }

  async stopRecording() {
    const file = await this.rec.stop('Voice note');
    if (!file) return;
    this.uploading.set(true);
    this.api.attachToTask(this.taskId(), file).subscribe({
      next: () => { this.uploading.set(false); this.load(); this.changed.emit(); },
      error: () => this.uploading.set(false),
    });
  }

  ngOnDestroy() { this.rec.cancel(); }

  deleteAttachment(id: string) {
    this.confirm.confirm({
      header: 'Delete file?', message: 'The attachment will be removed.', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteAttachment(id).subscribe(() => { this.load(); this.changed.emit(); }),
    });
  }

  remove() {
    this.confirm.confirm({
      header: 'Delete task?', message: 'This task will be removed from the board.', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteTask(this.taskId()).subscribe(() => this.deleted.emit()),
    });
  }
}
