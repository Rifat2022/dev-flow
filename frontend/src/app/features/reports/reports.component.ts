import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { DatePickerModule } from 'primeng/datepicker';
import { TableModule } from 'primeng/table';
import { ApiService } from '../../core/api.service';
import { MyReport, ProjectListItem, ProjectReport, ROLE_LABEL } from '../../core/models';
import { AvatarComponent, EmptyStateComponent } from '../../shared/ui';
import { StatusBarsComponent, WeeklyChartComponent } from '../../shared/charts';

/** "My work" for everyone; per-project team performance for team leads. */
@Component({
  selector: 'app-reports',
  imports: [DecimalPipe, FormsModule, ButtonModule, SelectModule, SelectButtonModule, DatePickerModule, TableModule, AvatarComponent,
    EmptyStateComponent, StatusBarsComponent, WeeklyChartComponent],
  template: `
    <div class="flex flex-col lg:flex-row lg:items-center gap-3 mb-4">
      <div class="flex-1"><h2 class="page-title m-0">Reports</h2><p class="muted m-0 text-sm">How work is moving, and who is moving it.</p></div>
      <p-selectbutton [options]="tabs()" [ngModel]="tab()" (ngModelChange)="tab.set($event); load()" optionLabel="label" optionValue="value" [allowEmpty]="false" />
      @if (tab() === 'project') {
        <p-select [options]="leadProjects()" [ngModel]="projectId()" (ngModelChange)="projectId.set($event); load()" optionLabel="name" optionValue="id"
                  placeholder="Choose project" styleClass="lg:w-56" />
      }
      <p-datepicker [(ngModel)]="range" (ngModelChange)="range?.[1] && load()" selectionMode="range" [showIcon]="true" dateFormat="d M yy" placeholder="Last 8 weeks" [showClear]="true" styleClass="lg:w-64" />
    </div>

    @if (tab() === 'me') {
      @if (mine(); as r) {
        <section class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          @for (s of myStats(); track s.label) {
            <div class="card p-4"><div class="text-xs muted">{{ s.label }}</div><div class="text-2xl font-bold mt-1 tabular-nums">{{ s.value }}</div><div class="text-xs muted mt-0.5">{{ s.hint }}</div></div>
          }
        </section>
        <div class="grid lg:grid-cols-3 gap-4">
          <section class="card p-4 lg:col-span-2"><h3 class="font-semibold m-0 mb-3">My weekly throughput</h3><app-weekly-chart [points]="r.weekly" /></section>
          <section class="card p-4">
            <h3 class="font-semibold m-0 mb-3">By project</h3>
            @for (p of r.byProject; track p.projectId) {
              <div class="flex items-center gap-3 py-2 text-sm">
                <span class="w-2.5 h-2.5 rounded-full" [style.background]="p.color"></span>
                <span class="flex-1 truncate">{{ p.projectName }}</span>
                <span class="muted">{{ p.developed }} dev · {{ p.tested }} test</span>
              </div>
            } @empty { <div class="muted text-sm">No tasks yet.</div> }
          </section>
        </div>
      }
    } @else {
      @if (!leadProjects().length) {
        <div class="card"><app-empty icon="pi pi-chart-bar" title="No team reports" text="Project reports are available to team leads." /></div>
      } @else if (project(); as r) {
        <section class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          @for (s of projectStats(); track s.label) {
            <div class="card p-4"><div class="text-xs muted">{{ s.label }}</div><div class="text-2xl font-bold mt-1 tabular-nums">{{ s.value }}</div></div>
          }
        </section>
        <div class="grid lg:grid-cols-3 gap-4 mb-4">
          <section class="card p-4 lg:col-span-2"><h3 class="font-semibold m-0 mb-3">Created vs finished per week</h3><app-weekly-chart [points]="r.weekly" /></section>
          <section class="card p-4"><h3 class="font-semibold m-0 mb-4">Tasks by status</h3><app-status-bars [data]="r.byStatus" /></section>
        </div>
        <section class="card p-0 overflow-hidden">
          <h3 class="font-semibold m-0 p-4 pb-2">Team performance</h3>
          <p-table [value]="r.members" [scrollable]="true" styleClass="p-datatable-sm" [sortField]="'devFinished'" [sortOrder]="-1">
            <ng-template #header>
              <tr>
                <th>Member</th>
                <th pSortableColumn="devAssigned" class="text-right">Assigned <p-sortIcon field="devAssigned" /></th>
                <th pSortableColumn="devInProgress" class="text-right">In progress <p-sortIcon field="devInProgress" /></th>
                <th pSortableColumn="devFinished" class="text-right">Finished <p-sortIcon field="devFinished" /></th>
                <th pSortableColumn="devReturned" class="text-right" title="Times their tasks were sent back by testers">Returned <p-sortIcon field="devReturned" /></th>
                <th pSortableColumn="avgCycleHours" class="text-right">Avg cycle <p-sortIcon field="avgCycleHours" /></th>
                <th pSortableColumn="overdueOpen" class="text-right">Overdue <p-sortIcon field="overdueOpen" /></th>
                <th pSortableColumn="testsPassed" class="text-right">Tests passed <p-sortIcon field="testsPassed" /></th>
                <th pSortableColumn="testsReturned" class="text-right">Bugs found <p-sortIcon field="testsReturned" /></th>
              </tr>
            </ng-template>
            <ng-template #body let-m>
              <tr>
                <td><div class="flex items-center gap-2 min-w-44"><app-avatar [name]="m.user.fullName" [size]="2" /><div><div class="font-medium">{{ m.user.fullName }}</div><div class="text-xs muted">{{ roleLabel[m.role] }}</div></div></div></td>
                <td class="text-right tabular-nums">{{ m.devAssigned }}</td>
                <td class="text-right tabular-nums">{{ m.devInProgress }}</td>
                <td class="text-right tabular-nums font-semibold">{{ m.devFinished }}</td>
                <td class="text-right tabular-nums">{{ m.devReturned }}</td>
                <td class="text-right tabular-nums">{{ m.avgCycleHours != null ? (m.avgCycleHours | number: '1.0-1') + ' h' : '—' }}</td>
                <td class="text-right tabular-nums" [class.text-red-500]="m.overdueOpen">{{ m.overdueOpen }}</td>
                <td class="text-right tabular-nums">{{ m.testsPassed }}</td>
                <td class="text-right tabular-nums">{{ m.testsReturned }}</td>
              </tr>
            </ng-template>
          </p-table>
        </section>
      } @else {
        <div class="card"><app-empty icon="pi pi-chart-bar" title="Choose a project" text="Pick one of the projects you lead." /></div>
      }
    }
  `,
})
export class ReportsComponent implements OnInit {
  /** ?project=... opens that project's report. */
  projectParam = input<string>(undefined, { alias: 'project' });
  private api = inject(ApiService);
  roleLabel: Record<string, string> = ROLE_LABEL;

