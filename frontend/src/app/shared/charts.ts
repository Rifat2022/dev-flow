import { Component, computed, input, signal } from '@angular/core';
import { STATUS_META, StatusCount, WeekPoint } from '../core/models';

/**
 * Horizontal bars, one per task status. Every bar has its label and value as text,
 * so color is never the only way to read it.
 */
@Component({
  selector: 'app-status-bars',
  template: `
    <div class="flex flex-col gap-2.5">
      @for (row of rows(); track row.status) {
        <div class="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-3 text-sm" [title]="row.label + ': ' + row.count">
          <span class="flex items-center gap-2 truncate"><i [class]="row.icon + ' text-xs muted'"></i>{{ row.label }}</span>
          <span class="h-2.5 rounded-full bg-surface-100 dark:bg-surface-800 overflow-hidden">
            <span class="block h-full rounded-full transition-all duration-500" [style.width.%]="row.pct" [style.background]="row.color"></span>
          </span>
          <span class="text-right font-semibold tabular-nums">{{ row.count }}</span>
        </div>
      }
    </div>
  `,
})
export class StatusBarsComponent {
  data = input<StatusCount[]>([]);
  rows = computed(() => {
    const max = Math.max(1, ...this.data().map(d => d.count));
    return this.data().map(d => ({ ...STATUS_META[d.status], status: d.status, count: d.count, pct: (d.count / max) * 100 }));
  });
}

/** Weekly created vs finished columns, with a hover tooltip per week and a table fallback. */
@Component({
  selector: 'app-weekly-chart',
  template: `
    <div class="flex items-center gap-4 text-xs mb-3">
      <span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:#257de0"></span>Created</span>
      <span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:#008a17"></span>Finished</span>
      <button type="button" class="ml-auto text-xs muted bg-transparent border-0 cursor-pointer underline" (click)="table.set(!table())">
        {{ table() ? 'Show chart' : 'Show table' }}
      </button>
    </div>

    @if (!table()) {
      <div class="relative h-44 flex items-end gap-1.5 border-b border-[var(--app-border)]">
        @for (w of points(); track w.weekStart; let i = $index) {
          <div class="flex-1 h-full flex items-end justify-center gap-[2px] cursor-default rounded-t-md"
               [class.bg-surface-100]="hover() === i" [class.dark:bg-surface-800]="hover() === i"
               (mouseenter)="hover.set(i)" (mouseleave)="hover.set(null)">
            <span class="w-full max-w-3 rounded-t" style="background:#257de0" [style.height.%]="(w.created / max()) * 100"></span>
            <span class="w-full max-w-3 rounded-t" style="background:#008a17" [style.height.%]="(w.finished / max()) * 100"></span>
          </div>
        }
        @if (hover() !== null) {
          @let h = points()[hover()!];
          <div class="absolute -top-2 left-1/2 -translate-x-1/2 card px-3 py-2 text-xs pointer-events-none whitespace-nowrap">
            <div class="font-semibold mb-0.5">Week of {{ label(h.weekStart) }}</div>
            <div>Created <b>{{ h.created }}</b> · Finished <b>{{ h.finished }}</b></div>
          </div>
        }
      </div>
      <div class="flex gap-1.5 mt-1.5">
        @for (w of points(); track w.weekStart; let i = $index) {
          <span class="flex-1 text-center text-[0.65rem] muted truncate">{{ i % labelEvery() === 0 ? label(w.weekStart) : '' }}</span>
        }
      </div>
    } @else {
      <table class="w-full text-sm">
        <thead><tr class="muted text-left"><th class="font-medium py-1">Week of</th><th class="font-medium text-right">Created</th><th class="font-medium text-right">Finished</th></tr></thead>
        <tbody>
          @for (w of points(); track w.weekStart) {
            <tr class="border-t border-[var(--app-border)]"><td class="py-1">{{ label(w.weekStart) }}</td><td class="text-right">{{ w.created }}</td><td class="text-right">{{ w.finished }}</td></tr>
          }
        </tbody>
      </table>
    }
  `,
})
export class WeeklyChartComponent {
  points = input<WeekPoint[]>([]);
  hover = signal<number | null>(null);
  table = signal(false);
  max = computed(() => Math.max(1, ...this.points().flatMap(p => [p.created, p.finished])));
  labelEvery = computed(() => Math.max(1, Math.ceil(this.points().length / 6)));
  label(d: string) { return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }
}
