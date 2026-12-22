import { Component, OnDestroy, computed, inject, input, model, output, signal, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { Observable, catchError, concatMap, from, last, of } from 'rxjs';
import { ApiService, TaskForm } from '../../core/api.service';
import { ErrorService } from '../../core/error/error.service';
import { FileSizePipe, fileIcon } from '../../shared/ui';
import { VoiceRecorder, isAudio } from '../../shared/voice-recorder';
import { PRIORITY_META, ProjectMember, ProjectRole, Sprint, TaskDetail, TaskPriority, TaskType, TYPE_META } from '../../core/models';

/** Create or edit a task. Leads can assign anyone; others can only assign themselves. */
@Component({
  selector: 'app-task-form',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule, TextareaModule, SelectModule, DatePickerModule, InputNumberModule, FileSizePipe],
  template: `
    <p-dialog [header]="editing() ? 'Edit task' : 'New task'" [(visible)]="visible" [modal]="true" [draggable]="false"
              [style]="{ width: '42rem' }" [breakpoints]="{ '640px': '100vw' }" [maximizable]="true">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <label class="text-sm font-medium">Title *</label>
          <input pInputText [(ngModel)]="f.title" placeholder="What needs to be done?" maxlength="250" />
        </div>
        <div class="flex flex-col gap-2">
          <label class="text-sm font-medium">Description</label>
          <!-- Fixed height + own scrollbar, so a long description never pushes the fields below out of reach -->
          <textarea pTextarea [(ngModel)]="f.description" rows="5" placeholder="Details, acceptance criteria, links..."
                    class="w-full max-h-64 min-h-28 overflow-y-auto resize-y scroll-thin"></textarea>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Type</label>
            <p-select [options]="types" [(ngModel)]="f.type" appendTo="body" styleClass="w-full">
              <ng-template let-t #item><i [class]="typeMeta[t].icon + ' mr-2'" [style.color]="typeMeta[t].color"></i>{{ t }}</ng-template>
              <ng-template let-t #selectedItem><i [class]="typeMeta[t].icon + ' mr-2'" [style.color]="typeMeta[t].color"></i>{{ t }}</ng-template>
            </p-select>
          </div>
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Priority</label>
            <p-select [options]="priorities" [(ngModel)]="f.priority" appendTo="body" styleClass="w-full">
              <ng-template let-p #item><i [class]="prioMeta[p].icon + ' mr-2'" [style.color]="prioMeta[p].color"></i>{{ p }}</ng-template>
              <ng-template let-p #selectedItem><i [class]="prioMeta[p].icon + ' mr-2'" [style.color]="prioMeta[p].color"></i>{{ p }}</ng-template>
            </p-select>
          </div>
          @if (!editing()) {
            <div class="flex flex-col gap-2">
              <label class="text-sm font-medium">Developer</label>
              <p-select [options]="developers()" [(ngModel)]="f.developerId" optionLabel="fullName" optionValue="userId" [showClear]="true"
                        placeholder="Anyone can pick it up" appendTo="body" styleClass="w-full" [filter]="true" />
            </div>
            <div class="flex flex-col gap-2">
              <label class="text-sm font-medium">Tester</label>
              <p-select [options]="testers()" [(ngModel)]="f.testerId" optionLabel="fullName" optionValue="userId" [showClear]="true"
                        placeholder="Any tester" appendTo="body" styleClass="w-full" [disabled]="myRole() !== 'TeamLead'" />
            </div>
          }
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Sprint</label>
            <p-select [options]="sprints()" [(ngModel)]="f.sprintId" optionLabel="name" optionValue="id" [showClear]="true"
                      placeholder="Backlog" appendTo="body" styleClass="w-full" />
          </div>
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Due date</label>
            <p-datepicker [(ngModel)]="due" [showIcon]="true" [showClear]="true" dateFormat="d M yy" appendTo="body" styleClass="w-full" />
          </div>
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Estimate (hours)</label>
            <p-inputnumber [(ngModel)]="f.estimatedHours" [min]="0" [maxFractionDigits]="1" [showButtons]="false" styleClass="w-full" inputStyleClass="w-full" />
          </div>
        </div>

        @if (!editing()) {
          <!-- Files & voice notes, uploaded right after the task is created -->
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Attachments & voice notes</label>
            <div class="flex flex-wrap items-center gap-2">
              <label class="p-button p-button-outlined p-button-secondary p-button-sm cursor-pointer">
                <i class="pi pi-paperclip mr-2"></i>Attach files
                <input type="file" multiple class="hidden" (change)="addFiles($event)" />
              </label>
              @if (rec.recording()) {
                <p-button label="Stop · {{ rec.seconds() }}s" icon="pi pi-stop-circle" severity="danger" size="small" (onClick)="stopRecording()" />
                <span class="flex items-center gap-1.5 text-xs text-red-500"><span class="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>Recording</span>
              } @else {
                <p-button label="Record voice" icon="pi pi-microphone" severity="secondary" [outlined]="true" size="small" (onClick)="startRecording()" />
              }
            </div>
            @for (p of pending(); track p.url) {
              <div class="flex items-center gap-2 rounded-xl px-3 py-2 bg-surface-50 dark:bg-surface-800/60">
                @if (isAudio(p.file.type)) {
                  <i class="pi pi-microphone text-primary"></i>
                  <audio [src]="p.url" controls class="h-8 flex-1 min-w-0"></audio>
                } @else {
                  <i [class]="icon(p.file.name) + ' text-primary'"></i>
                  <span class="flex-1 min-w-0 truncate text-sm">{{ p.file.name }}</span>
                }
                <span class="text-xs muted shrink-0">{{ p.file.size | fileSize }}</span>
                <p-button icon="pi pi-times" [text]="true" [rounded]="true" size="small" severity="secondary" ariaLabel="Remove" (onClick)="removePending(p)" />
              </div>
            }
          </div>
        }
      </div>
      <ng-template #footer>
        <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="visible.set(false)" />
        <p-button [label]="saving() && pending().length ? 'Uploading files...' : editing() ? 'Save changes' : 'Create task'" icon="pi pi-check"
                  [loading]="saving()" [disabled]="rec.recording()" (onClick)="save()" />
      </ng-template>
    </p-dialog>
  `,
})
export class TaskFormComponent implements OnDestroy {
  private api = inject(ApiService);
  private errors = inject(ErrorService);

