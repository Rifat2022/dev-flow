// Shapes returned by the API. Enums arrive as strings.

export type ProjectRole = 'TeamLead' | 'Developer' | 'Tester' | 'DevOps' | 'Member';
export type ProjectStatus = 'Active' | 'OnHold' | 'Completed' | 'Archived';
export type TaskStatus = 'Assigned' | 'Development' | 'Done' | 'Testing' | 'ReDevelopment' | 'Finished';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type TaskType = 'Feature' | 'Bug' | 'Improvement' | 'Research';
export type CommentType = 'Comment' | 'TestReview';
export type ConversationType = 'Direct' | 'Group';

export interface ApiError {
  status: number;
  code: string;
  message: string;
  errors?: Record<string, string[]> | null;
  traceId?: string;
}

export interface UserBrief { id: string; fullName: string; avatarUrl?: string | null; designation?: string | null; }

export interface CurrentUser {
  id: string; fullName: string; email?: string | null; phoneNumber?: string | null;
  designation?: string | null; avatarUrl?: string | null; roles: string[]; permissions: string[];
}

export interface AuthResponse { user: CurrentUser; accessExpiresAt: string; }
export interface Session { id: string; deviceName: string; ipAddress?: string; createdAt: string; lastActiveAt: string; isCurrent: boolean; }

export interface PagedResult<T> { items: T[]; total: number; page: number; pageSize: number; }

// ---- Admin
export interface PermissionInfo { key: string; group: string; name: string; route?: string | null; }
export interface Role { id: string; name: string; description?: string; isSystem: boolean; userCount: number; permissions: string[]; }
export interface UserListItem {
  id: string; fullName: string; email?: string; phoneNumber?: string; designation?: string; avatarUrl?: string;
  isActive: boolean; lastLoginAt?: string; roles: string[];
}
export interface UserAccess { userId: string; fullName: string; roleIds: string[]; extraPermissions: string[]; effectivePermissions: string[]; }

// ---- Projects
export interface ProjectListItem {
  id: string; name: string; key: string; description?: string; estimatedDeadline?: string; status: ProjectStatus;
  color: string; myRole: ProjectRole; memberCount: number; totalTasks: number; finishedTasks: number; topMembers: UserBrief[];
}
export interface ProjectMember { userId: string; fullName: string; avatarUrl?: string; designation?: string; role: ProjectRole; joinedAt: string; }
export interface ProjectDetail {
  id: string; name: string; key: string; description?: string; estimatedDeadline?: string; status: ProjectStatus;
  color: string; ownerId: string; myRole: ProjectRole; createdAt: string; members: ProjectMember[];
}
export interface Sprint { id: string; name: string; goal?: string; startDate: string; endDate: string; taskCount: number; finishedCount: number; }
export interface Resource {
  id: string; projectId: string; projectName: string; title: string; description?: string; folder?: string;
  fileName: string; contentType: string; size: number; uploadedBy: UserBrief; createdAt: string;
}

// ---- Tasks
export interface TaskCard {
  id: string; projectId: string; code: string; title: string; type: TaskType; priority: TaskPriority; status: TaskStatus;
  sortOrder: number; sprintId?: string | null; developer?: UserBrief | null; tester?: UserBrief | null; dueDate?: string | null;
  estimatedHours?: number | null; reDevelopmentCount: number; commentCount: number; attachmentCount: number; createdAt: string;
}
export interface Board {
  projectId: string; projectName: string; projectKey: string; myRole: ProjectRole; members: ProjectMember[];
  tasks: TaskCard[]; flow: Record<TaskStatus, TaskStatus[]>;
}
export interface TaskHistory { id: string; action: string; fromStatus?: TaskStatus; toStatus?: TaskStatus; note?: string; actor: UserBrief; createdAt: string; }
export interface TaskComment { id: string; content: string; type: CommentType; author: UserBrief; createdAt: string; }
export interface TaskAttachment { id: string; fileName: string; contentType: string; size: number; uploadedBy: UserBrief; createdAt: string; }
export interface TaskDetail {
  card: TaskCard; description?: string; projectName: string; createdBy: UserBrief; myRole: ProjectRole;
  startedAt?: string; doneAt?: string; finishedAt?: string;
  history: TaskHistory[]; comments: TaskComment[]; attachments: TaskAttachment[];
}
export interface MyTask { card: TaskCard; projectName: string; projectColor: string; myPart: 'Developer' | 'Tester'; }

// ---- Chat
export interface Conversation {
  id: string; type: ConversationType; name: string; avatarUrl?: string; otherUserId?: string; lastMessage?: string;
  lastMessageAt: string; unreadCount: number; memberCount: number; isAdmin: boolean;
}
export interface ConversationMember { userId: string; fullName: string; avatarUrl?: string; designation?: string; isAdmin: boolean; }
export interface ConversationDetail { summary: Conversation; members: ConversationMember[]; }
export interface ChatMessage {
  id: string; conversationId: string; sender: UserBrief; content?: string; attachmentName?: string;
  attachmentContentType?: string; attachmentSize?: number; createdAt: string;
}

