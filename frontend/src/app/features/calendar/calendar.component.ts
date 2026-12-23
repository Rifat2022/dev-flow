import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DatePickerModule } from 'primeng/datepicker';
import { CheckboxModule } from 'primeng/checkbox';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { ConfirmationService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { ErrorService } from '../../core/error/error.service';
import { CalendarEvent, TeamMember } from '../../core/models';
import { AvatarComponent } from '../../shared/ui';

const HOUR_PX = 56;          // height of one hour row
const FIRST_HOUR = 0;
const COLORS = ['#6366f1', '#257de0', '#008a17', '#f2a600', '#e24d8b', '#6a4ce2', '#64748b'];

interface Placed { e: CalendarEvent; top: number; height: number; }

/** A personal hour-by-hour planner: week view on desktop, day view on phones. Team leads can also look at (not change) a team member's. */
@Component({
  selector: 'app-calendar',
  imports: [DatePipe, FormsModule, ButtonModule, DialogModule, InputTextModule, TextareaModule, DatePickerModule, CheckboxModule, SelectButtonModule, SelectModule, AvatarComponent],
  template: `
    <div class="card p-3 mb-3 flex flex-wrap items-center gap-2">
      <p-button icon="pi pi-chevron-left" [text]="true" [rounded]="true" severity="secondary" (onClick)="shift(-1)" />
      <p-button label="Today" size="small" severity="secondary" [outlined]="true" (onClick)="goToday()" />
      <p-button icon="pi pi-chevron-right" [text]="true" [rounded]="true" severity="secondary" (onClick)="shift(1)" />
      <h2 class="text-lg font-semibold m-0 ml-1">{{ title() }}</h2>
      <span class="flex-1"></span>
      @if (team().length) {
        <p-select [options]="team()" [ngModel]="viewUserId()" (ngModelChange)="viewUser($event)" optionLabel="fullName" optionValue="id"
                  [showClear]="true" [filter]="team().length > 6" filterBy="fullName" placeholder="My calendar" styleClass="w-full sm:w-56 order-last sm:order-none" appendTo="body">
          <ng-template let-m #item>
            <div class="flex items-center gap-2">
              <app-avatar [name]="m.fullName" [src]="m.avatarUrl" [size]="1.5" />
              <div class="min-w-0"><div class="truncate">{{ m.fullName }}</div><div class="text-xs muted truncate">{{ m.projects.join(', ') }}</div></div>
            </div>
          </ng-template>
          <ng-template let-m #selectedItem>
            <div class="flex items-center gap-2"><app-avatar [name]="m.fullName" [src]="m.avatarUrl" [size]="1.25" /><span class="truncate">{{ m.fullName }}</span></div>
          </ng-template>
        </p-select>
      }
      <p-selectbutton class="hidden md:block" [options]="modes" [ngModel]="mode()" (ngModelChange)="setMode($event)" optionLabel="label" optionValue="value" [allowEmpty]="false" />
      @if (!readOnly()) { <p-button label="Plan" icon="pi pi-plus" (onClick)="create(defaultStart())" /> }
    </div>

    @if (viewedMember(); as m) {
      <div class="card p-3 mb-3 flex items-center gap-3 border-l-4 !border-l-primary">
        <app-avatar [name]="m.fullName" [src]="m.avatarUrl" [size]="2" />
        <div class="flex-1 min-w-0 text-sm"><b>{{ m.fullName }}</b>'s calendar<div class="text-xs muted"><i class="pi pi-eye text-[0.65rem]"></i> View only, you can't change their plans.</div></div>
        <p-button label="Back to mine" icon="pi pi-arrow-left" size="small" [text]="true" (onClick)="viewUser(null)" />
      </div>
    }

    <!-- Day strip for phones -->
    <div class="md:hidden flex gap-1.5 overflow-x-auto scroll-thin mb-3">
      @for (d of weekOf(anchor()); track d.toISOString()) {
        <button type="button" (click)="anchor.set(d); load()" class="card shrink-0 w-12 py-2 flex flex-col items-center gap-0.5 cursor-pointer text-[var(--p-text-color)]"
                [class.!bg-primary]="same(d, anchor())" [class.!text-primary-contrast]="same(d, anchor())">
          <span class="text-[0.65rem] uppercase">{{ d | date: 'EEE' }}</span><span class="font-bold">{{ d | date: 'd' }}</span>
        </button>
      }
    </div>

    <div class="card overflow-hidden">
      <!-- Day headers -->
      <div class="grid border-b border-[var(--app-border)]" [style.gridTemplateColumns]="cols()">
        <div></div>
        @for (d of days(); track d.toISOString()) {
          <div class="py-2 text-center border-l border-[var(--app-border)]">
            <div class="text-xs muted uppercase">{{ d | date: 'EEE' }}</div>
            <div class="text-lg font-bold inline-flex w-9 h-9 items-center justify-center rounded-full" [class]="same(d, today) ? 'bg-gradient text-white' : ''">{{ d | date: 'd' }}</div>
          </div>
        }
      </div>
      <!-- All-day row -->
      @if (hasAllDay()) {
        <div class="grid border-b border-[var(--app-border)]" [style.gridTemplateColumns]="cols()">
          <div class="text-[0.65rem] muted p-1 text-right">all day</div>
          @for (d of days(); track d.toISOString()) {
            <div class="border-l border-[var(--app-border)] p-1 flex flex-col gap-1">
              @for (e of allDay(d); track e.id) {
                <button type="button" (click)="edit(e)" class="text-left text-xs text-white rounded-md px-2 py-1 border-0 cursor-pointer truncate" [style.background]="e.color">{{ e.title }}</button>
              }
            </div>
          }
        </div>
      }
      <!-- Hour grid -->
      <div class="overflow-y-auto scroll-thin max-h-[calc(100dvh-17rem)]" #grid>
        <div class="grid relative" [style.gridTemplateColumns]="cols()">
          <div>
            @for (h of hours; track h) { <div class="text-[0.65rem] muted text-right pr-2 -translate-y-1.5" [style.height.px]="hourPx">{{ h === 0 ? '' : label(h) }}</div> }
          </div>
          @for (d of days(); track d.toISOString()) {
            <div class="relative border-l border-[var(--app-border)]">
              @for (h of hours; track h) {
                <div class="border-t border-[var(--app-border)]" [class]="readOnly() ? '' : 'hover:bg-primary/5 cursor-pointer'" [style.height.px]="hourPx" (click)="!readOnly() && create(at(d, h))"></div>
              }
              @if (same(d, today)) { <div class="absolute inset-x-0 h-0.5 bg-red-500 z-10 pointer-events-none" [style.top.px]="nowTop()"><span class="absolute -left-1 -top-1 w-2.5 h-2.5 rounded-full bg-red-500"></span></div> }
              @for (p of placed(d); track p.e.id) {
                <button type="button" (click)="edit(p.e)"
                        class="absolute left-1 right-1 rounded-lg px-2 py-1 text-left text-xs text-white border-0 cursor-pointer overflow-hidden shadow-sm hover:brightness-110"
                        [style.top.px]="p.top" [style.height.px]="p.height" [style.background]="p.e.color" [class.opacity-60]="p.e.isCompleted">
                  <div class="font-semibold truncate" [class.line-through]="p.e.isCompleted">{{ p.e.title }}</div>
                  @if (p.height > 34) { <div class="opacity-90">{{ p.e.startAt | date: 'HH:mm' }} – {{ p.e.endAt | date: 'HH:mm' }}</div> }
                </button>
              }
            </div>
          }
        </div>
      </div>
    </div>

    <!-- Event dialog -->
    <p-dialog [header]="readOnly() ? 'Plan' : form.id ? 'Edit plan' : 'New plan'" [(visible)]="dialogOpen" [modal]="true" [draggable]="false" [style]="{ width: '30rem' }" [breakpoints]="{ '640px': '96vw' }">
      <fieldset [disabled]="readOnly()" class="flex flex-col gap-4 border-0 p-0 m-0 min-w-0">
        <input pInputText [(ngModel)]="form.title" placeholder="What will you do?" class="text-lg font-medium" />
        <div class="flex items-center gap-2"><p-checkbox [(ngModel)]="form.allDay" [binary]="true" inputId="allday" /><label for="allday" class="text-sm">All day</label></div>
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1"><label class="text-xs muted">Start</label>
            <p-datepicker [(ngModel)]="form.start" [showTime]="!form.allDay" hourFormat="24" dateFormat="d M yy" appendTo="body" styleClass="w-full" [stepMinute]="15" /></div>
          <div class="flex flex-col gap-1"><label class="text-xs muted">End</label>
            <p-datepicker [(ngModel)]="form.end" [showTime]="!form.allDay" hourFormat="24" dateFormat="d M yy" appendTo="body" styleClass="w-full" [stepMinute]="15" /></div>
        </div>
        <textarea pTextarea [(ngModel)]="form.description" rows="3" placeholder="Notes (optional)"></textarea>
        <div class="flex items-center gap-2">
          @for (c of colors; track c) {
            <button type="button" (click)="form.color = c" class="w-7 h-7 rounded-full border-2 cursor-pointer" [style.background]="c"
                    [style.borderColor]="form.color === c ? 'var(--p-text-color)' : 'transparent'"></button>
          }
        </div>
        @if (form.id) { <div class="flex items-center gap-2"><p-checkbox [(ngModel)]="form.isCompleted" [binary]="true" inputId="done" [disabled]="readOnly()" /><label for="done" class="text-sm">Completed</label></div> }
      </fieldset>
      <ng-template #footer>
        @if (readOnly()) {
          <p-button label="Close" severity="secondary" (onClick)="dialogOpen = false" />
        } @else {
          @if (form.id) { <p-button icon="pi pi-trash" severity="danger" [text]="true" (onClick)="remove()" class="mr-auto" /> }
          <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="dialogOpen = false" />
          <p-button label="Save" icon="pi pi-check" (onClick)="save()" />
        }
      </ng-template>
    </p-dialog>
  `,
})
export class CalendarComponent implements OnInit {
  private api = inject(ApiService);
  private confirm = inject(ConfirmationService);
  private errors = inject(ErrorService);

  hourPx = HOUR_PX;
  hours = Array.from({ length: 24 - FIRST_HOUR }, (_, i) => i + FIRST_HOUR);
  colors = COLORS;
  modes = [{ label: 'Week', value: 'week' }, { label: 'Day', value: 'day' }];
  today = new Date();

  isPhone = window.matchMedia('(max-width: 767px)').matches;
  mode = signal<'week' | 'day'>(this.isPhone ? 'day' : 'week');
  anchor = signal(new Date());
  events = signal<CalendarEvent[]>([]);
  /** People in projects I lead; empty for everyone else, which hides the picker. */
  team = signal<TeamMember[]>([]);
  /** Whose calendar is shown: null = mine. */
  viewUserId = signal<string | null>(null);
  viewedMember = computed(() => this.team().find(m => m.id === this.viewUserId()) ?? null);
  readOnly = computed(() => !!this.viewUserId());
  dialogOpen = false;
  form = this.blank(new Date());

  days = computed(() => (this.mode() === 'day' ? [this.startOfDay(this.anchor())] : this.weekOf(this.anchor())));
  cols = computed(() => `3.25rem repeat(${this.days().length}, minmax(0, 1fr))`);
  title = computed(() => {
    const d = this.days();
    const fmt = (x: Date, o: Intl.DateTimeFormatOptions) => x.toLocaleDateString(undefined, o);
    return d.length === 1 ? fmt(d[0], { weekday: 'long', day: 'numeric', month: 'long' })
      : `${fmt(d[0], { day: 'numeric', month: 'short' })} – ${fmt(d[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  });
  hasAllDay = computed(() => this.events().some(e => e.allDay));

  ngOnInit() {
    this.load();
    this.api.myTeam().subscribe(t => this.team.set(t));
    setTimeout(() => document.querySelector('[class*="max-h-[calc(100dvh-17rem)]"]')?.scrollTo({ top: 7 * HOUR_PX }), 50);
  }

  load() {
    const d = this.days();
    const from = d[0];
    const to = new Date(d[d.length - 1]); to.setDate(to.getDate() + 1);
    const who = this.viewUserId();
    this.api.events(from, to, who).subscribe(e => { if (this.viewUserId() === who) this.events.set(e); });
  }

  viewUser(id: string | null) {
    this.viewUserId.set(id);
    this.dialogOpen = false;
    this.events.set([]);
    this.load();
  }

  setMode(m: 'week' | 'day') { this.mode.set(m); this.load(); }
  shift(dir: number) { const a = new Date(this.anchor()); a.setDate(a.getDate() + dir * (this.mode() === 'day' ? 1 : 7)); this.anchor.set(a); this.load(); }
  goToday() { this.anchor.set(new Date()); this.load(); }

  weekOf(date: Date): Date[] {
    const start = this.startOfDay(date);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }

  same(a: Date, b: Date) { return a.toDateString() === b.toDateString(); }
  label(h: number) { return `${String(h).padStart(2, '0')}:00`; }
  at(day: Date, hour: number) { const d = new Date(day); d.setHours(hour, 0, 0, 0); return d; }
  nowTop() { const n = new Date(); return (n.getHours() - FIRST_HOUR + n.getMinutes() / 60) * HOUR_PX; }
  defaultStart() { const d = new Date(this.anchor()); d.setHours(new Date().getHours() + 1, 0, 0, 0); return d; }

  allDay(day: Date) { return this.events().filter(e => e.allDay && new Date(e.startAt) < this.endOf(day) && new Date(e.endAt) > this.startOfDay(day)); }

  placed(day: Date): Placed[] {
    const start = this.startOfDay(day), end = this.endOf(day);
    return this.events().filter(e => !e.allDay && new Date(e.startAt) < end && new Date(e.endAt) > start).map(e => {
      const s = Math.max(new Date(e.startAt).getTime(), start.getTime());
      const f = Math.min(new Date(e.endAt).getTime(), end.getTime());
      const top = ((s - start.getTime()) / 3_600_000 - FIRST_HOUR) * HOUR_PX;
      return { e, top, height: Math.max(22, ((f - s) / 3_600_000) * HOUR_PX - 2) };
    });
  }

  create(start: Date) {
    this.form = this.blank(start);
    this.dialogOpen = true;
  }

  edit(e: CalendarEvent) {
    this.form = { id: e.id, title: e.title, description: e.description ?? '', start: new Date(e.startAt), end: new Date(e.endAt),
      allDay: e.allDay, color: e.color, isCompleted: e.isCompleted, taskId: e.taskId ?? null };
    this.dialogOpen = true;
  }

  save() {
    const f = this.form;
    if (!f.title.trim()) { this.errors.show('Give your plan a title.', 'Title required'); return; }
    let start = f.start, end = f.end;
    if (f.allDay) { start = this.startOfDay(start); end = this.startOfDay(end); end.setDate(end.getDate() + 1); }
    if (end <= start) { this.errors.show('The end time must be after the start time.', 'Check the times'); return; }
    this.api.saveEvent({ id: f.id, title: f.title, description: f.description, startAt: start.toISOString(), endAt: end.toISOString(),
      allDay: f.allDay, color: f.color, isCompleted: f.isCompleted, taskId: f.taskId })
      .subscribe(() => { this.dialogOpen = false; this.load(); });
  }

  remove() {
    this.confirm.confirm({
      header: 'Delete plan?', message: `Remove "${this.form.title}"?`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteEvent(this.form.id!).subscribe(() => { this.dialogOpen = false; this.load(); }),
    });
  }

  private startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  private endOf(d: Date) { const x = this.startOfDay(d); x.setDate(x.getDate() + 1); return x; }

  private blank(start: Date) {
    const end = new Date(start); end.setHours(end.getHours() + 1);
    return { id: undefined as string | undefined, title: '', description: '', start, end, allDay: false, color: COLORS[0], isCompleted: false, taskId: null as string | null };
  }
}