  visible = model(false);
  projectId = input.required<string>();
  members = input<ProjectMember[]>([]);
  sprints = input<Sprint[]>([]);
  myRole = input<ProjectRole>('Member');
  myId = input<string>('');
  /** Task to edit; null for a new task. */
  editing = input<TaskDetail | null>(null);
  defaultSprintId = input<string | null>(null);
  saved = output<string>();

  types: TaskType[] = ['Feature', 'Bug', 'Improvement', 'Research'];
  priorities: TaskPriority[] = ['Low', 'Medium', 'High', 'Critical'];
  typeMeta: Record<string, { color: string; icon: string }> = TYPE_META;
  prioMeta: Record<string, { color: string; icon: string }> = PRIORITY_META;
  saving = signal(false);
  rec = new VoiceRecorder();
  pending = signal<{ file: File; url: string }[]>([]);
  isAudio = isAudio;
  icon = fileIcon;
  f: TaskForm = this.blank();
  due: Date | null = null;

  developers = computed(() => this.members().filter(m => (m.role === 'Developer' || m.role === 'TeamLead')
    && (this.myRole() === 'TeamLead' || m.userId === this.myId())));
  testers = computed(() => this.members().filter(m => m.role === 'Tester' || m.role === 'TeamLead'));

  constructor() {
    // Fill the form each time the dialog opens.
    effect(() => {
      if (!this.visible()) { untracked(() => { this.rec.cancel(); this.clearPending(); }); return; }
      const t = this.editing();
      if (t) {
        this.f = { title: t.card.title, description: t.description ?? '', type: t.card.type, priority: t.card.priority,
          sprintId: t.card.sprintId ?? null, estimatedHours: t.card.estimatedHours ?? null, dueDate: t.card.dueDate ?? null };
        this.due = t.card.dueDate ? new Date(t.card.dueDate) : null;
      } else {
        this.f = { ...this.blank(), sprintId: this.defaultSprintId() };
        this.due = null;
      }
    });
  }

  save() {
    if (!this.f.title?.trim()) { this.errors.show('Please give the task a title.', 'Title required'); return; }
    this.saving.set(true);
    const body: TaskForm = { ...this.f, dueDate: this.due ? this.due.toISOString() : null };
    const t = this.editing();
    const req: Observable<unknown> = t ? this.api.updateTask(t.card.id, body) : this.api.createTask(this.projectId(), body);
    req.subscribe({
      next: id => {
        const taskId = (id as string | null) || t!.card.id;
        const files = this.pending().map(p => p.file);
        const finish = () => { this.saving.set(false); this.visible.set(false); this.saved.emit(taskId); };
        if (t || !files.length) { finish(); return; }
        // One file at a time; a failed file shows the error popup and the rest still upload.
        from(files).pipe(
          concatMap(file => this.api.attachToTask(taskId, file).pipe(catchError(() => of(null)))),
          last(),
        ).subscribe({ complete: finish });
      },
      error: () => this.saving.set(false),
    });
  }

  addFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    const added = Array.from(input.files ?? []).map(file => ({ file, url: URL.createObjectURL(file) }));
    this.pending.update(list => [...list, ...added]);
    input.value = '';
  }

  removePending(p: { file: File; url: string }) {
    URL.revokeObjectURL(p.url);
    this.pending.update(list => list.filter(x => x !== p));
  }

  async startRecording() {
    try { await this.rec.start(); }
    catch (e) { this.errors.show((e as Error).message, 'Cannot record'); }
  }

  async stopRecording() {
    const file = await this.rec.stop('Voice note');
    if (file) this.pending.update(list => [...list, { file, url: URL.createObjectURL(file) }]);
  }

  ngOnDestroy() { this.rec.cancel(); this.clearPending(); }

  private clearPending() {
    this.pending().forEach(p => URL.revokeObjectURL(p.url));
    this.pending.set([]);
  }

  private blank(): TaskForm {
    return { title: '', description: '', type: 'Feature', priority: 'Medium', developerId: null, testerId: null, sprintId: null, dueDate: null, estimatedHours: null };
  }
}
