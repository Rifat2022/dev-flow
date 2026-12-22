import { Component, OnInit, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ErrorService } from '../../core/error/error.service';
import { PROJECT_ROLES, ProjectListItem, ProjectRole, ROLE_LABEL, UserBrief } from '../../core/models';
import { COLOR_CHOICES } from '../../core/theme/theme.service';
import { AvatarComponent, AvatarStackComponent, EmptyStateComponent } from '../../shared/ui';
import { UserPickerComponent } from '../../shared/user-picker.component';

@Component({
  selector: 'app-project-list',
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, DialogModule, InputTextModule, TextareaModule, DatePickerModule, SelectModule,
    ProgressBarModule, SelectButtonModule, SkeletonModule, AvatarComponent, AvatarStackComponent, EmptyStateComponent, UserPickerComponent],
  template: `
    <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
      <div class="flex-1">
        <h2 class="page-title m-0">Projects</h2>
        <p class="muted m-0 text-sm">Everything you're part of, in one place.</p>
      </div>
      <input pInputText [(ngModel)]="search" placeholder="Search projects" class="sm:w-64" />
      <p-selectbutton [options]="filters" [(ngModel)]="filter" optionLabel="label" optionValue="value" [allowEmpty]="false" />
      @if (auth.has('projects.create')) { <p-button label="New project" icon="pi pi-plus" (onClick)="openCreate()" /> }
    </div>

    @if (projects(); as list) {
      <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        @for (p of visible(); track p.id) {
          <a [routerLink]="['/projects', p.id]" class="card card-hover p-5 no-underline text-[var(--p-text-color)] flex flex-col gap-4">
            <div class="flex items-start gap-3">
              <span class="w-11 h-11 rounded-2xl text-white font-bold flex items-center justify-center shrink-0"
                    [style.background]="'linear-gradient(135deg,' + p.color + ', var(--app-accent-2))'">{{ p.key }}</span>
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-lg truncate">{{ p.name }}</div>
                <div class="text-xs muted">{{ roleLabel[p.myRole] }} · {{ p.status }}</div>
              </div>
            </div>
            <p class="text-sm muted m-0 line-clamp-2 min-h-[2.5rem]">{{ p.description || 'No description' }}</p>
            <div>
              <div class="flex justify-between text-xs mb-1.5"><span class="muted">Progress</span><span class="font-semibold">{{ p.finishedTasks }}/{{ p.totalTasks }} tasks</span></div>
              <p-progressbar [value]="p.totalTasks ? Math.round(p.finishedTasks * 100 / p.totalTasks) : 0" [showValue]="false" styleClass="!h-1.5" />
            </div>
            <div class="flex items-center justify-between">
              <app-avatar-stack [users]="p.topMembers" />
              @if (p.estimatedDeadline) {
                <span class="text-xs chip" [class]="isLate(p) ? 'bg-red-500/10 text-red-500' : 'bg-surface-100 dark:bg-surface-800'">
                  <i class="pi pi-flag"></i>{{ p.estimatedDeadline | date: 'd MMM y' }}
                </span>
              }
            </div>
          </a>
        } @empty {
          <div class="card sm:col-span-2 xl:col-span-3">
            <app-empty icon="pi pi-folder-open" title="No projects yet" text="Create a project and invite your team, or ask a team lead to add you.">
              @if (auth.has('projects.create')) { <p-button label="Create project" icon="pi pi-plus" (onClick)="openCreate()" class="mt-2" /> }
            </app-empty>
          </div>
        }
      </div>
    } @else {
      <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">@for (i of [1, 2, 3]; track i) { <p-skeleton height="14rem" borderRadius="1rem" /> }</div>
    }

    <!-- Create project -->
    <p-dialog header="New project" [(visible)]="createOpen" [modal]="true" [draggable]="false" [style]="{ width: '40rem' }" [breakpoints]="{ '640px': '96vw' }">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <label class="text-sm font-medium">Project name *</label>
          <input pInputText [(ngModel)]="form.name" placeholder="e.g. Customer Portal" maxlength="150" />
        </div>
        <div class="flex flex-col gap-2">
          <label class="text-sm font-medium">Description</label>
          <textarea pTextarea [(ngModel)]="form.description" rows="3" placeholder="What is this project about?"></textarea>
        </div>
        <div class="grid sm:grid-cols-2 gap-4">
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Estimated deadline</label>
            <p-datepicker [(ngModel)]="form.deadline" [showIcon]="true" dateFormat="d M yy" appendTo="body" [minDate]="today" styleClass="w-full" />
          </div>
          <div class="flex flex-col gap-2">
            <label class="text-sm font-medium">Color</label>
            <div class="flex flex-wrap gap-1.5">
              @for (c of colors; track c.value) {
                <button type="button" (click)="form.color = c.value" class="w-7 h-7 rounded-lg border-2 cursor-pointer" [style.background]="c.value"
                        [style.borderColor]="form.color === c.value ? 'var(--p-text-color)' : 'transparent'"></button>
              }
            </div>
          </div>
        </div>
        <div class="flex flex-col gap-2">
          <label class="text-sm font-medium">Team members <span class="muted font-normal">(you are the team lead)</span></label>
          <app-user-picker [(selected)]="pickedUsers" [exclude]="[auth.user()!.id]" (selectedChange)="syncMembers()" />
        </div>
        @for (m of form.members; track m.user.id) {
          <div class="flex items-center gap-3">
            <app-avatar [name]="m.user.fullName" [size]="2" />
            <span class="flex-1 text-sm font-medium">{{ m.user.fullName }}</span>
            <p-select [options]="roleOptions" [(ngModel)]="m.role" optionLabel="label" optionValue="value" appendTo="body" styleClass="w-44" />
          </div>
        }
      </div>
      <ng-template #footer>
        <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="createOpen = false" />
        <p-button label="Create project" icon="pi pi-check" [loading]="saving()" (onClick)="create()" />
      </ng-template>
    </p-dialog>
  `,
})
export class ProjectListComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private errors = inject(ErrorService);
  auth = inject(AuthService);
  /** /projects?new=1 opens the create dialog (used by the dashboard button). */
  new = input<string>();

  Math = Math;
  roleLabel = ROLE_LABEL;
  colors = COLOR_CHOICES;
  today = new Date();
  roleOptions: { value: ProjectRole; label: string }[] = (['Developer', 'Tester', 'DevOps', 'Member', 'TeamLead'] as ProjectRole[])
    .map(r => ({ value: r, label: ROLE_LABEL[r] }));
  filters = [{ label: 'Active', value: 'active' }, { label: 'All', value: 'all' }];

  projects = signal<ProjectListItem[] | null>(null);
  saving = signal(false);
  search = '';
  filter = 'active';
  createOpen = false;
  pickedUsers: UserBrief[] = [];
  form = this.emptyForm();

  visible() {
    const list = this.projects() ?? [];
    const q = this.search.toLowerCase();
    return list.filter(p => (this.filter === 'all' || p.status === 'Active' || p.status === 'OnHold') && (!q || p.name.toLowerCase().includes(q)));
  }

  ngOnInit() {
    this.load();
    if (this.new()) this.openCreate();
  }

  load() { this.api.projects(true).subscribe(p => this.projects.set(p)); }

  isLate(p: ProjectListItem) { return p.status !== 'Completed' && !!p.estimatedDeadline && new Date(p.estimatedDeadline) < new Date(); }

  openCreate() { this.form = this.emptyForm(); this.pickedUsers = []; this.createOpen = true; }

  syncMembers() {
    this.form.members = this.pickedUsers.map(u => this.form.members.find(m => m.user.id === u.id) ?? { user: u, role: 'Developer' as ProjectRole });
  }

  create() {
    if (!this.form.name.trim()) { this.errors.show('Please give the project a name.', 'Name required'); return; }
    this.saving.set(true);
    this.api.createProject({
      name: this.form.name, description: this.form.description, color: this.form.color,
      estimatedDeadline: this.form.deadline?.toISOString() ?? null,
      members: this.form.members.map(m => ({ userId: m.user.id, role: m.role })),
    }).subscribe({
      next: id => { this.saving.set(false); this.createOpen = false; this.router.navigate(['/projects', id]); },
      error: () => this.saving.set(false),
    });
  }

  private emptyForm() {
    return { name: '', description: '', deadline: null as Date | null, color: '#6366f1', members: [] as { user: UserBrief; role: ProjectRole }[] };
  }
}
