import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { Dashboard, PRIORITY_META, STATUS_META } from '../../core/models';
import { AvatarComponent, EmptyStateComponent, TimeAgoPipe } from '../../shared/ui';
import { StatusBarsComponent } from '../../shared/charts';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, RouterLink, ButtonModule, SkeletonModule, AvatarComponent, EmptyStateComponent, TimeAgoPipe, StatusBarsComponent],
  template: `
    <!-- Greeting -->
    <section class="card p-5 md:p-6 mb-4 relative overflow-hidden">
      <div class="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-gradient opacity-20 blur-2xl"></div>
      <div class="relative flex flex-col md:flex-row md:items-center gap-4">
        <div class="flex-1">
          <div class="text-sm muted">{{ today | date: 'EEEE, d MMMM' }}</div>
          <h2 class="text-2xl md:text-3xl font-bold m-0 mt-1 tracking-tight">{{ greeting() }}, <span class="text-gradient">{{ firstName() }}</span></h2>
          <p class="muted m-0 mt-1">Here's what needs your attention today.</p>
        </div>
        <div class="flex gap-2">
          @if (auth.has('projects.create')) { <p-button label="New project" icon="pi pi-plus" routerLink="/projects" [queryParams]="{ new: 1 }" /> }
          <p-button label="My tasks" icon="pi pi-check-square" severity="secondary" [outlined]="true" routerLink="/my-tasks" />
        </div>
      </div>
    </section>

    @if (data(); as d) {
      <!-- Stats -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        @for (s of stats(); track s.label) {
          <a [routerLink]="s.link" class="card card-hover p-4 no-underline text-[var(--p-text-color)] flex items-center gap-3">
            <span class="w-11 h-11 rounded-2xl flex items-center justify-center text-lg shrink-0" [style.background]="s.bg" [style.color]="s.color"><i [class]="s.icon"></i></span>
            <span class="min-w-0">
              <span class="block text-2xl font-bold tabular-nums leading-none">{{ s.value }}</span>
              <span class="block text-xs muted mt-1 truncate">{{ s.label }}</span>
            </span>
          </a>
        }
      </section>

      <div class="grid lg:grid-cols-3 gap-4">
        <!-- Focus list -->
        <section class="card p-4 lg:col-span-2">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-semibold m-0">Focus</h3>
            <a routerLink="/my-tasks" class="text-sm text-primary no-underline">See all</a>
          </div>
          @for (t of d.focus; track t.card.id) {
            <a [routerLink]="['/board', t.card.projectId]" [queryParams]="{ task: t.card.id }"
               class="flex items-center gap-3 p-3 -mx-1 rounded-xl no-underline text-[var(--p-text-color)] hover:bg-surface-100 dark:hover:bg-surface-800">
              <span class="w-1.5 self-stretch rounded-full" [style.background]="t.projectColor"></span>
              <span class="flex-1 min-w-0">
                <span class="block font-medium truncate">{{ t.card.title }}</span>
                <span class="block text-xs muted truncate">{{ t.card.code }} · {{ t.projectName }} · as {{ t.myPart }}</span>
              </span>
              <span class="chip hidden sm:inline-flex" [style.background]="status[t.card.status].color + '22'"><i [class]="status[t.card.status].icon"></i>{{ status[t.card.status].label }}</span>
              <i [class]="priority[t.card.priority].icon" [style.color]="priority[t.card.priority].color" [title]="t.card.priority + ' priority'"></i>
              @if (t.card.dueDate) { <span class="text-xs muted w-16 text-right">{{ t.card.dueDate | date: 'd MMM' }}</span> }
            </a>
          } @empty {
            <app-empty icon="pi pi-check-circle" title="Nothing on your plate" text="Pick up a task from a project board to get started." />
          }
        </section>

        <!-- My work by status -->
        <section class="card p-4">
          <h3 class="font-semibold m-0 mb-4">My work by status</h3>
          <app-status-bars [data]="d.myTasksByStatus" />
        </section>

        <!-- Today's plan -->
        <section class="card p-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-semibold m-0">Today's plan</h3>
            @if (auth.has('calendar.use')) { <a routerLink="/calendar" class="text-sm text-primary no-underline">Calendar</a> }
          </div>
          @for (e of d.today; track e.id) {
            <div class="flex gap-3 py-2">
              <span class="text-xs muted w-12 shrink-0 pt-0.5">{{ e.allDay ? 'All day' : (e.startAt | date: 'HH:mm') }}</span>
              <span class="w-1 rounded-full" [style.background]="e.color"></span>
              <span class="text-sm" [class.line-through]="e.isCompleted">{{ e.title }}</span>
            </div>
          } @empty {
            <div class="muted text-sm py-6 text-center">No plans for today. <a routerLink="/calendar" class="text-primary no-underline">Plan your day</a></div>
          }
        </section>

        <!-- Activity -->
        <section class="card p-4 lg:col-span-2">
          <h3 class="font-semibold m-0 mb-3">Recent activity</h3>
          @for (a of d.recentActivity; track $index) {
            <div class="flex items-start gap-3 py-2">
              <app-avatar [name]="a.actor.fullName" [src]="a.actor.avatarUrl" [size]="2" />
              <div class="flex-1 min-w-0 text-sm">
                <b>{{ a.actor.fullName }}</b> <span class="muted">{{ describe(a.action, a.toStatus) }}</span>
                <a [routerLink]="['/board', a.projectId]" [queryParams]="{ task: a.taskId }" class="text-primary no-underline"> {{ a.taskTitle }}</a>
                <div class="text-xs muted">{{ a.createdAt | timeAgo }}</div>
              </div>
            </div>
          } @empty {
            <div class="muted text-sm py-6 text-center">No activity yet.</div>
          }
        </section>
      </div>
    } @else {
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        @for (i of [1, 2, 3, 4]; track i) { <p-skeleton height="5rem" borderRadius="1rem" /> }
      </div>
      <p-skeleton height="18rem" borderRadius="1rem" />
    }
  `,
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);
  data = signal<Dashboard | null>(null);
  status = STATUS_META;
  priority = PRIORITY_META;
  today = new Date();

  firstName = computed(() => this.auth.user()?.fullName.split(' ')[0] ?? '');
  greeting = computed(() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; });

  stats = computed(() => {
    const d = this.data();
    if (!d) return [];
    const tile = (label: string, value: number, icon: string, color: string, link: string) =>
      ({ label, value, icon, color, link, bg: `color-mix(in srgb, ${color} 14%, transparent)` });
    return [
      tile('Open tasks', d.openTasks, 'pi pi-check-square', '#6366f1', '/my-tasks'),
      tile('Due this week', d.dueThisWeek, 'pi pi-clock', '#f97316', '/my-tasks'),
      tile('Projects', d.projectCount, 'pi pi-folder', '#10b981', '/projects'),
      tile('Unread messages', d.unreadMessages, 'pi pi-comments', '#ec4899', '/chat'),
    ];
  });

  ngOnInit() { this.api.dashboard().subscribe(d => this.data.set(d)); }

  describe(action: string, to?: string) {
    return to && action === 'Status changed' ? `moved to ${STATUS_META[to as keyof typeof STATUS_META].label}` : action.toLowerCase();
  }
}