// ---- Personal
export interface CalendarEvent {
  id: string; title: string; description?: string; startAt: string; endAt: string; allDay: boolean;
  color: string; taskId?: string | null; isCompleted: boolean;
}
export interface Note {
  id: string; title?: string; content?: string; color: string; isPinned: boolean; hasAudio: boolean;
  audioDurationSeconds?: number; audioContentType?: string; createdAt: string; updatedAt?: string;
}
export interface AppNotification { id: string; title: string; message: string; type: string; link?: string; isRead: boolean; createdAt: string; }

// ---- Reports
export interface StatusCount { status: TaskStatus; count: number; }
export interface WeekPoint { weekStart: string; created: number; finished: number; }
export interface MemberPerformance {
  user: UserBrief; role: ProjectRole; devAssigned: number; devInProgress: number; devFinished: number; devReturned: number;
  avgCycleHours?: number; overdueOpen: number; testsTaken: number; testsPassed: number; testsReturned: number;
}
export interface ProjectReport {
  projectId: string; projectName: string; from: string; to: string; totalTasks: number; finishedInRange: number;
  createdInRange: number; overdueOpen: number; avgCycleHours?: number; returnRate: number;
  byStatus: StatusCount[]; weekly: WeekPoint[]; members: MemberPerformance[];
}
/** A file only its owner can see. */
export interface MyResource {
  id: string; title: string; description?: string; folder?: string; fileName: string; contentType: string; size: number; createdAt: string;
}

/** Someone in a project the signed-in user leads. */
export interface TeamMember extends UserBrief { projects: string[]; }

export interface MyReport {
  from: string; to: string; devFinished: number; devReturned: number; devInProgress: number; avgCycleHours?: number;
  testsTaken: number; testsPassed: number; testsReturned: number; weekly: WeekPoint[];
  byProject: { projectId: string; projectName: string; color: string; developed: number; tested: number }[];
}
export interface Activity { taskId: string; projectId: string; taskTitle: string; action: string; toStatus?: TaskStatus; actor: UserBrief; createdAt: string; }
export interface Dashboard {
  projectCount: number; openTasks: number; dueThisWeek: number; unreadNotifications: number; unreadMessages: number;
  myTasksByStatus: StatusCount[]; focus: MyTask[]; today: CalendarEvent[]; recentActivity: Activity[];
}

// ---- Display helpers shared by many screens
export const STATUS_META: Record<TaskStatus, { label: string; color: string; icon: string }> = {
  // Validated with the dataviz palette checker (CVD-safe in column order); always shown with icon + label.
  Assigned: { label: 'Assigned', color: '#64748b', icon: 'pi pi-inbox' },
  Development: { label: 'Development', color: '#257de0', icon: 'pi pi-code' },
  Done: { label: 'Done', color: '#f2a600', icon: 'pi pi-check' },
  Testing: { label: 'Testing', color: '#6a4ce2', icon: 'pi pi-search' },
  ReDevelopment: { label: 'Re-Development', color: '#e24d8b', icon: 'pi pi-replay' },
  Finished: { label: 'Finished', color: '#008a17', icon: 'pi pi-verified' },
};
export const STATUSES: TaskStatus[] = ['Assigned', 'Development', 'Done', 'Testing', 'ReDevelopment', 'Finished'];

export const PRIORITY_META: Record<TaskPriority, { color: string; icon: string }> = {
  Low: { color: '#94a3b8', icon: 'pi pi-angle-down' },
  Medium: { color: '#3b82f6', icon: 'pi pi-minus' },
  High: { color: '#f97316', icon: 'pi pi-angle-up' },
  Critical: { color: '#ef4444', icon: 'pi pi-angle-double-up' },
};
export const TYPE_META: Record<TaskType, { color: string; icon: string }> = {
  Feature: { color: '#6366f1', icon: 'pi pi-star' },
  Bug: { color: '#ef4444', icon: 'pi pi-exclamation-circle' },
  Improvement: { color: '#10b981', icon: 'pi pi-arrow-up-right' },
  Research: { color: '#06b6d4', icon: 'pi pi-compass' },
};
export const ROLE_LABEL: Record<ProjectRole, string> = {
  TeamLead: 'Team Lead', Developer: 'Developer', Tester: 'Tester', DevOps: 'DevOps Engineer', Member: 'Member',
};
export const PROJECT_ROLES: ProjectRole[] = ['TeamLead', 'Developer', 'Tester', 'DevOps', 'Member'];
