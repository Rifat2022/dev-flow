import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ApiService } from '../../core/api.service';
import { MyTask, PRIORITY_META, STATUS_META, TYPE_META } from '../../core/models';
import { EmptyStateComponent } from '../../shared/ui';

/** Everything assigned to me across projects, grouped by what I do on it. */
@Component({
  selector: 'app-my-tasks',
  imports: [DatePipe, FormsModule, RouterLink, SelectButtonModule, ToggleSwitchModule, EmptyStateComponent],
  template: `
    <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
      <div class="flex-1"><h2 class="page-title m-0">My tasks</h2><p class="muted m-0 text-sm">Tasks where you are the developer or the tester.</p></div>
      <p-selectbutton [options]="views" [ngModel]="view()" (ngModelChange)="view.set($event)" optionLabel="label" optionValue="value" [allowEmpty]="false" />
      <label class="flex items-center gap-2 text-sm"><p-toggleswitch [ngModel]="showFinished()" (ngModelChange)="showFinished.set($event); load()" /> Show finished</label>
    </div>

    <div class="card divide-y divide-[var(--app-border)]">
      @for (t of visible(); track t.card.id) {
        <a [routerLink]="['/board', t.card.projectId]" [queryParams]="{ task: t.card.id }"
           class="flex items-center gap-3 p-4 no-underline text-[var(--p-text-color)] hover:bg-surface-50 dark:hover:bg-surface-800/50">
          <span class="w-1.5 self-stretch rounded-full" [style.background]="t.projectColor"></span>
          <i [class]="typeMeta[t.card.type].icon" [style.color]="typeMeta[t.card.type].color"></i>
          <span class="flex-1 min-w-0">
            <span class="block font-medium truncate">{{ t.card.title }}</span>
            <span class="block text-xs muted">{{ t.card.code }} · {{ t.projectName }} · {{ t.myPart }}</span>
          </span>
          <span class="chip" [style.background]="status[t.card.status].color + '22'"><i [class]="status[t.card.status].icon"></i><span class="hidden sm:inline">{{ status[t.card.status].label }}</span></span>
          <i [class]="prio[t.card.priority].icon" [style.color]="prio[t.card.priority].color" [title]="t.card.priority"></i>
          <span class="text-xs w-16 text-right" [class.text-red-500]="overdue(t)" [class.muted]="!overdue(t)">{{ t.card.dueDate ? (t.card.dueDate | date: 'd MMM') : '' }}</span>
        </a>
      } @empty {
        <app-empty icon="pi pi-check-circle" title="All clear" text="Nothing assigned to you right now." />
      }
    </div>
  `,
})
export class MyTasksComponent implements OnInit {
  private api = inject(ApiService);
  tasks = signal<MyTask[]>([]);
  view = signal<'all' | 'Developer' | 'Tester'>('all');
  showFinished = signal(false);
  views = [{ label: 'All', value: 'all' }, { label: 'Developing', value: 'Developer' }, { label: 'Testing', value: 'Tester' }];
  status = STATUS_META; prio = PRIORITY_META; typeMeta = TYPE_META;

  visible = computed(() => this.tasks().filter(t => this.view() === 'all' || t.myPart === this.view()));

  ngOnInit() { this.load(); }
  load() { this.api.myTasks(this.showFinished()).subscribe(t => this.tasks.set(t)); }
  overdue(t: MyTask) { return !!t.card.dueDate && t.card.status !== 'Finished' && new Date(t.card.dueDate) < new Date(); }
}
