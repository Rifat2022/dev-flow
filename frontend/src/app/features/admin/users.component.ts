import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule, TableLazyLoadEvent } from 'primeng/table';
import { DrawerModule } from 'primeng/drawer';
import { CheckboxModule } from 'primeng/checkbox';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { MessageService } from 'primeng/api';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { PermissionInfo, Role, UserAccess, UserListItem } from '../../core/models';
import { AvatarComponent, TimeAgoPipe } from '../../shared/ui';

/** User list; open a user to set their roles and any extra permissions just for them. */
@Component({
  selector: 'app-users',
  imports: [FormsModule, ButtonModule, InputTextModule, TableModule, DrawerModule, CheckboxModule, ToggleSwitchModule, AvatarComponent, TimeAgoPipe],
  template: `
    <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
      <div class="flex-1"><h2 class="page-title m-0">Users</h2><p class="muted m-0 text-sm">{{ total() }} accounts</p></div>
      <input pInputText [(ngModel)]="search" (ngModelChange)="reload()" placeholder="Search name, email, mobile" class="sm:w-72" />
    </div>

    <div class="card overflow-hidden">
      <p-table [value]="users()" [lazy]="true" (onLazyLoad)="lazy($event)" [paginator]="true" [rows]="20" [totalRecords]="total()" [loading]="loading()"
               styleClass="p-datatable-sm" [rowHover]="true">
        <ng-template #header>
          <tr><th>User</th><th class="hidden md:table-cell">Contact</th><th>Roles</th><th class="hidden lg:table-cell">Last login</th><th>Active</th><th></th></tr>
        </ng-template>
        <ng-template #body let-u>
          <tr>
            <td><div class="flex items-center gap-3"><app-avatar [name]="u.fullName" [src]="u.avatarUrl" [size]="2.25" /><div><div class="font-medium">{{ u.fullName }}</div><div class="text-xs muted">{{ u.designation }}</div></div></div></td>
            <td class="hidden md:table-cell text-sm"><div>{{ u.email }}</div><div class="muted">{{ u.phoneNumber }}</div></td>
            <td><div class="flex flex-wrap gap-1">@for (r of u.roles; track r) { <span class="chip bg-primary/10 text-primary">{{ r }}</span> }</div></td>
            <td class="hidden lg:table-cell text-sm muted">{{ u.lastLoginAt ? (u.lastLoginAt | timeAgo) : 'Never' }}</td>
            <td><p-toggleswitch [ngModel]="u.isActive" (ngModelChange)="setActive(u, $event)" [disabled]="!canManage() || u.id === auth.user()?.id" /></td>
            <td class="text-right"><p-button icon="pi pi-key" label="Access" size="small" [text]="true" (onClick)="open(u)" /></td>
          </tr>
        </ng-template>
      </p-table>
    </div>

    <p-drawer [visible]="!!access()" (visibleChange)="!$event && access.set(null)" position="right" styleClass="w-full sm:!w-[30rem]" [header]="access()?.fullName ?? ''">
      @if (access(); as a) {
        <div class="flex flex-col gap-6">
          <section>
            <div class="font-semibold mb-2">Roles</div>
            <div class="flex flex-col gap-2">
              @for (r of roles(); track r.id) {
                <label class="flex items-center gap-3 rounded-xl px-3 py-2.5 border border-[var(--app-border)] cursor-pointer">
                  <p-checkbox [binary]="true" [ngModel]="roleIds.has(r.id)" (ngModelChange)="toggleSet(roleIds, r.id, $event)" [disabled]="!canManage()" />
                  <span class="flex-1"><span class="block text-sm font-medium">{{ r.name }}</span><span class="block text-xs muted">{{ r.description }}</span></span>
                </label>
              }
            </div>
          </section>
          <section>
            <div class="font-semibold">Extra permissions</div>
            <div class="text-xs muted mb-2">Given to this user only, on top of their roles. Greyed items already come from a role.</div>
            <div class="flex flex-col gap-1.5">
              @for (p of catalog(); track p.key) {
                <label class="flex items-center gap-3 px-1 py-1 cursor-pointer" [class.opacity-50]="fromRoles().has(p.key)">
                  <p-checkbox [binary]="true" [ngModel]="extra.has(p.key) || fromRoles().has(p.key)" (ngModelChange)="toggleSet(extra, p.key, $event)"
                              [disabled]="!canManage() || fromRoles().has(p.key)" />
                  <span class="text-sm flex-1">{{ p.name }} <span class="text-xs muted">({{ p.group }})</span></span>
                </label>
              }
            </div>
          </section>
          @if (canManage()) { <p-button label="Save access" icon="pi pi-check" (onClick)="save()" styleClass="w-full" /> }
        </div>
      }
    </p-drawer>
  `,
})
export class UsersComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(MessageService);
  auth = inject(AuthService);

  users = signal<UserListItem[]>([]);
  total = signal(0);
  loading = signal(false);
  roles = signal<Role[]>([]);
  catalog = signal<PermissionInfo[]>([]);
  access = signal<UserAccess | null>(null);
  roleIds = new Set<string>();
  extra = new Set<string>();
  search = '';
  private page = 1;
  private version = signal(0);

  canManage = computed(() => this.auth.has('users.manage'));
  /** Permissions the ticked roles already give. */
  fromRoles = computed(() => {
    this.version();
    return new Set(this.roles().filter(r => this.roleIds.has(r.id)).flatMap(r => r.permissions));
  });

  ngOnInit() {
    this.api.permissionCatalog().subscribe(c => this.catalog.set(c));
    if (this.auth.has('roles.manage')) this.api.roles().subscribe(r => this.roles.set(r));
  }

  lazy(e: TableLazyLoadEvent) { this.page = Math.floor((e.first ?? 0) / (e.rows ?? 20)) + 1; this.reload(); }

  reload() {
    this.loading.set(true);
    this.api.users(this.search, this.page, 20).subscribe({
      next: r => { this.users.set(r.items); this.total.set(r.total); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  open(u: UserListItem) {
    this.api.userAccess(u.id).subscribe(a => {
      this.roleIds = new Set(a.roleIds);
      this.extra = new Set(a.extraPermissions);
      this.version.update(v => v + 1);
      this.access.set(a);
    });
  }

  toggleSet(set: Set<string>, key: string, on: boolean) { on ? set.add(key) : set.delete(key); this.version.update(v => v + 1); }

  save() {
    const a = this.access()!;
    const extra = [...this.extra].filter(k => !this.fromRoles().has(k));
    this.api.setUserAccess(a.userId, [...this.roleIds], extra).subscribe(updated => {
      this.access.set(null);
      this.toast.add({ severity: 'success', summary: 'Access updated', detail: `${updated.effectivePermissions.length} permissions` });
      this.reload();
      if (a.userId === this.auth.user()?.id) this.auth.reloadMe().subscribe();
    });
  }

  setActive(u: UserListItem, active: boolean) {
    this.api.setUserActive(u.id, active).subscribe({ next: () => this.reload(), error: () => this.reload() });
  }
}
