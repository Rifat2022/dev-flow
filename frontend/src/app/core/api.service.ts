import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { ErrorService } from './error/error.service';
import { Injectable, inject } from '@angular/core';
import {
  AppNotification, Board, CalendarEvent, ChatMessage, CommentType, Conversation, ConversationDetail, CurrentUser,
  Dashboard, MyReport, MyResource, MyTask, Note, PagedResult, PermissionInfo, ProjectDetail, ProjectListItem, ProjectReport,
  ProjectRole, ProjectStatus, Resource, Role, Session, Sprint, TaskCard, TaskDetail, TaskPriority, TaskStatus, TaskType,
  TeamMember, UserAccess, UserBrief, UserListItem,
} from './models';

/** Builds query params, dropping empty values. */
function params(obj: Record<string, unknown>): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(obj)) if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
  return p;
}

export interface TaskForm {
  title: string; description?: string | null; type: TaskType; priority: TaskPriority;
  developerId?: string | null; testerId?: string | null; sprintId?: string | null; dueDate?: string | null; estimatedHours?: number | null;
}

/** Every API call in one place, grouped by area. */
/** Largest file the server accepts (Storage:MaxFileSizeMb). */
export const MAX_UPLOAD_MB = 200;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private errors = inject(ErrorService);

  /** Stops an upload before it starts when the file is over the server's limit, with a clear message. */
  private tooLarge(file: File | null | undefined): Observable<never> | null {
    if (!file || file.size <= MAX_UPLOAD_MB * 1024 * 1024) return null;
    this.errors.show(`"${file.name}" is larger than ${MAX_UPLOAD_MB} MB. Choose a smaller file.`, 'File too large');
    return throwError(() => new Error('File too large'));
  }

  // ---- Account
  sessions = () => this.http.get<Session[]>('api/auth/sessions');
  revokeSession = (id: string) => this.http.delete<void>(`api/auth/sessions/${id}`);
  updateProfile = (body: { fullName: string; designation?: string; email?: string; phoneNumber?: string }) =>
    this.http.put<CurrentUser>('api/auth/me', body);
  uploadAvatar = (photo: Blob) => {
    const f = new FormData();
    f.append('file', photo, 'avatar.jpg');
    return this.http.post<CurrentUser>('api/auth/me/avatar', f);
  };
  removeAvatar = () => this.http.delete<CurrentUser>('api/auth/me/avatar');
  changePassword = (currentPassword: string, newPassword: string) =>
    this.http.post<void>('api/auth/change-password', { currentPassword, newPassword });

  // ---- Users & roles
  searchUsers = (term: string) => this.http.get<UserBrief[]>('api/users/search', { params: params({ term }) });
  users = (search: string, page: number, pageSize: number) =>
    this.http.get<PagedResult<UserListItem>>('api/users', { params: params({ search, page, pageSize }) });
  userAccess = (id: string) => this.http.get<UserAccess>(`api/users/${id}/access`);
  setUserAccess = (id: string, roleIds: string[], extraPermissions: string[]) =>
    this.http.put<UserAccess>(`api/users/${id}/access`, { roleIds, extraPermissions });
  setUserActive = (id: string, isActive: boolean) => this.http.put<void>(`api/users/${id}/active`, { isActive });
  permissionCatalog = () => this.http.get<PermissionInfo[]>('api/roles/permissions');
  roles = () => this.http.get<Role[]>('api/roles');
  saveRole = (role: { id?: string; name: string; description?: string; permissions: string[] }) =>
    role.id ? this.http.put<string>(`api/roles/${role.id}`, role) : this.http.post<string>('api/roles', role);
  deleteRole = (id: string) => this.http.delete<void>(`api/roles/${id}`);

  // ---- Projects
  projects = (includeArchived = false) => this.http.get<ProjectListItem[]>('api/projects', { params: params({ includeArchived }) });
  project = (id: string) => this.http.get<ProjectDetail>(`api/projects/${id}`);
  createProject = (body: { name: string; description?: string; estimatedDeadline?: string | null; color?: string; members?: { userId: string; role: ProjectRole }[] }) =>
    this.http.post<string>('api/projects', body);
  updateProject = (id: string, body: { name: string; description?: string; estimatedDeadline?: string | null; status: ProjectStatus; color?: string }) =>
    this.http.put<void>(`api/projects/${id}`, { id, ...body });
  deleteProject = (id: string) => this.http.delete<void>(`api/projects/${id}`);
  addMembers = (id: string, members: { userId: string; role: ProjectRole }[]) => this.http.post<void>(`api/projects/${id}/members`, members);
  changeMemberRole = (id: string, userId: string, role: ProjectRole) => this.http.put<void>(`api/projects/${id}/members/${userId}`, { role });
  removeMember = (id: string, userId: string) => this.http.delete<void>(`api/projects/${id}/members/${userId}`);
  sprints = (projectId: string) => this.http.get<Sprint[]>(`api/projects/${projectId}/sprints`);
  saveSprint = (projectId: string, s: { id?: string; name: string; goal?: string; startDate: string; endDate: string }) =>
    s.id ? this.http.put<string>(`api/projects/${projectId}/sprints/${s.id}`, { projectId, ...s })
         : this.http.post<string>(`api/projects/${projectId}/sprints`, { projectId, ...s });
  deleteSprint = (projectId: string, id: string) => this.http.delete<void>(`api/projects/${projectId}/sprints/${id}`);

  // ---- Resources
  resources = (projectId?: string | null, search?: string) => this.http.get<Resource[]>('api/resources', { params: params({ projectId, search }) });
  uploadResource = (projectId: string, file: File, title?: string, folder?: string, description?: string) => {
    const big = this.tooLarge(file); if (big) return big;
    const f = new FormData();
    f.append('projectId', projectId); f.append('file', file);
    if (title) f.append('title', title);
    if (folder) f.append('folder', folder);
    if (description) f.append('description', description);
    return this.http.post<string>('api/resources', f);
  };
  deleteResource = (id: string) => this.http.delete<void>(`api/resources/${id}`);
  resourceUrl = (id: string) => `api/resources/${id}/download`;

  // ---- My resources (private files)
  myResources = (search?: string) => this.http.get<MyResource[]>('api/my-resources', { params: params({ search }) });
  uploadMyResource = (file: File, title?: string, folder?: string, description?: string) => {
    const big = this.tooLarge(file); if (big) return big;
    const f = new FormData();
    f.append('file', file);
    if (title) f.append('title', title);
    if (folder) f.append('folder', folder);
    if (description) f.append('description', description);
    return this.http.post<string>('api/my-resources', f);
  };
  deleteMyResource = (id: string) => this.http.delete<void>(`api/my-resources/${id}`);
  myResourceUrl = (id: string) => `api/my-resources/${id}/download`;

  // ---- Tasks
  board = (projectId: string, f: { sprintId?: string | null; assigneeId?: string | null; search?: string } = {}) =>
    this.http.get<Board>(`api/tasks/board/${projectId}`, { params: params(f) });
  myTasks = (includeFinished = false) => this.http.get<MyTask[]>('api/tasks/mine', { params: params({ includeFinished }) });
  task = (id: string) => this.http.get<TaskDetail>(`api/tasks/${id}`);
  createTask = (projectId: string, t: TaskForm) => this.http.post<string>('api/tasks', { projectId, ...t });
  updateTask = (id: string, t: TaskForm) => this.http.put<void>(`api/tasks/${id}`, { id, ...t });
  deleteTask = (id: string) => this.http.delete<void>(`api/tasks/${id}`);
  moveTask = (id: string, status: TaskStatus, sortOrder: number, note?: string | null) =>
    this.http.put<TaskCard>(`api/tasks/${id}/move`, { id, status, sortOrder, note });
  assignTask = (id: string, part: 'developer' | 'tester', userId: string | null) =>
    this.http.put<void>(`api/tasks/${id}/assign`, { id, part, userId });
  commentTask = (id: string, content: string, type: CommentType) => this.http.post<string>(`api/tasks/${id}/comments`, { taskId: id, content, type });
  attachToTask = (id: string, file: File) => { const big = this.tooLarge(file); if (big) return big; const f = new FormData(); f.append('file', file); return this.http.post<string>(`api/tasks/${id}/attachments`, f); };
  deleteAttachment = (attachmentId: string) => this.http.delete<void>(`api/tasks/attachments/${attachmentId}`);
  attachmentUrl = (attachmentId: string) => `api/tasks/attachments/${attachmentId}`;

  // ---- Chat
  conversations = () => this.http.get<Conversation[]>('api/chat/conversations');
  conversation = (id: string) => this.http.get<ConversationDetail>(`api/chat/conversations/${id}`);
  startDirect = (userId: string) => this.http.post<string>(`api/chat/direct/${userId}`, {});
  createGroup = (name: string, memberIds: string[]) => this.http.post<string>('api/chat/groups', { name, memberIds });
  updateGroup = (id: string, body: { add: string[]; remove: string[]; name?: string }) =>
    this.http.put<void>(`api/chat/groups/${id}`, { conversationId: id, ...body });
  messages = (conversationId: string, before?: string) =>
    this.http.get<ChatMessage[]>(`api/chat/conversations/${conversationId}/messages`, { params: params({ before }) });
  sendMessage = (conversationId: string, content: string, file?: File | null) => {
    const big = this.tooLarge(file); if (big) return big;
    const f = new FormData();
    if (content) f.append('content', content);
    if (file) f.append('file', file);
    return this.http.post<ChatMessage>(`api/chat/conversations/${conversationId}/messages`, f);
  };
  markRead = (conversationId: string) => this.http.post<void>(`api/chat/conversations/${conversationId}/read`, {});
  deleteMessage = (id: string) => this.http.delete<void>(`api/chat/messages/${id}`);
  messageFileUrl = (id: string) => `api/chat/messages/${id}/file`;

  // ---- Calendar
  /** userId: a team member's calendar (team leads only, read-only). */
  events = (from: Date, to: Date, userId?: string | null) =>
    this.http.get<CalendarEvent[]>('api/calendar', { params: params({ from: from.toISOString(), to: to.toISOString(), userId }) });
  saveEvent = (e: Partial<CalendarEvent> & { title: string; startAt: string; endAt: string }) =>
    e.id ? this.http.put<string>(`api/calendar/${e.id}`, e) : this.http.post<string>('api/calendar', e);
  deleteEvent = (id: string) => this.http.delete<void>(`api/calendar/${id}`);

  // ---- Notes
  notes = (search?: string) => this.http.get<Note[]>('api/notes', { params: params({ search }) });
  saveNote = (n: { id?: string; title?: string; content?: string; color?: string; isPinned: boolean }) =>
    n.id ? this.http.put<string>(`api/notes/${n.id}`, n) : this.http.post<string>('api/notes', n);
  deleteNote = (id: string) => this.http.delete<void>(`api/notes/${id}`);
  uploadNoteAudio = (id: string, blob: Blob, durationSeconds: number) => {
    const f = new FormData();
    f.append('file', blob, 'recording.webm');
    f.append('durationSeconds', String(Math.round(durationSeconds)));
    return this.http.post<void>(`api/notes/${id}/audio`, f);
  };
  deleteNoteAudio = (id: string) => this.http.delete<void>(`api/notes/${id}/audio`);
  noteAudioUrl = (id: string, v?: string) => `api/notes/${id}/audio${v ? '?v=' + encodeURIComponent(v) : ''}`;

  // ---- Notifications & reports
  notifications = () => this.http.get<AppNotification[]>('api/notifications');
  readNotification = (id: string) => this.http.post<void>(`api/notifications/${id}/read`, {});
  readAllNotifications = () => this.http.post<void>('api/notifications/read', {});
  dashboard = () => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return this.http.get<Dashboard>('api/reports/dashboard', { params: params({ dayStart: d.toISOString() }) });
  };
  myReport = (from?: string, to?: string) => this.http.get<MyReport>('api/reports/me', { params: params({ from, to }) });
  memberReport = (userId: string, from?: string, to?: string) => this.http.get<MyReport>(`api/reports/users/${userId}`, { params: params({ from, to }) });
  myTeam = () => this.http.get<TeamMember[]>('api/reports/team');
  projectReport = (projectId: string, from?: string, to?: string) =>
    this.http.get<ProjectReport>(`api/reports/projects/${projectId}`, { params: params({ from, to }) });
}
