import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { TabsModule } from 'primeng/tabs';
import { ProgressBarModule } from 'primeng/progressbar';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { PROJECT_ROLES, ProjectDetail, ProjectRole, ProjectStatus, ROLE_LABEL, Sprint, UserBrief } from '../../core/models';
import { AvatarComponent, EmptyStateComponent, toDateOnly } from '../../shared/ui';
import { UserPickerComponent } from '../../shared/user-picker.component';

@Component({
  selector: 'app-project-detail',
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, DialogModule, InputTextModule, TextareaModule, DatePickerModule, SelectModule,
    TabsModule, ProgressBarModule, AvatarComponent, EmptyStateComponent, UserPickerComponent],
  template: `
    @if (project(); as p) {
      <!-- Header -->
      <section class="card p-5 mb-4 relative overflow-hidden">
        <div class="absolute inset-x-0 top-0 h-1.5" [style.background]="'linear-gradient(90deg,' + p.color + ', var(--app-accent-2))'"></div>
        <div class="flex flex-col lg:flex-row lg:items-center gap-4">
          <div class="flex items-start gap-4 flex-1 min-w-0">
            <span class="w-14 h-14 rounded-2xl text-white text-lg font-bold flex items-center justify-center shrink-0"
                  [style.background]="'linear-gradient(135deg,' + p.color + ', var(--app-accent-2))'">{{ p.key }}</span>
            <div class="min-w-0">
              <h2 class="page-title m-0 truncate">{{ p.name }}</h2>
              <div class="flex flex-wrap items-center gap-2 mt-1 text-sm muted">
                <span class="chip bg-primary/10 text-primary">{{ roleLabel[p.myRole] }}</span>
                <span>{{ p.status }}</span>
                @if (p.estimatedDeadline) { <span>· Deadline {{ p.estimatedDeadline | date: 'd MMM y' }}</span> }
                <span>· {{ p.members.length }} members</span>
              </div>
              @if (p.description) { <p class="m-0 mt-3 text-sm whitespace-pre-line">{{ p.description }}</p> }
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <p-button label="Open board" icon="pi pi-th-large" [routerLink]="['/board', p.id]" />
            @if (auth.has('resources.view')) { <p-button label="Resources" icon="pi pi-paperclip" severity="secondary" [outlined]="true" routerLink="/resources" [queryParams]="{ project: p.id }" /> }
            @if (isLead() && auth.has('reports.view')) { <p-button label="Report" icon="pi pi-chart-bar" severity="secondary" [outlined]="true" routerLink="/reports" [queryParams]="{ project: p.id }" /> }
            @if (isLead()) { <p-button icon="pi pi-pencil" severity="secondary" [outlined]="true" (onClick)="openEdit()" pTooltip="Edit" /> }
            @if (p.ownerId === auth.user()?.id) { <p-button icon="pi pi-trash" severity="danger" [outlined]="true" (onClick)="remove()" /> }
          </div>
        </div>
      </section>

      <p-tabs value="members">
        <p-tablist>
          <p-tab value="members"><i class="pi pi-users mr-2"></i>Team</p-tab>
          <p-tab value="sprints"><i class="pi pi-calendar-clock mr-2"></i>Sprints</p-tab>
        </p-tablist>
        <p-tabpanels class="!bg-transparent !px-0">
          <!-- Team -->
          <p-tabpanel value="members">
            <div class="flex items-center justify-between mb-3">
              <div class="muted text-sm">The team lead decides who is a developer, tester or DevOps engineer.</div>
              @if (isLead()) { <p-button label="Add members" icon="pi pi-user-plus" size="small" (onClick)="addOpen = true; picked = []" /> }
            </div>
            <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              @for (m of p.members; track m.userId) {
                <div class="card p-4 flex items-center gap-3">
                  <app-avatar [name]="m.fullName" [src]="m.avatarUrl" [size]="2.75" />
                  <div class="flex-1 min-w-0">
                    <div class="font-semibold truncate">{{ m.fullName }} @if (m.userId === p.ownerId) { <i class="pi pi-crown text-amber-500 text-xs" title="Owner"></i> }</div>
                    @if (isLead()) {
                      <p-select [options]="roleOptions" [ngModel]="m.role" (ngModelChange)="changeRole(m.userId, $event)" optionLabel="label" optionValue="value"
                                appendTo="body" size="small" styleClass="mt-1 w-44" />
                    } @else {
                      <div class="text-sm muted">{{ roleLabel[m.role] }}</div>
                    }
                  </div>
                  @if (isLead() && m.userId !== auth.user()?.id) {
                    <p-button icon="pi pi-times" [text]="true" [rounded]="true" severity="danger" (onClick)="removeMember(m.userId, m.fullName)" />
                  } @else if (m.userId === auth.user()?.id && !isLead()) {
                    <p-button label="Leave" [text]="true" size="small" severity="danger" (onClick)="removeMember(m.userId, 'yourself')" />
                  }
                </div>
              }
            </div>
          </p-tabpanel>

          <!-- Sprints -->
          <p-tabpanel value="sprints">
            <div class="flex items-center justify-between mb-3">
              <div class="muted text-sm">Plan work week by week. Tasks can be put in a sprint from the board.</div>
              @if (isLead()) { <p-button label="New sprint" icon="pi pi-plus" size="small" (onClick)="openSprint()" /> }
            </div>
            <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              @for (s of sprints(); track s.id) {
                <div class="card p-4">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="font-semibold">{{ s.name }}</div>
                      <div class="text-xs muted">{{ s.startDate | date: 'd MMM' }} – {{ s.endDate | date: 'd MMM y' }}</div>
                    </div>
                    @if (isCurrent(s)) { <span class="chip bg-emerald-500/15 text-emerald-600">Current</span> }
                  </div>
                  @if (s.goal) { <p class="text-sm m-0 mt-2">{{ s.goal }}</p> }
                  <div class="flex justify-between text-xs mt-3 mb-1"><span class="muted">Finished</span><span class="font-semibold">{{ s.finishedCount }}/{{ s.taskCount }}</span></div>
                  <p-progressbar [value]="s.taskCount ? Math.round(s.finishedCount * 100 / s.taskCount) : 0" [showValue]="false" styleClass="!h-1.5" />
                  <div class="flex gap-1 mt-3">
                    <p-button label="Board" icon="pi pi-th-large" size="small" [text]="true" [routerLink]="['/board', p.id]" [queryParams]="{ sprint: s.id }" />
                    @if (isLead()) {
                      <p-button icon="pi pi-pencil" size="small" [text]="true" severity="secondary" (onClick)="openSprint(s)" />
                      <p-button icon="pi pi-trash" size="small" [text]="true" severity="danger" (onClick)="deleteSprint(s)" />
                    }
                  </div>
                </div>
              } @empty {
                <div class="card sm:col-span-2 xl:col-span-3"><app-empty icon="pi pi-calendar-clock" title="No sprints yet" text="Create a weekly sprint to plan and assign tasks." /></div>
              }
            </div>
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>

      <!-- Edit -->
      <p-dialog header="Edit project" [(visible)]="editOpen" [modal]="true" [draggable]="false" [style]="{ width: '36rem' }" [breakpoints]="{ '640px': '96vw' }">
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Name *</label><input pInputText [(ngModel)]="edit.name" /></div>
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Description</label><textarea pTextarea [(ngModel)]="edit.description" rows="3"></textarea></div>
          <div class="grid sm:grid-cols-2 gap-4">
            <div class="flex flex-col gap-2"><label class="text-sm font-medium">Deadline</label>
              <p-datepicker [(ngModel)]="edit.deadline" [showIcon]="true" [showClear]="true" dateFormat="d M yy" appendTo="body" styleClass="w-full" /></div>
            <div class="flex flex-col gap-2"><label class="text-sm font-medium">Status</label>
              <p-select [options]="statuses" [(ngModel)]="edit.status" appendTo="body" styleClass="w-full" /></div>
          </div>
        </div>
        <ng-template #footer>
          <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="editOpen = false" />
          <p-button label="Save" icon="pi pi-check" (onClick)="saveEdit()" />
        </ng-template>
      </p-dialog>

      <!-- Add members -->
      <p-dialog header="Add members" [(visible)]="addOpen" [modal]="true" [draggable]="false" [style]="{ width: '34rem' }" [breakpoints]="{ '640px': '96vw' }">
        <div class="flex flex-col gap-4">
          <app-user-picker [(selected)]="picked" [exclude]="memberIds()" />
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Role in this project</label>
            <p-select [options]="roleOptions" [(ngModel)]="addRole" optionLabel="label" optionValue="value" appendTo="body" styleClass="w-full" />
          </div>
        </div>
        <ng-template #footer>
          <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="addOpen = false" />
          <p-button label="Add" icon="pi pi-user-plus" [disabled]="!picked.length" (onClick)="addMembers()" />
        </ng-template>
      </p-dialog>

      <!-- Sprint -->
      <p-dialog [header]="sprint.id ? 'Edit sprint' : 'New sprint'" [(visible)]="sprintOpen" [modal]="true" [draggable]="false" [style]="{ width: '30rem' }" [breakpoints]="{ '640px': '96vw' }">
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Name *</label><input pInputText [(ngModel)]="sprint.name" placeholder="e.g. Week 1 – January" /></div>
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Goal</label><textarea pTextarea [(ngModel)]="sprint.goal" rows="2"></textarea></div>
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Dates *</label>
            <p-datepicker [(ngModel)]="sprint.range" selectionMode="range" [showIcon]="true" dateFormat="d M yy" appendTo="body" styleClass="w-full" /></div>
        </div>
        <ng-template #footer>
          <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="sprintOpen = false" />
          <p-button label="Save" icon="pi pi-check" (onClick)="saveSprint()" />
        </ng-template>
      </p-dialog>
    }
  `,
})
export class ProjectDetailComponent implements OnInit {
  id = input.required<string>();
  private api = inject(ApiService);
  private router = inject(Router);
  private confirm = inject(ConfirmationService);
  private toast = inject(MessageService);
  private realtime = inject(RealtimeService);
  auth = inject(AuthService);

