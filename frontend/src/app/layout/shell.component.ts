import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, debounceTime, merge } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { BadgeModule } from 'primeng/badge';
import { DrawerModule } from 'primeng/drawer';
import { MenuModule } from 'primeng/menu';
import { PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService, MenuItem as PMenuItem } from 'primeng/api';
import { AuthService } from '../core/auth/auth.service';
import { ThemeService } from '../core/theme/theme.service';
import { RealtimeService } from '../core/realtime/realtime.service';
import { ApiService } from '../core/api.service';
import { AppNotification } from '../core/models';
import { AvatarComponent, TimeAgoPipe } from '../shared/ui';
import { MENU, MOBILE_TABS } from './menu';
import { AppearanceComponent } from './appearance.component';
import { NotesPanelComponent } from './notes-panel.component';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ButtonModule, BadgeModule, DrawerModule, MenuModule, PopoverModule,
    TooltipModule, AvatarComponent, TimeAgoPipe, AppearanceComponent, NotesPanelComponent],
  templateUrl: './shell.component.html',
})
export class ShellComponent implements OnInit {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  private realtime = inject(RealtimeService);
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(MessageService);
  private destroyRef = inject(DestroyRef);

  collapsed = computed(() => this.theme.settings().menuCollapsed);
  menu = computed(() => MENU.filter(m => this.auth.has(m.permission)));
  sections = computed(() => [...new Set(this.menu().map(m => m.section ?? ''))]
    .map(name => ({ name, items: this.menu().filter(m => (m.section ?? '') === name) })));
  mobileTabs = computed(() => MOBILE_TABS.map(r => this.menu().find(m => m.route === r)).filter(m => !!m));

  title = signal('');
  mobileMenuOpen = signal(false);
  settingsOpen = signal(false);
  notesOpen = signal(false);

  /** Alt+N opens or closes Quick notes from anywhere, even while typing. */
  @HostListener('document:keydown', ['$event'])
  onShortcut(e: KeyboardEvent) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyN' && !e.repeat && this.auth.has('notes.use')) {
      e.preventDefault();
      this.notesOpen.update(open => !open);
    }
  }
  notifications = signal<AppNotification[]>([]);
  unreadNotifications = computed(() => this.notifications().filter(n => !n.isRead).length);
  unreadMessages = signal(0);

  userMenu: PMenuItem[] = [
    { label: 'Profile & security', icon: 'pi pi-user', command: () => this.router.navigate(['/profile']) },
    { label: 'Appearance', icon: 'pi pi-palette', command: () => this.settingsOpen.set(true) },
    { separator: true },
    { label: 'Sign out', icon: 'pi pi-sign-out', command: () => this.logout() },
  ];

  ngOnInit() {
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.mobileMenuOpen.set(false);
      this.title.set(this.deepestTitle());
    });
    this.title.set(this.deepestTitle());

    this.realtime.start();
    this.loadNotifications();
    this.loadUnreadMessages();

    this.realtime.notification$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(n => {
      this.toast.add({ severity: 'info', summary: n.title, detail: n.message, life: 5000 });
      this.loadNotifications();
    });
    merge(this.realtime.message$, this.realtime.conversationsChanged$)
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadUnreadMessages());
  }

  isMenuActive(route: string) { return this.router.url.startsWith(route); }

  loadNotifications() { this.api.notifications().subscribe(n => this.notifications.set(n)); }

  loadUnreadMessages() {
    if (!this.auth.has('chat.use')) return;
    this.api.conversations().subscribe(c => this.unreadMessages.set(c.reduce((s, x) => s + x.unreadCount, 0)));
  }

  openNotification(n: AppNotification) {
    if (!n.isRead) this.api.readNotification(n.id).subscribe(() => this.loadNotifications());
    if (n.link) this.router.navigateByUrl(n.link);
  }

  readAll() { this.api.readAllNotifications().subscribe(() => this.loadNotifications()); }

  async logout() {
    await this.realtime.stop();
    await this.auth.logout();
  }

  private deepestTitle(): string {
    let r = this.route.snapshot;
    while (r.firstChild) r = r.firstChild;
    return (r.data?.['title'] as string) ?? '';
  }
}
