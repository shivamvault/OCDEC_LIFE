import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Cloud, Download, HardDrive, Laptop, RefreshCw, Upload, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../../db/database';
import {
  exportAllData,
  getAutoBackupSnapshots,
  resolveSyncConflict,
  restoreAllData,
  restoreAutoBackup,
  runAutoBackup,
  runCloudSync,
  type AutoBackupSnapshot,
  type OcdecBackupPayload,
} from '../../services/syncEngine';
import {
  clearSupabaseConfig,
  getSupabaseConfig,
  hasBuiltInSupabaseEnv,
  saveSupabaseConfig,
  signOutUser,
} from '../../services/supabaseClient';
import { updateLifeNode } from '../../db/actions';
import { formatSyncError, syncWorkspaceWithSupabase } from '../../services/cloudSync';
import { useAppStore } from '../../store/useAppStore';

export function SyncSettingsView() {
  const { showToast, authUserId, authUserEmail, setAuthModalOpen } = useAppStore();
  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const conflicts = useLiveQuery(() => db.syncConflicts.toArray(), []) ?? [];
  const [syncing, setSyncing] = useState(false);
  const builtInCloud = hasBuiltInSupabaseEnv();
  const [sbUrl, setSbUrl] = useState(() => (builtInCloud ? '' : getSupabaseConfig()?.url ?? ''));
  const [sbKey, setSbKey] = useState(() => (builtInCloud ? '' : getSupabaseConfig()?.anonKey ?? ''));
  const [autoSnapshots, setAutoSnapshots] = useState<AutoBackupSnapshot[]>(() =>
    getAutoBackupSnapshots()
  );
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleUpdateMode = async (mode: 'local-only' | 'simulated-cloud' | 'custom-endpoint') => {
    if (!settings) return;
    await db.settings.put({ ...settings, cloudSyncMode: mode });
    showToast(`Sync mode set to ${mode}`);
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      if (authUserId) {
        const res = await syncWorkspaceWithSupabase(db, authUserId);
        showToast(`Cloud synced: ↑${res.pushed} pushed, ↓${res.pulled} pulled, ${res.conflicts} conflicts`);
      } else {
        const res = await runCloudSync(db);
        showToast(`Synced: ↑${res.pushed} pushed, ↓${res.pulled} pulled, ${res.conflicts} conflicts`);
      }
    } catch (err) {
      showToast(formatSyncError(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleExportBackup = async () => {
    const payload = await exportAllData(db, settings?.userId ?? 'shivam-local');
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ocdec-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Full JSON backup downloaded');
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '')) as OcdecBackupPayload;
        await restoreAllData(db, parsed);
        showToast('Backup restored successfully');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid backup file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif-display text-3xl text-[#1C1917]">Sync, Backup &amp; Profile</h1>
        <p className="text-xs text-[#8A8279] mt-0.5">
          Local-first IndexedDB storage, cloud sync with conflict resolution, and full JSON backup/restore
        </p>
      </div>

      {/* Profile (Extensible Multi-User) */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
          <User className="w-4 h-4 text-[#B85D38]" />
          Workspace Profile
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-[#8A8279] mb-1">Display Name</label>
            <input
              value={settings?.userName ?? 'User'}
              onChange={(e) => {
                if (!settings) return;
                const next = e.target.value;
                db.settings.put({ ...settings, userName: next });
                if (next.trim()) updateLifeNode('node-shivam-root', { title: next.trim() });
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#8A8279] mb-1">Account ID (Multi-user Ready)</label>
            <input
              disabled
              value={settings?.userId ?? 'shivam-local'}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] font-mono-num text-[#8A8279]"
            />
          </div>
        </div>
      </section>

      {/* Cloud Sync */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#4A7856]" />
              Cloud Synchronization
            </h2>
            <p className="text-[11px] text-[#8A8279] mt-0.5">
              Last synced: {settings?.lastSyncedAt ? settings.lastSyncedAt.slice(0, 19).replace('T', ' ') : 'Never'}
            </p>
          </div>
          <button
            onClick={handleSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {authUserId && (
            <span className="px-3 py-1.5 rounded-xl text-xs border bg-[#4A7856] text-white border-[#4A7856] font-medium">
              Supabase Cloud Sync (Active)
            </span>
          )}
          {(
            [
              { id: 'local-only', label: 'Local-Only (Offline)' },
              { id: 'simulated-cloud', label: 'Simulated Cloud Snapshot' },
              { id: 'custom-endpoint', label: 'Custom REST Sync Endpoint' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => handleUpdateMode(m.id)}
              className={`px-3 py-1.5 rounded-xl text-xs border ${
                !authUserId && settings?.cloudSyncMode === m.id
                  ? 'bg-[#1C1917] text-white border-[#1C1917]'
                  : 'bg-[#FAF8F5] text-[#57534E] border-[#E6E0D6]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {settings?.cloudSyncMode === 'custom-endpoint' && (
          <input
            value={settings.cloudSyncEndpoint}
            onChange={(e) => db.settings.put({ ...settings, cloudSyncEndpoint: e.target.value })}
            placeholder="https://your-sync-server.example.com/ocdec/sync"
            className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs font-mono-num"
          />
        )}
      </section>

      {/* Cloud Account & Live Leaderboard */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917]">
              Cloud Account &amp; Live Leaderboard
            </h2>
            <p className="text-xs text-[#8A8279] mt-0.5">
              {authUserId
                ? `Signed in as ${authUserEmail ?? authUserId} · Isolated cloud workspace active`
                : builtInCloud
                  ? 'Sign in or create an account to sync your workspace across devices and join the live Forest leaderboard.'
                  : 'Connect your Supabase project to enable user login, isolated workspaces, and real-time leaderboards.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {authUserId ? (
              <>
                <button
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      const res = await syncWorkspaceWithSupabase(db, authUserId);
                      showToast(
                        `Cloud synced: ↑${res.pushed} pushed, ↓${res.pulled} pulled, ${res.conflicts} conflicts`
                      );
                    } catch (err) {
                      showToast(formatSyncError(err));
                    } finally {
                      setSyncing(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#4A7856] text-white text-xs font-medium hover:opacity-90"
                >
                  Sync Workspace
                </button>
                <button
                  onClick={async () => {
                    await signOutUser();
                    showToast('Signed out');
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs text-[#A94D4D]"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-[#B85D38] text-white text-xs font-medium hover:opacity-90"
              >
                Sign In / Sign Up
              </button>
            )}
          </div>
        </div>

        {!builtInCloud && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="Supabase Project URL (https://xxx.supabase.co)"
                className="px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs font-mono-num outline-none"
              />
              <input
                type="password"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="Supabase Anon Key"
                className="px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs font-mono-num outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  if (!sbUrl.trim() || !sbKey.trim()) {
                    showToast('Enter both Supabase URL and Anon Key');
                    return;
                  }
                  saveSupabaseConfig(sbUrl, sbKey);
                  showToast('Supabase config saved');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-xs font-medium"
              >
                Save Supabase Keys
              </button>
              <button
                onClick={() => {
                  clearSupabaseConfig();
                  setSbUrl('');
                  setSbKey('');
                  showToast('Cleared runtime Supabase keys');
                }}
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs text-[#57534E]"
              >
                Clear
              </button>
            </div>
          </>
        )}
      </section>

      {/* Conflict Resolution */}
      {conflicts.length > 0 && (
        <section className="bg-[#B85D38]/5 border border-[#B85D38]/30 rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#8E4725] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            Sync Conflicts Detected ({conflicts.length})
          </h2>
          {conflicts.map((c) => (
            <div key={c.id} className="bg-white border border-[#E6E0D6] rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-[#1C1917]">
                Table: {c.table} · ID: <span className="font-mono-num">{c.recordId}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <pre className="p-2.5 rounded-lg bg-[#FAF8F5] overflow-x-auto max-h-36">
                  {JSON.stringify(c.localRecord, null, 2)}
                </pre>
                <pre className="p-2.5 rounded-lg bg-[#FAF8F5] overflow-x-auto max-h-36">
                  {JSON.stringify(c.remoteRecord, null, 2)}
                </pre>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => resolveSyncConflict(db, c.id, 'keep-local')}
                  className="px-3 py-1.5 rounded-lg bg-[#1C1917] text-white text-xs"
                >
                  Keep Local
                </button>
                <button
                  onClick={() => resolveSyncConflict(db, c.id, 'keep-remote')}
                  className="px-3 py-1.5 rounded-lg border border-[#E6E0D6] text-xs"
                >
                  Keep Remote
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Full Backup & Restore */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1917]">Complete Data Export &amp; Restore</h2>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Download all Life Map nodes, tasks, goals, habits, notes, and settings as JSON.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON Backup
          </button>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#57534E] hover:bg-[#FAF8F5]">
            <Upload className="w-3.5 h-3.5" />
            Restore Backup
            <input type="file" accept=".json" className="hidden" onChange={handleRestoreBackup} />
          </label>
        </div>
      </section>

      {/* Automatic Rolling Local Backups */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-[#4A7856]" />
            <div>
              <h2 className="text-sm font-semibold text-[#1C1917]">Automatic Local Backups</h2>
              <p className="text-xs text-[#8A8279]">
                Automatically saves rolling snapshots on startup and every 5 minutes.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {installPrompt && (
              <button
                onClick={async () => {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#B85D38] text-white text-xs font-medium hover:opacity-90"
              >
                <Laptop className="w-3.5 h-3.5" />
                Install Desktop App
              </button>
            )}
            <button
              onClick={async () => {
                await runAutoBackup(db);
                setAutoSnapshots(getAutoBackupSnapshots());
                showToast('Automatic backup snapshot saved');
              }}
              className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F5]"
            >
              Snapshot Now
            </button>
          </div>
        </div>

        {autoSnapshots.length === 0 ? (
          <p className="text-xs text-[#8A8279]">No automatic snapshots saved yet.</p>
        ) : (
          <div className="divide-y divide-[#F0ECE4] border border-[#EAE4DC] rounded-xl overflow-hidden">
            {autoSnapshots.map((s) => (
              <div
                key={s.id}
                className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF8F5]/50"
              >
                <div>
                  <span className="font-mono-num text-[#1C1917] font-medium">
                    {new Date(s.createdAt).toLocaleString()}
                  </span>
                  <span className="ml-2 text-[11px] text-[#8A8279]">
                    {s.taskCount} tasks · {s.eventCount} events · {s.treeCount} trees
                  </span>
                </div>
                <button
                  onClick={async () => {
                    const ok = await restoreAutoBackup(db, s.id);
                    if (ok) showToast('Restored from automatic snapshot');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E6E0D6] text-[11px] font-medium text-[#1C1917] hover:border-[#B85D38]"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