  Math = Math;
  roleLabel = ROLE_LABEL;
  roleOptions = PROJECT_ROLES.map(r => ({ value: r, label: ROLE_LABEL[r] }));
  statuses: ProjectStatus[] = ['Active', 'OnHold', 'Completed', 'Archived'];

  project = signal<ProjectDetail | null>(null);
  sprints = signal<Sprint[]>([]);
  isLead = computed(() => this.project()?.myRole === 'TeamLead');
  memberIds = computed(() => this.project()?.members.map(m => m.userId) ?? []);

  editOpen = false;
  edit = { name: '', description: '', deadline: null as Date | null, status: 'Active' as ProjectStatus };
  addOpen = false;
  picked: UserBrief[] = [];
  addRole: ProjectRole = 'Developer';
  sprintOpen = false;
  sprint = { id: undefined as string | undefined, name: '', goal: '', range: null as Date[] | null };

  ngOnInit() {
    this.load();
    this.realtime.joinProject(this.id());
  }

  load() {
    this.api.project(this.id()).subscribe(p => this.project.set(p));
    this.api.sprints(this.id()).subscribe(s => this.sprints.set(s));
  }

  isCurrent(s: Sprint) { const t = toDateOnly(new Date())!; return s.startDate <= t && t <= s.endDate; }

