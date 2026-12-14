export type SyncStatus = 'synced' | 'pending' | 'conflict';

export interface SyncMetadata {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
  syncStatus: SyncStatus;
}

export type LifeNodeKind = 'root' | 'category' | 'subcategory';
export type LifeNodeShape = 'rounded' | 'pill' | 'card';

export interface LifeNode extends SyncMetadata {
  parentId: string | null;
  kind: LifeNodeKind;
  slug?: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  shape: LifeNodeShape;
  position: { x: number; y: number };
  isExpanded: boolean;
  order: number;
}

export type EdgeSide = 'auto' | 't' | 'r' | 'b' | 'l';

export interface LifeEdge extends SyncMetadata {
  sourceId: string;
  targetId: string;
  sourceHandle?: EdgeSide;
  targetHandle?: EdgeSide;
  color?: string;
  label?: string;
  dashed?: boolean;
  isHierarchical: boolean;
}

export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low';
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface TimeEntry {
  id: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  note?: string;
}

export interface TaskAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  source: 'local' | 'gdrive';
  urlOrData: string;
  addedAt: string;
}

export interface TaskItem extends SyncMetadata {
  title: string;
  description: string;
  categoryId: string;
  nodeId: string; // category or subcategory node ID
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD
  startTime?: string | null; // HH:mm
  durationMinutes?: number;
  subtasks: Subtask[];
  dependencies: string[]; // IDs of tasks that block this task
  recurrence: RecurrenceRule;
  notes: string;
  attachments: TaskAttachment[];
  comments: TaskComment[];
  timeEntries: TimeEntry[];
  totalTimeSeconds: number;
  isMyDay: boolean;
  tags: string[];
  completedAt: string | null;
}

export interface Milestone {
  id: string;
  title: string;
  completed: boolean;
  dueDate?: string | null;
  linkedTaskIds: string[];
}

export type GoalHorizon = 'short-term' | 'quarter' | 'year' | 'long-term';

export interface Goal extends SyncMetadata {
  categoryId: string;
  nodeId: string;
  title: string;
  description: string;
  targetDate: string | null;
  progress: number; // 0-100
  autoProgress: boolean;
  milestones: Milestone[];
  status: 'active' | 'completed' | 'paused';
  visionMotto?: string;
  visionImage?: string;
  horizon?: GoalHorizon;
}

export type HabitType = 'yes_no' | 'numeric' | 'duration' | 'frequency';

export type HabitScheduleType =
  | 'daily'
  | 'weekdays'
  | 'selected_days'
  | 'times_per_week'
  | 'custom_interval';

export type HabitDayStatus = 'completed' | 'skipped' | 'paused';

export interface HabitDayLog {
  status: HabitDayStatus;
  value?: number;
  scheduledSnapshot?: boolean;
}

export interface Habit extends SyncMetadata {
  categoryId: string;
  title: string;
  frequency: 'daily' | 'weekly';
  targetPerWeek: number;
  color: string;
  completions: Record<string, boolean>; // YYYY-MM-DD -> true
  habitType?: HabitType;
  targetValue?: number;
  unit?: string;
  scheduleType?: HabitScheduleType;
  scheduledDays?: number[]; // 0 (Sun) - 6 (Sat)
  customIntervalDays?: number;
  startDate?: string; // YYYY-MM-DD
  paused?: boolean;
  archived?: boolean;
  logs?: Record<string, HabitDayLog>;
}

export interface CategoryNote extends SyncMetadata {
  categoryId: string;
  nodeId: string;
  title: string;
  content: string;
  pinned: boolean;
}

export interface FileReference extends SyncMetadata {
  categoryId: string;
  nodeId: string;
  name: string;
  mimeType: string;
  size: number;
  source: 'local' | 'gdrive';
  urlOrData: string;
  folderPath?: string;
}

export interface CalendarEvent extends SyncMetadata {
  title: string;
  description?: string;
  start: string; // ISO string
  end: string; // ISO string
  allDay?: boolean;
  recurrence?: RecurrenceRule;
  timeZone?: string;
  categoryId?: string;
  source: 'local' | 'google';
  externalId?: string;
  location?: string;
}

export interface FinanceTransaction extends SyncMetadata {
  title: string;
  amount: number;
  type: 'income' | 'expense';
  budgetCategory: string;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface JournalEntry extends SyncMetadata {
  date: string; // YYYY-MM-DD
  mood: 1 | 2 | 3 | 4 | 5;
  energy: 1 | 2 | 3 | 4 | 5;
  highlights: string;
  reflection: string;
}

export interface DashboardWidgetConfig {
  id: string;
  type:
  | 'my_day'
  | 'productivity_score'
  | 'upcoming_deadlines'
  | 'active_goals'
  | 'habit_streaks'
  | 'category_progress'
  | 'quick_notes'
  | 'calendar_agenda';
  title: string;
  visible: boolean;
  order: number;
  span: 1 | 2;
}

export interface SyncConflict {
  id: string;
  table: string;
  recordId: string;
  localRecord: Record<string, unknown>;
  remoteRecord: Record<string, unknown>;
  detectedAt: string;
}

export interface AppSettings {
  id: string;
  userId: string;
  userName: string;
  userTagline: string;
  notificationsEnabled: boolean;
  googleClientId: string;
  googleConnected: boolean;
  googleEmail?: string;
  cloudSyncMode: 'local-only' | 'simulated-cloud' | 'custom-endpoint';
  cloudSyncEndpoint: string;
  lastSyncedAt: string | null;
  dashboardWidgets: DashboardWidgetConfig[];
}

export type ScratchItemKind = 'sticky' | 'rect' | 'text' | 'path' | 'arrow';

export interface ScratchBoardItem {
  id: string;
  kind: ScratchItemKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  points?: Array<{ x: number; y: number }>;
  text?: string;
  color: string;
  strokeWidth?: number;
}

export interface ScratchBoardNode {
  id: string;
  kind: 'center' | 'tile' | 'sticky' | 'checklist' | 'link';
  title: string;
  content?: string;
  url?: string;
  color: string;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  textSize?: 'sm' | 'md' | 'lg' | 'xl';
  checklistItems?: Array<{ id: string; text: string; done: boolean }>;
}

export interface ScratchBoardEdge {
  id: string;
  sourceId: string;
  targetId: string;
  sourceHandle?: EdgeSide;
  targetHandle?: EdgeSide;
  label?: string;
  color?: string;
  dashed?: boolean;
}

export interface ScratchBoardRecord extends SyncMetadata {
  title: string;
  isActive: boolean;
  nodes: ScratchBoardNode[];
  edges: ScratchBoardEdge[];
}

export type TreeSpecies = 'oak' | 'pine' | 'cherry' | 'bonsai' | 'cedar';

export interface FocusSession extends SyncMetadata {
  taskId?: string;
  taskTitle?: string;
  species: TreeSpecies;
  durationMinutes: number;
  completed: boolean; // true = healthy tree, false = withered tree
  dateStr: string; // YYYY-MM-DD
  startedAt: string;
  endedAt: string;
}

export type AppView =
  | 'life-map'
  | 'scratch-board'
  | 'my-day'
  | 'calendar'
  | 'tasks'
  | 'goals'
  | 'focus'
  | 'habits'
  | 'analytics'
  | 'integrations'
  | 'settings'
  | 'category';
