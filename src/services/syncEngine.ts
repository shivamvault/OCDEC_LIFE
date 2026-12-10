import type { OcdecDatabase } from '../db/database';
import type { SyncConflict, SyncMetadata } from '../types/models';

export interface OcdecBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  userId: string;
  data: {
    lifeNodes: unknown[];
    lifeEdges: unknown[];
    tasks: unknown[];
    goals: unknown[];
    habits: unknown[];
    notes: unknown[];
    files: unknown[];
    calendarEvents: unknown[];
    transactions?: unknown[];
    journalEntries?: unknown[];
    focusSessions?: unknown[];
    settings: unknown[];
  };
}

const SIMULATED_CLOUD_KEY = 'ocdec_simulated_cloud_snapshot';
const AUTO_BACKUP_KEY = 'ocdec_auto_backups';

export interface AutoBackupSnapshot {
  id: string;
  createdAt: string;
  taskCount: number;
  eventCount: number;
  treeCount: number;
  payload: OcdecBackupPayload;
}

export async function exportAllData(database: OcdecDatabase, userId = 'shivam-local'): Promise<OcdecBackupPayload> {
  const [lifeNodes, lifeEdges, tasks, goals, habits, notes, files, calendarEvents, transactions, journalEntries, focusSessions, settings] =
    await Promise.all([
      database.lifeNodes.toArray(),
      database.lifeEdges.toArray(),
      database.tasks.toArray(),
      database.goals.toArray(),
      database.habits.toArray(),
      database.notes.toArray(),
      database.files.toArray(),
      database.calendarEvents.toArray(),
      database.transactions.toArray(),
      database.journalEntries.toArray(),
      database.focusSessions.toArray(),
      database.settings.toArray(),
    ]);

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    userId,
    data: { lifeNodes, lifeEdges, tasks, goals, habits, notes, files, calendarEvents, transactions, journalEntries, focusSessions, settings },
  };
}

export async function restoreAllData(database: OcdecDatabase, payload: OcdecBackupPayload): Promise<void> {
  if (!payload || payload.schemaVersion !== 1 || !payload.data) {
    throw new Error('Invalid OCDEC backup file format.');
  }

  await database.transaction(
    'rw',
    [
      database.lifeNodes,
      database.lifeEdges,
      database.tasks,
      database.goals,
      database.habits,
      database.notes,
      database.files,
      database.calendarEvents,
      database.transactions,
      database.journalEntries,
      database.focusSessions,
      database.settings,
      database.syncConflicts,
    ],
    async () => {
      await Promise.all([
        database.lifeNodes.clear(),
        database.lifeEdges.clear(),
        database.tasks.clear(),
        database.goals.clear(),
        database.habits.clear(),
        database.notes.clear(),
        database.files.clear(),
        database.calendarEvents.clear(),
        database.transactions.clear(),
        database.journalEntries.clear(),
        database.focusSessions.clear(),
        database.settings.clear(),
        database.syncConflicts.clear(),
      ]);

      const d = payload.data;
      if (d.lifeNodes?.length) await database.lifeNodes.bulkPut(d.lifeNodes as never[]);
      if (d.lifeEdges?.length) await database.lifeEdges.bulkPut(d.lifeEdges as never[]);
      if (d.tasks?.length) await database.tasks.bulkPut(d.tasks as never[]);
      if (d.goals?.length) await database.goals.bulkPut(d.goals as never[]);
      if (d.habits?.length) await database.habits.bulkPut(d.habits as never[]);
      if (d.notes?.length) await database.notes.bulkPut(d.notes as never[]);
      if (d.files?.length) await database.files.bulkPut(d.files as never[]);
      if (d.calendarEvents?.length) await database.calendarEvents.bulkPut(d.calendarEvents as never[]);
      if (d.transactions?.length) await database.transactions.bulkPut(d.transactions as never[]);
      if (d.journalEntries?.length) await database.journalEntries.bulkPut(d.journalEntries as never[]);
      if (d.focusSessions?.length) await database.focusSessions.bulkPut(d.focusSessions as never[]);
      if (d.settings?.length) await database.settings.bulkPut(d.settings as never[]);
    }
  );
}

export function getAutoBackupSnapshots(): AutoBackupSnapshot[] {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function runAutoBackup(database: OcdecDatabase): Promise<AutoBackupSnapshot | null> {
  try {
    const payload = await exportAllData(database);
    const snap: AutoBackupSnapshot = {
      id: `auto-${Date.now()}`,
      createdAt: payload.exportedAt,
      taskCount: payload.data.tasks.length,
      eventCount: payload.data.calendarEvents.length,
      treeCount: payload.data.focusSessions?.length ?? 0,
      payload,
    };
    const existing = getAutoBackupSnapshots();
    const next = [snap, ...existing].slice(0, 3);
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(next));
    return snap;
  } catch {
    return null;
  }
}

export async function restoreAutoBackup(database: OcdecDatabase, snapshotId: string): Promise<boolean> {
  const found = getAutoBackupSnapshots().find((s) => s.id === snapshotId);
  if (!found) return false;
  await restoreAllData(database, found.payload);
  return true;
}

type SyncTableName =
  | 'lifeNodes'
  | 'lifeEdges'
  | 'tasks'
  | 'goals'
  | 'habits'
  | 'notes'
  | 'files'
  | 'calendarEvents'
  | 'transactions'
  | 'journalEntries';

