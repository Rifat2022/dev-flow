import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/guards';
import { ShellComponent } from './layout/shell.component';

/**
 * Every page route carries the permission it needs in `data.permission`.
 * The guard blocks the route and the side menu hides it when the user lacks that permission.
 */
export const routes: Routes = [
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent) },
  { path: 'register', canActivate: [guestGuard], loadComponent: () => import('./features/auth/register.component').then(m => m.RegisterComponent) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', data: { permission: 'dashboard.view', title: 'Dashboard' }, loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'projects', data: { permission: 'projects.view', title: 'Projects' }, loadComponent: () => import('./features/projects/project-list.component').then(m => m.ProjectListComponent) },
      { path: 'projects/:id', data: { permission: 'projects.view', title: 'Project' }, loadComponent: () => import('./features/projects/project-detail.component').then(m => m.ProjectDetailComponent) },
      { path: 'board', data: { permission: 'tasks.view', title: 'Board' }, loadComponent: () => import('./features/board/board.component').then(m => m.BoardComponent) },
      { path: 'board/:projectId', data: { permission: 'tasks.view', title: 'Board' }, loadComponent: () => import('./features/board/board.component').then(m => m.BoardComponent) },
      { path: 'my-tasks', data: { permission: 'tasks.view', title: 'My tasks' }, loadComponent: () => import('./features/board/my-tasks.component').then(m => m.MyTasksComponent) },
      { path: 'chat', data: { permission: 'chat.use', title: 'Chat' }, loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent) },
      { path: 'chat/:id', data: { permission: 'chat.use', title: 'Chat' }, loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent) },
      { path: 'calendar', data: { permission: 'calendar.use', title: 'Calendar' }, loadComponent: () => import('./features/calendar/calendar.component').then(m => m.CalendarComponent) },
      { path: 'resources', data: { permission: 'resources.view', title: 'Shared resources' }, loadComponent: () => import('./features/resources/resources.component').then(m => m.ResourcesComponent) },
      { path: 'my-resources', data: { title: 'My resources' }, loadComponent: () => import('./features/resources/my-resources.component').then(m => m.MyResourcesComponent) },
      { path: 'reports', data: { permission: 'reports.view', title: 'Reports' }, loadComponent: () => import('./features/reports/reports.component').then(m => m.ReportsComponent) },
      { path: 'admin/users', data: { permission: 'users.view', title: 'Users' }, loadComponent: () => import('./features/admin/users.component').then(m => m.UsersComponent) },
      { path: 'admin/roles', data: { permission: 'roles.manage', title: 'Roles & permissions' }, loadComponent: () => import('./features/admin/roles.component').then(m => m.RolesComponent) },
      { path: 'profile', data: { title: 'Profile' }, loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent) },
      { path: 'forbidden', loadComponent: () => import('./features/misc/forbidden.component').then(m => m.ForbiddenComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
