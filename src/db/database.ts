import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CalendarEvent,
  CategoryNote,
  FileReference,
  FinanceTransaction,
  FocusSession,
  Goal,
  Habit,
  JournalEntry,
  LifeEdge,
  LifeNode,
  ScratchBoardRecord,
  SyncConflict,
  TaskItem,
} from '../types/models';

export class OcdecDatabase extends Dexie {
  lifeNodes!: Table<LifeNode, string>;
  lifeEdges!: Table<LifeEdge, string>;
  tasks!: Table<TaskItem, string>;
  goals!: Table<Goal, string>;
  habits!: Table<Habit, string>;
  notes!: Table<CategoryNote, string>;
  files!: Table<FileReference, string>;
  calendarEvents!: Table<CalendarEvent, string>;
  transactions!: Table<FinanceTransaction, string>;
  journalEntries!: Table<JournalEntry, string>;
  scratchBoards!: Table<ScratchBoardRecord, string>;
  focusSessions!: Table<FocusSession, string>;
  settings!: Table<AppSettings, string>;
  syncConflicts!: Table<SyncConflict, string>;

  constructor(name = 'ocdec_life_os_db') {
    super(name);
    this.version(1).stores({
      lifeNodes: 'id, userId, parentId, kind, slug, syncStatus, deletedAt',
      lifeEdges: 'id, userId, sourceId, targetId, syncStatus, deletedAt',
      tasks: 'id, userId, categoryId, nodeId, status, priority, dueDate, isMyDay, syncStatus, deletedAt',
      goals: 'id, userId, categoryId, nodeId, status, syncStatus, deletedAt',
      habits: 'id, userId, categoryId, syncStatus, deletedAt',
      notes: 'id, userId, categoryId, nodeId, pinned, syncStatus, deletedAt',
      files: 'id, userId, categoryId, nodeId, source, syncStatus, deletedAt',
      calendarEvents: 'id, userId, categoryId, start, source, syncStatus, deletedAt',
      settings: 'id, userId',
      syncConflicts: 'id, table, recordId',
    });
    this.version(2).stores({
      transactions: 'id, userId, type, budgetCategory, date, syncStatus, deletedAt',
      journalEntries: 'id, userId, date, syncStatus, deletedAt',
    });
    this.version(3).stores({
      scratchBoards: 'id, userId, isActive, updatedAt, syncStatus, deletedAt',
    });
    this.version(4).stores({
      focusSessions: 'id, userId, dateStr, completed, syncStatus, deletedAt',
    });
  }
}

export const db = new OcdecDatabase();

export function createSyncMeta(userId = 'shivam-local') {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    userId,
    createdAt: now,
    updatedAt: now,
    version: 1,
    deletedAt: null,
    syncStatus: 'pending' as const,
  };
}