const SYNC_TABLES: SyncTableName[] = [
  'lifeNodes',
  'lifeEdges',
  'tasks',
  'goals',
  'habits',
  'notes',
  'files',
  'calendarEvents',
  'transactions',
  'journalEntries',
];

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
  syncedAt: string;
}

/**
 * Merges local and remote datasets using version + updatedAt conflict detection.
 * If both local and remote changed since last sync (different updatedAt & local is 'pending'),
 * a SyncConflict record is created for explicit user resolution.
 */
export async function runCloudSync(database: OcdecDatabase): Promise<SyncResult> {
  const settings = await database.settings.get('default-settings');
  const mode = settings?.cloudSyncMode ?? 'local-only';
  const now = new Date().toISOString();

  if (mode === 'local-only') {
    return { pushed: 0, pulled: 0, conflicts: 0, syncedAt: now };
  }

  let remoteData: Record<SyncTableName, SyncMetadata[]> | null = null;

  if (mode === 'simulated-cloud') {
    const raw = localStorage.getItem(SIMULATED_CLOUD_KEY);
    if (raw) {
      remoteData = JSON.parse(raw);
    }
  } else if (mode === 'custom-endpoint' && settings?.cloudSyncEndpoint) {
    const res = await fetch(settings.cloudSyncEndpoint, { method: 'GET' });
    if (!res.ok) throw new Error(`Sync endpoint returned ${res.status}`);
    const json = await res.json();
    remoteData = json.data ?? json;
  }

  let pushed = 0;
  let pulled = 0;
  let conflicts = 0;

  const nextRemote: Record<string, SyncMetadata[]> = {};

  for (const tableName of SYNC_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const table = database[tableName] as any;
    const localRows: SyncMetadata[] = await table.toArray();
    const remoteRows: SyncMetadata[] = remoteData?.[tableName] ?? [];

    const localMap = new Map(localRows.map((r) => [r.id, r]));
    const remoteMap = new Map(remoteRows.map((r) => [r.id, r]));
    const mergedRemote: SyncMetadata[] = [];

    const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

    for (const id of allIds) {
      const local = localMap.get(id);
      const remote = remoteMap.get(id);

      if (local && !remote) {
        const syncedLocal = { ...local, syncStatus: 'synced' as const };
        await table.put(syncedLocal);
        mergedRemote.push(syncedLocal);
        pushed++;
      } else if (!local && remote) {
        const syncedRemote = { ...remote, syncStatus: 'synced' as const };
        await table.put(syncedRemote);
        mergedRemote.push(syncedRemote);
        pulled++;
      } else if (local && remote) {
        if (local.version === remote.version && local.updatedAt === remote.updatedAt) {
          if (local.syncStatus !== 'synced') {
            await table.put({ ...local, syncStatus: 'synced' });
          }
          mergedRemote.push({ ...remote, syncStatus: 'synced' });
        } else if (local.syncStatus === 'pending' && remote.updatedAt > local.updatedAt) {
          // True conflict: local has unsynced edits and remote is newer
          const conflict: SyncConflict = {
            id: `${tableName}:${id}`,
            table: tableName,
            recordId: id,
            localRecord: local as unknown as Record<string, unknown>,
            remoteRecord: remote as unknown as Record<string, unknown>,
            detectedAt: now,
          };
          await database.syncConflicts.put(conflict);
          await table.put({ ...local, syncStatus: 'conflict' });
          mergedRemote.push(remote);
          conflicts++;
        } else if (local.updatedAt >= remote.updatedAt) {
          const syncedLocal = { ...local, syncStatus: 'synced' as const };
          await table.put(syncedLocal);
          mergedRemote.push(syncedLocal);
          pushed++;
        } else {
          const syncedRemote = { ...remote, syncStatus: 'synced' as const };
          await table.put(syncedRemote);
          mergedRemote.push(syncedRemote);
          pulled++;
        }
      }
    }

    nextRemote[tableName] = mergedRemote;
  }

  if (mode === 'simulated-cloud') {
    localStorage.setItem(SIMULATED_CLOUD_KEY, JSON.stringify(nextRemote));
  } else if (mode === 'custom-endpoint' && settings?.cloudSyncEndpoint) {
    await fetch(settings.cloudSyncEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: nextRemote, syncedAt: now }),
    });
  }

  if (settings) {
    await database.settings.put({ ...settings, lastSyncedAt: now });
  }

  return { pushed, pulled, conflicts, syncedAt: now };
}

export async function resolveSyncConflict(
  database: OcdecDatabase,
  conflictId: string,
  resolution: 'keep-local' | 'keep-remote'
): Promise<void> {
  const conflict = await database.syncConflicts.get(conflictId);
  if (!conflict) return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = (database as any)[conflict.table];
  if (!table) return;

  const chosen = resolution === 'keep-local' ? conflict.localRecord : conflict.remoteRecord;
  const maxVersion = Math.max(
    Number(conflict.localRecord.version ?? 1),
    Number(conflict.remoteRecord.version ?? 1)
  );

  await table.put({
    ...chosen,
    version: maxVersion + 1,
    updatedAt: new Date().toISOString(),
    syncStatus: 'pending',
  });

  await database.syncConflicts.delete(conflictId);
}