  openEdit() {
    const p = this.project()!;
    this.edit = { name: p.name, description: p.description ?? '', deadline: p.estimatedDeadline ? new Date(p.estimatedDeadline) : null, status: p.status };
    this.editOpen = true;
  }

  saveEdit() {
    const p = this.project()!;
    this.api.updateProject(p.id, { name: this.edit.name, description: this.edit.description, status: this.edit.status,
      estimatedDeadline: this.edit.deadline?.toISOString() ?? null, color: p.color })
      .subscribe(() => { this.editOpen = false; this.load(); this.toast.add({ severity: 'success', summary: 'Project updated' }); });
  }

  remove() {
    this.confirm.confirm({
      header: 'Delete project?', message: 'The project and its board will be hidden for everyone.', acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteProject(this.id()).subscribe(() => this.router.navigate(['/projects'])),
    });
  }

  addMembers() {
    this.api.addMembers(this.id(), this.picked.map(u => ({ userId: u.id, role: this.addRole })))
      .subscribe(() => { this.addOpen = false; this.load(); this.toast.add({ severity: 'success', summary: 'Members added' }); });
  }

  changeRole(userId: string, role: ProjectRole) {
    this.api.changeMemberRole(this.id(), userId, role).subscribe({ next: () => this.load(), error: () => this.load() });
  }

  removeMember(userId: string, name: string) {
    this.confirm.confirm({
      header: 'Remove member?', message: `Remove ${name} from this project?`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.removeMember(this.id(), userId).subscribe(() =>
        userId === this.auth.user()?.id ? this.router.navigate(['/projects']) : this.load()),
    });
  }

  openSprint(s?: Sprint) {
    if (s) this.sprint = { id: s.id, name: s.name, goal: s.goal ?? '', range: [new Date(s.startDate + 'T00:00:00'), new Date(s.endDate + 'T00:00:00')] };
    else {
      const start = new Date(); const end = new Date(); end.setDate(start.getDate() + 6);
      this.sprint = { id: undefined, name: '', goal: '', range: [start, end] };
    }
    this.sprintOpen = true;
  }

  saveSprint() {
    const [start, end] = this.sprint.range ?? [];
    this.api.saveSprint(this.id(), { id: this.sprint.id, name: this.sprint.name, goal: this.sprint.goal,
      startDate: toDateOnly(start)!, endDate: toDateOnly(end ?? start)! })
      .subscribe(() => { this.sprintOpen = false; this.load(); });
  }

  deleteSprint(s: Sprint) {
    this.confirm.confirm({
      header: 'Delete sprint?', message: `Tasks in "${s.name}" stay on the board without a sprint.`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteSprint(this.id(), s.id).subscribe(() => this.load()),
    });
  }
}