  projects = signal<ProjectListItem[]>([]);
  leadProjects = computed(() => this.projects().filter(p => p.myRole === 'TeamLead'));
  tabs = computed(() => [{ label: 'My work', value: 'me' }, ...(this.leadProjects().length ? [{ label: 'Team', value: 'project' }] : [])]);
  tab = signal<'me' | 'project'>('me');
  projectId = signal<string | null>(null);
  range: Date[] | null = null;
  mine = signal<MyReport | null>(null);
  project = signal<ProjectReport | null>(null);

  myStats = computed(() => {
    const r = this.mine();
    if (!r) return [];
    return [
      { label: 'Finished (developer)', value: r.devFinished, hint: `${r.devInProgress} in progress` },
      { label: 'Returned by testers', value: r.devReturned, hint: 'lower is better' },
      { label: 'Avg. cycle time', value: r.avgCycleHours != null ? `${r.avgCycleHours} h` : '—', hint: 'start → finished' },
      { label: 'Tests passed / sent back', value: `${r.testsPassed} / ${r.testsReturned}`, hint: `${r.testsTaken} tasks tested` },
    ];
  });

  projectStats = computed(() => {
    const r = this.project();
    if (!r) return [];
    return [
      { label: 'Total tasks', value: r.totalTasks },
      { label: 'Finished in period', value: r.finishedInRange },
      { label: 'Overdue', value: r.overdueOpen },
      { label: 'Avg. cycle time', value: r.avgCycleHours != null ? `${r.avgCycleHours} h` : '—' },
      { label: 'Return rate', value: `${r.returnRate}%` },
    ];
  });

  ngOnInit() {
    this.api.projects().subscribe(p => {
      this.projects.set(p);
      const pre = this.projectParam();
      if (pre && p.some(x => x.id === pre && x.myRole === 'TeamLead')) { this.tab.set('project'); this.projectId.set(pre); }
      else if (this.leadProjects().length) this.projectId.set(this.leadProjects()[0].id);
      this.load();
    });
  }

  load() {
    const [from, to] = this.range ?? [];
    const f = from?.toISOString(), t = to ? new Date(to.getTime() + 86_399_000).toISOString() : undefined;
    if (this.tab() === 'me') this.api.myReport(f, t).subscribe(r => this.mine.set(r));
    else if (this.projectId()) this.api.projectReport(this.projectId()!, f, t).subscribe(r => this.project.set(r));
  }
}
