import { Component, DestroyRef, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { DrawerModule } from 'primeng/drawer';
import { DialogModule } from 'primeng/dialog';
import { TextareaModule } from 'primeng/textarea';
import { ToggleButtonModule } from 'primeng/togglebutton';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { Board, PRIORITY_META, ProjectListItem, ROLE_LABEL, STATUS_META, STATUSES, Sprint, TaskCard, TaskDetail, TaskStatus, TYPE_META } from '../../core/models';
import { AvatarComponent, EmptyStateComponent } from '../../shared/ui';
import { TaskFormComponent } from './task-form.component';
import { TaskDetailComponent } from './task-detail.component';

const LAST_PROJECT = 'devflow.lastBoard';

@Component({
  selector: 'app-board',
  imports: [DatePipe, FormsModule, RouterLink, CdkDropListGroup, CdkDropList, CdkDrag, ButtonModule, SelectModule, InputTextModule,
    DrawerModule, DialogModule, TextareaModule, ToggleButtonModule, SkeletonModule, AvatarComponent, EmptyStateComponent,
    TaskFormComponent, TaskDetailComponent],
  templateUrl: './board.component.html',
})
export class BoardComponent implements OnInit {
  projectId = input<string>();
  /** ?task=... opens that task. ?sprint=... filters by sprint. */
  task = input<string>();
  sprint = input<string>();

  private api = inject(ApiService);
  private router = inject(Router);
  private realtime = inject(RealtimeService);
  private toast = inject(MessageService);
  private destroyRef = inject(DestroyRef);
  auth = inject(AuthService);

  statuses = STATUSES;
  statusMeta = STATUS_META;
  prioMeta = PRIORITY_META;
  typeMeta = TYPE_META;
  roleLabel = ROLE_LABEL;

  projects = signal<ProjectListItem[]>([]);
  board = signal<Board | null>(null);
  sprints = signal<Sprint[]>([]);
  sprintId = signal<string | null>(null);
  onlyMine = signal(false);
  search = signal('');
  /** Show only tasks where this member is the developer or the tester. */
  assigneeId = signal<string | null>(null);
  /** "Unassigned" first, then the project's members. */
  assigneeOptions = computed(() => [
    { userId: '__none', fullName: 'Unassigned', role: null as string | null, avatarUrl: undefined as string | undefined },
    ...(this.board()?.members ?? []).map(m => ({ userId: m.userId, fullName: m.fullName, role: this.roleLabel[m.role] as string | null, avatarUrl: m.avatarUrl })),
  ]);

  columns = computed(() => {
    const b = this.board();
    const q = this.search().toLowerCase();
    const me = this.auth.user()?.id;
    const who = this.assigneeId();
    // Text search also matches the developer's and tester's names.
    const tasks = (b?.tasks ?? []).filter(t =>
      (!q || t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)
        || !!t.developer?.fullName.toLowerCase().includes(q) || !!t.tester?.fullName.toLowerCase().includes(q)) &&
      (!who || (who === '__none' ? !t.developer && !t.tester : t.developer?.id === who || t.tester?.id === who)) &&
      (!this.onlyMine() || t.developer?.id === me || t.tester?.id === me));
    return Object.fromEntries(STATUSES.map(s => [s, tasks.filter(t => t.status === s).sort((a, b) => a.sortOrder - b.sortOrder)])) as Record<TaskStatus, TaskCard[]>;
  });

  // Drawer / dialogs
  openTaskId = signal<string | null>(null);
  detailKey = signal(0);
  formOpen = signal(false);
  editingTask = signal<TaskDetail | null>(null);
  noteDialog = signal<{ card: TaskCard; to: TaskStatus; order: number } | null>(null);
  note = '';
  dragging = signal<TaskStatus | null>(null);

  constructor() {
    // Load the board whenever the project or sprint changes.
    effect(() => {
      const id = this.projectId();
      const sprint = this.sprintId();
      untracked(() => (id ? this.load(id, sprint) : this.board.set(null)));
    });
    effect(() => { const t = this.task(); if (t) untracked(() => this.openTaskId.set(t)); });
  }

  ngOnInit() {
    if (this.sprint()) this.sprintId.set(this.sprint()!);
    this.api.projects().subscribe(p => {
      this.projects.set(p);
      if (!this.projectId()) {
        const last = localStorage.getItem(LAST_PROJECT);
        const target = p.find(x => x.id === last) ?? (p.length === 1 ? p[0] : null);
        if (target) this.router.navigate(['/board', target.id], { replaceUrl: true });
      }
    });

    this.realtime.boardChanged$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());
    this.realtime.taskCommented$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(e => {
      if (e.taskId === this.openTaskId()) this.detailKey.update(k => k + 1);
    });
  }

  load(id: string, sprintId: string | null) {
    localStorage.setItem(LAST_PROJECT, id);
    this.realtime.joinProject(id);
    this.api.board(id, { sprintId }).subscribe(b => this.board.set(b));
    this.api.sprints(id).subscribe(s => this.sprints.set(s));
  }

  refresh() {
    const id = this.projectId();
    if (!id) return;
    this.api.board(id, { sprintId: this.sprintId() }).subscribe(b => this.board.set(b));
    if (this.openTaskId()) this.detailKey.update(k => k + 1);
  }

  switchProject(id: string) { this.assigneeId.set(null); this.router.navigate(['/board', id]); }

  // ---- Drag & drop -----------------------------------------------------------

  /** Only allow drops into columns the workflow permits from the card's current column. */
  canEnter = (target: TaskStatus) => (drag: CdkDrag<TaskCard>) => {
    const from = drag.data.status;
    return from === target || (this.board()?.flow[from] ?? []).includes(target);
  };

  isAllowedTarget(target: TaskStatus) {
    const from = this.dragging();
    return !!from && from !== target && (this.board()?.flow[from] ?? []).includes(target);
  }

  drop(event: CdkDragDrop<TaskCard[], TaskCard[], TaskCard>, target: TaskStatus) {
    this.dragging.set(null);
    const card = event.item.data;
    const list = this.columns()[target].filter(t => t.id !== card.id);
    if (event.previousContainer === event.container && event.previousIndex === event.currentIndex) return;

    // New position halfway between the neighbours: one row update, no renumbering.
    const before = list[event.currentIndex - 1]?.sortOrder;
    const after = list[event.currentIndex]?.sortOrder;
    const order = before === undefined && after === undefined ? 1000
      : before === undefined ? after! - 1000
      : after === undefined ? before + 1000
      : (before + after) / 2;

    if (target === 'ReDevelopment' && card.status !== target) {
      this.note = '';
      this.noteDialog.set({ card, to: target, order });
      return;
    }
    this.commitMove(card, target, order, null);
  }

  /** Move from the detail drawer buttons (works well on phones). */
  moveFromDetail(to: TaskStatus) {
    const card = this.board()?.tasks.find(t => t.id === this.openTaskId());
    if (!card) return;
    const order = Math.max(0, ...this.columns()[to].map(t => t.sortOrder)) + 1000;
    if (to === 'ReDevelopment') { this.note = ''; this.noteDialog.set({ card, to, order }); return; }
    this.commitMove(card, to, order, null);
  }

  confirmNote() {
    const d = this.noteDialog();
    if (!d || !this.note.trim()) return;
    this.noteDialog.set(null);
    this.commitMove(d.card, d.to, d.order, this.note);
  }

  private commitMove(card: TaskCard, to: TaskStatus, order: number, note: string | null) {
    // Optimistic: move it now, put it back if the server says no.
    const previous = this.board();
    this.board.update(b => b && { ...b, tasks: b.tasks.map(t => (t.id === card.id ? { ...t, status: to, sortOrder: order } : t)) });
    this.api.moveTask(card.id, to, order, note).subscribe({
      next: updated => {
        this.board.update(b => b && { ...b, tasks: b.tasks.map(t => (t.id === updated.id ? updated : t)) });
        if (card.status !== to) this.toast.add({ severity: 'success', summary: `${card.code} → ${STATUS_META[to].label}`, life: 2500 });
        if (this.openTaskId() === card.id) this.detailKey.update(k => k + 1);
      },
      error: () => { this.board.set(previous); this.refresh(); },
    });
  }

  // ---- Task dialogs ------------------------------------------------------------

  openTask(card: TaskCard) {
    this.openTaskId.set(card.id);
    this.router.navigate([], { queryParams: { task: card.id }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  closeTask() {
    this.openTaskId.set(null);
    this.router.navigate([], { queryParams: { task: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  newTask() { this.editingTask.set(null); this.formOpen.set(true); }

  editTask() {
    const id = this.openTaskId();
    if (!id) return;
    this.api.task(id).subscribe(t => { this.editingTask.set(t); this.formOpen.set(true); });
  }

  onSaved() { this.refresh(); }

  onDeleted() { this.closeTask(); this.refresh(); }

  isOverdue(t: TaskCard) { return !!t.dueDate && t.status !== 'Finished' && new Date(t.dueDate) < new Date(); }
}
