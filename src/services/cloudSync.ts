import type { OcdecDatabase } from '../db/database';
import type { SyncConflict, SyncMetadata } from '../types/models';
import { getSupabaseClient } from './supabaseClient';

const SYNCED_TABLES = [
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
  'scratchBoards',
  'focusSessions',
] as const;

interface RemoteRecordRow {
  user_id: string;
  table_name: string;
  record_id: string;
  data: SyncMetadata;
  version: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface LeaderboardEntry {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  total_minutes: number;
  trees_grown: number;
  streak_days: number;
  updated_at: string;
}

/**
 * Two-way per-user cloud sync with Supabase Postgres (`ocdec_records`).
 * Row Level Security ensures every user only accesses their own `user_id` rows.
 */
export async function syncWorkspaceWithSupabase(
  database: OcdecDatabase,
  userId: string
): Promise<{ pushed: number; pulled: number; conflicts: number }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const { data: remoteRows, error: fetchError } = await client
    .from('ocdec_records')
    .select('user_id, table_name, record_id, data, version, updated_at, deleted_at')
    .eq('user_id', userId);

  if (fetchError) throw fetchError;

  const remoteMap = new Map<string, RemoteRecordRow>();
  for (const row of (remoteRows ?? []) as RemoteRecordRow[]) {
    remoteMap.set(`${row.table_name}:${row.record_id}`, row);
  }

  let pushed = 0;
  let pulled = 0;
  let conflicts = 0;
  const upserts: RemoteRecordRow[] = [];

  for (const tableName of SYNCED_TABLES) {
    const table = database[tableName] as unknown as {
      toArray: () => Promise<SyncMetadata[]>;
      put: (item: SyncMetadata) => Promise<string>;
    };
    const localItems = await table.toArray();
    const localIds = new Set<string>();

    for (const local of localItems) {
      localIds.add(local.id);
      const key = `${tableName}:${local.id}`;
      const remote = remoteMap.get(key);

      if (!remote) {
        const synced = { ...local, userId, syncStatus: 'synced' as const };
        upserts.push({
          user_id: userId,
          table_name: tableName,
          record_id: local.id,
          data: synced,
          version: local.version ?? 1,
          updated_at: local.updatedAt || new Date().toISOString(),
          deleted_at: local.deletedAt ?? null,
        });
        await table.put(synced);
        pushed++;
        continue;
      }

      const remoteUpdated = remote.updated_at || remote.data?.updatedAt || '';
      const localUpdated = local.updatedAt || '';
      const remoteNewer = remoteUpdated > localUpdated;

      if (local.syncStatus === 'pending' && remoteNewer && remote.version !== local.version) {
        const conflict: SyncConflict = {
          id: `${tableName}:${local.id}`,
          table: tableName as SyncConflict['table'],
          recordId: local.id,
          localRecord: local as unknown as Record<string, unknown>,
          remoteRecord: remote.data as unknown as Record<string, unknown>,
          detectedAt: new Date().toISOString(),
        };
        await database.syncConflicts.put(conflict);
        conflicts++;
        continue;
      }

      if (localUpdated > remoteUpdated || local.syncStatus === 'pending') {
        const synced = { ...local, userId, syncStatus: 'synced' as const };
        upserts.push({
          user_id: userId,
          table_name: tableName,
          record_id: local.id,
          data: synced,
          version: local.version ?? 1,
          updated_at: local.updatedAt || new Date().toISOString(),
          deleted_at: local.deletedAt ?? null,
        });
        await table.put(synced);
        pushed++;
      } else if (remoteNewer) {
        await table.put({ ...remote.data, userId, syncStatus: 'synced' });
        pulled++;
      }
    }

    // Pull any remote-only records for this table
    for (const row of remoteMap.values()) {
      if (row.table_name === tableName && !localIds.has(row.record_id)) {
        await table.put({ ...row.data, userId, syncStatus: 'synced' });
        pulled++;
      }
    }
  }

  // Batch upsert pushed changes
  if (upserts.length > 0) {
    const CHUNK = 100;
    for (let i = 0; i < upserts.length; i += CHUNK) {
      const slice = upserts.slice(i, i + CHUNK);
      const { error: upsertErr } = await client
        .from('ocdec_records')
        .upsert(slice, { onConflict: 'user_id,table_name,record_id' });
      if (upsertErr) throw upsertErr;
    }
  }

  // Update lastSyncedAt on settings
  const settings = await database.settings.get('default-settings');
  if (settings) {
    await database.settings.put({
      ...settings,
      userId,
      lastSyncedAt: new Date().toISOString(),
    });
  }

  return { pushed, pulled, conflicts };
}

export async function publishFocusStatsToLeaderboard(params: {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  totalMinutes: number;
  treesGrown: number;
  streakDays: number;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('focus_leaderboard').upsert(
    {
      user_id: params.userId,
      display_name: params.displayName,
      avatar_url: params.avatarUrl ?? null,
      total_minutes: params.totalMinutes,
      trees_grown: params.treesGrown,
      streak_days: params.streakDays,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) throw error;
}

export function formatSyncError(err: unknown): string {
  if (!err) return 'Cloud sync failed';
  if (err instanceof Error) return err.message;
  if (typeof err === 'object') {
    const e = err as { code?: string; message?: string; hint?: string };
    if (e.code === '42501' || e.code === '42P01') {
      return 'Cloud database permissions not initialized — run supabase/schema.sql in Supabase SQL Editor.';
    }
    if (e.message) return e.message;
  }
  return 'Cloud sync failed';
}

export async function fetchLiveLeaderboard(limit = 25): Promise<LeaderboardEntry[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('focus_leaderboard')
    .select('user_id, display_name, avatar_url, total_minutes, trees_grown, streak_days, updated_at')
    .order('total_minutes', { ascending: false })
    .order('trees_grown', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as LeaderboardEntry[];
}

export function subscribeLiveLeaderboard(onUpdate: () => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const channel = client
    .channel('ocdec-focus-leaderboard')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'focus_leaderboard' },
      () => onUpdate()
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
}
