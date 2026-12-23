export interface MenuItem { label: string; icon: string; route: string; permission?: string; section?: string; }

/** Side menu. An item is shown only when the user has its permission. */
export const MENU: MenuItem[] = [
  { label: 'Dashboard', icon: 'pi pi-home', route: '/dashboard', permission: 'dashboard.view', section: 'Workspace' },
  { label: 'Projects', icon: 'pi pi-folder', route: '/projects', permission: 'projects.view', section: 'Workspace' },
  { label: 'Task board', icon: 'pi pi-th-large', route: '/board', permission: 'tasks.view', section: 'Workspace' },
  { label: 'My tasks', icon: 'pi pi-check-square', route: '/my-tasks', permission: 'tasks.view', section: 'Workspace' },
  { label: 'Chat', icon: 'pi pi-comments', route: '/chat', permission: 'chat.use', section: 'Collaborate' },
  { label: 'Shared resources', icon: 'pi pi-paperclip', route: '/resources', permission: 'resources.view', section: 'Collaborate' },
  { label: 'My resources', icon: 'pi pi-folder-open', route: '/my-resources', section: 'Personal' },
  { label: 'Calendar', icon: 'pi pi-calendar', route: '/calendar', permission: 'calendar.use', section: 'Personal' },
  { label: 'Reports', icon: 'pi pi-chart-bar', route: '/reports', permission: 'reports.view', section: 'Personal' },
  { label: 'Users', icon: 'pi pi-users', route: '/admin/users', permission: 'users.view', section: 'Administration' },
  { label: 'Roles & permissions', icon: 'pi pi-shield', route: '/admin/roles', permission: 'roles.manage', section: 'Administration' },
];

/** Bottom bar on phones (the last slot opens the full menu). */
export const MOBILE_TABS = ['/dashboard', '/board', '/chat', '/calendar'];
