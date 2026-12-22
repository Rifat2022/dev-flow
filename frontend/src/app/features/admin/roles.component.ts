import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ErrorService } from '../../core/error/error.service';
import { PermissionInfo, Role } from '../../core/models';

/** Create roles on the fly and tick which permissions (and so which menu pages) each role gets. */
@Component({
  selector: 'app-roles',
  imports: [FormsModule, ButtonModule, InputTextModule, CheckboxModule],
  template: `
    <div class="flex items-center gap-3 mb-4">
      <div class="flex-1"><h2 class="page-title m-0">Roles & permissions</h2><p class="muted m-0 text-sm">A page is hidden from users whose roles don't grant its permission.</p></div>
      <p-button label="New role" icon="pi pi-plus" (onClick)="select(null)" />
    </div>

    <div class="grid lg:grid-cols-[18rem_1fr] gap-4">
      <!-- Role list -->
      <div class="card p-2 h-fit">
        @for (r of roles(); track r.id) {
          <button type="button" (click)="select(r)" class="w-full text-left flex items-center gap-3 p-3 rounded-xl border-0 cursor-pointer text-[var(--p-text-color)]"
                  [class]="selectedId() === r.id ? 'bg-primary/10' : 'bg-transparent hover:bg-surface-100 dark:hover:bg-surface-800'">
            <span class="w-9 h-9 rounded-xl flex items-center justify-center" [class]="r.isSystem ? 'bg-gradient text-white' : 'bg-surface-100 dark:bg-surface-800'"><i class="pi pi-shield"></i></span>
            <span class="flex-1 min-w-0"><span class="block font-semibold truncate">{{ r.name }}</span><span class="block text-xs muted">{{ r.userCount }} users · {{ r.permissions.length }} permissions</span></span>
            @if (r.isSystem) { <i class="pi pi-lock text-xs muted" title="System role"></i> }
          </button>
        }
      </div>

      <!-- Editor -->
      <div class="card p-5">
        <div class="grid sm:grid-cols-2 gap-4 mb-5">
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Role name *</label>
            <input pInputText [(ngModel)]="form.name" [disabled]="isSystem()" placeholder="e.g. Project Manager" /></div>
          <div class="flex flex-col gap-2"><label class="text-sm font-medium">Description</label>
            <input pInputText [(ngModel)]="form.description" placeholder="What is this role for?" /></div>
        </div>

        @for (g of groups(); track g.name) {
          <div class="mb-4">
            <div class="flex items-center gap-2 mb-2">
              <span class="font-semibold text-sm">{{ g.name }}</span>
              <button type="button" class="text-xs text-primary bg-transparent border-0 cursor-pointer" (click)="toggleGroup(g.items)">toggle all</button>
            </div>
            <div class="grid sm:grid-cols-2 gap-2">
              @for (p of g.items; track p.key) {
                <label class="flex items-center gap-3 rounded-xl px-3 py-2.5 border border-[var(--app-border)] cursor-pointer hover:border-primary/40">
                  <p-checkbox [binary]="true" [ngModel]="form.permissions.has(p.key)" (ngModelChange)="toggle(p.key, $event)" [disabled]="isSuperAdmin()" />
                  <span class="flex-1"><span class="block text-sm">{{ p.name }}</span><span class="block text-xs muted font-mono">{{ p.key }}@if (p.route) { · page {{ p.route }} }</span></span>
                </label>
              }
            </div>
          </div>
        }

        <div class="flex gap-2 justify-end mt-6">
          @if (selectedId() && !isSystem()) { <p-button label="Delete" icon="pi pi-trash" severity="danger" [text]="true" (onClick)="remove()" class="mr-auto" /> }
          <p-button label="Save role" icon="pi pi-check" [loading]="saving()" (onClick)="save()" [disabled]="isSuperAdmin()" />
        </div>
        @if (isSuperAdmin()) { <p class="text-xs muted text-right mt-2">Super Admin always has every permission.</p> }
      </div>
    </div>
  `,
})
export class RolesComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private confirm = inject(ConfirmationService);
  private toast = inject(MessageService);
  private errors = inject(ErrorService);

  roles = signal<Role[]>([]);
  catalog = signal<PermissionInfo[]>([]);
  selectedId = signal<string | null>(null);
  saving = signal(false);
  form = { name: '', description: '', permissions: new Set<string>() };

  groups = computed(() => [...new Set(this.catalog().map(p => p.group))].map(name => ({ name, items: this.catalog().filter(p => p.group === name) })));
  selected = computed(() => this.roles().find(r => r.id === this.selectedId()) ?? null);
  isSystem = computed(() => !!this.selected()?.isSystem);
  isSuperAdmin = computed(() => this.selected()?.name === 'Super Admin');

  ngOnInit() {
    this.api.permissionCatalog().subscribe(c => this.catalog.set(c));
    this.load();
  }

  load(selectId?: string) {
    this.api.roles().subscribe(r => {
      this.roles.set(r);
      const pick = r.find(x => x.id === (selectId ?? this.selectedId())) ?? r[0] ?? null;
      this.select(pick);
    });
  }

  select(r: Role | null) {
    this.selectedId.set(r?.id ?? null);
    this.form = { name: r?.name ?? '', description: r?.description ?? '', permissions: new Set(r?.permissions ?? []) };
  }

  toggle(key: string, on: boolean) { on ? this.form.permissions.add(key) : this.form.permissions.delete(key); }

  toggleGroup(items: PermissionInfo[]) {
    const allOn = items.every(p => this.form.permissions.has(p.key));
    items.forEach(p => this.toggle(p.key, !allOn));
  }

  save() {
    if (!this.form.name.trim()) { this.errors.show('Give the role a name.', 'Name required'); return; }
    this.saving.set(true);
    this.api.saveRole({ id: this.selectedId() ?? undefined, name: this.form.name, description: this.form.description, permissions: [...this.form.permissions] })
      .subscribe({
        next: id => {
          this.saving.set(false);
          this.toast.add({ severity: 'success', summary: 'Role saved' });
          this.load(id);
          this.auth.reloadMe().subscribe(); // my own menu may change
        },
        error: () => this.saving.set(false),
      });
  }

  remove() {
    const r = this.selected()!;
    this.confirm.confirm({
      header: 'Delete role?', message: `Delete "${r.name}"?`, acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.api.deleteRole(r.id).subscribe(() => { this.selectedId.set(null); this.load(); }),
    });
  }
}
