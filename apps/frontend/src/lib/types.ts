import { getReportLocale } from './report-locale.js';
export type Role = 'EMPLOYEE' | 'IT_SUPPORT' | 'ADMIN';
export type Status = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  activeTickets?: number;
}
export interface Directory {
  users: (Pick<User, 'id' | 'name' | 'role'> & { email?: string })[];
  groups: { id: string; name: string; memberCount: number }[];
}
export interface TeamGroup {
  id: string;
  name: string;
  members: { userId: string; user: User }[];
}
export interface Notification {
  id: string;
  kind: 'TICKET_UPDATED' | 'COMMENT' | 'MENTION' | string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  ticket: { id: string; ticketNumber: string; subject: string } | null;
  chatEvent?: { id: string; threadId: string; title: string; startsAt: string; thread: { title: string } } | null;
}
export interface Category {
  id: string;
  name: string;
  isActive: boolean;
}
export interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: Status;
  priority: Priority;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  requesterId: string;
  assigneeId: string | null;
  categoryId: string;
  requester: User;
  assignee: User | null;
  category: Category;
  version: number;
  isUnread?: boolean;
  attachments?: CommentImage[];
}
export interface SavedTicketFilter {
  id: string;
  name: string;
  params: Record<string, string>;
}
export interface TicketReminder {
  id: string;
  dueAt: string;
  note: string;
  completedAt: string | null;
  ticket: Pick<Ticket, 'id' | 'ticketNumber' | 'subject' | 'status' | 'priority'>;
}
export interface ReminderResponse {
  data: TicketReminder[];
  dueCount: number;
}
export type PersonalTaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type PersonalTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export interface PersonalTask {
  id: string;
  title: string;
  sourceUrl: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  reminderMinutes: number | null;
  status: PersonalTaskStatus;
  priority: PersonalTaskPriority;
  actualDurationSeconds: number;
  timerStartedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface TasksResponse extends Page<PersonalTask> {
  summary: { unfinished: number; inProgress: number; done: number };
  activeTimer: PersonalTask | null;
  dueCount: number;
}
export interface RelatedTicket {
  id: string;
  relation: 'RELATED' | 'RECURRENCE';
  canRemove: boolean;
  ticket: Pick<Ticket, 'id' | 'ticketNumber' | 'subject' | 'status' | 'priority'>;
}
export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
export interface TicketNavigationState {
  from?: string;
  returnState?: TicketNavigationState | null;
  createdTicket?: { id: string; ticketNumber: string };
}
export interface Comment {
  id: string;
  body: string;
  createdAt: string;
  author: User;
  hasQuote?: boolean;
  quotedComment?: QuoteSource | null;
  attachments?: CommentImage[];
}
export interface QuoteSource {
  id: string;
  body: string;
  createdAt: string;
  author: User;
  imageCount: number;
}
export interface CommentImage {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  position: number;
}
export interface Activity {
  id: string;
  action: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  oldDisplay?: string | null;
  newDisplay?: string | null;
  createdAt: string;
  actor: { name: string } | null;
  ticket?: { id: string; ticketNumber: string; subject: string };
}
export interface Session {
  user: User;
  csrfToken: string;
  workspace: string;
  demo: boolean;
  /** Public sandbox: guest session, no uploads, resets on a schedule. */
  publicDemo?: boolean;
  demoExpiresAt?: string;
}
export interface Summary {
  open: number;
  inProgress: number;
  resolvedThisWeek: number;
  averageResolution: number | null;
  activeByPriority: { priority: Priority; count: number }[];
  weeklyVolume: { day: string; created: number; resolved: number }[];
  recentTickets: Ticket[];
  activities: Activity[];
  weekStart: string;
  weekEnd: string;
}
export interface SlaTarget {
  priority: Priority;
  firstResponseHours: number;
  resolutionHours: number;
}
export interface SlaSettings {
  enabled: boolean;
  targets: SlaTarget[];
}
export interface WeeklyReport {
  from: string;
  to: string;
  created: number;
  resolved: number;
  averageResolutionHours: number | null;
  statusCounts: { status: Status; count: number }[];
  weekly: { week: string; created: number; resolved: number }[];
  sla: {
    enabled: boolean;
    response: {
      tracked: number;
      responded: number;
      withinTarget: number;
      breached: number;
      overdue: number;
      waiting: number;
      unknown: number;
      attainmentPercent: number | null;
    } | null;
    resolution: {
      resolved: number;
      withinTarget: number;
      breached: number;
      attainmentPercent: number | null;
    } | null;
  };
  targets: SlaTarget[];
}
export const statuses: Record<Status, string> = {
  OPEN: 'Terbuka',
  IN_PROGRESS: 'Diproses',
  RESOLVED: 'Selesai',
  CLOSED: 'Ditutup',
};
export const priorities: Record<Priority, string> = {
  LOW: 'Rendah',
  MEDIUM: 'Sedang',
  HIGH: 'Tinggi',
  URGENT: 'Mendesak',
};
export const statusHints: Record<Status, string> = {
  OPEN: 'Laporan sudah tercatat dan menunggu penanganan.',
  IN_PROGRESS: 'Tim support sedang menangani kendala ini.',
  RESOLVED: 'Kendala ditandai selesai. Balas di detail tiket jika masih membutuhkan bantuan.',
  CLOSED: 'Penanganan tiket sudah ditutup.',
};
export const roles: Record<Role, string> = {
  EMPLOYEE: 'Karyawan',
  IT_SUPPORT: 'IT Support',
  ADMIN: 'Admin',
};
export const transitions: Record<Status, Status[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['OPEN', 'RESOLVED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};
export const fields: Record<string, string> = {
  status: 'Status',
  priority: 'Prioritas',
  category_id: 'Kategori',
  assignee_id: 'Ditugaskan ke',
};
export const date = (value: string, long = false) =>
  new Intl.DateTimeFormat(getReportLocale(), {
    dateStyle: long ? 'medium' : 'short',
    ...(long ? { timeStyle: 'short' as const } : {}),
  }).format(new Date(value));
