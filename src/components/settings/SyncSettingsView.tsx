import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, Download, HardDrive, Laptop, RefreshCw, Upload, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { updateLifeNode } from '../../db/actions';
import { db } from '../../db/database';
import { formatSyncError, syncWorkspaceWithSupabase } from '../../services/cloudSync';
import {
  exportAllData,
  getAutoBackupSnapshots,
  restoreAllData,
  restoreAutoBackup,
  runAutoBackup,
  type AutoBackupSnapshot,
  type OcdecBackupPayload,
} from '../../services/syncEngine';
import { signOutUser } from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';

const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

export function SyncSettingsView() {
  const { showToast, authUserId, authUserEmail, setAuthModalOpen } = useAppStore();
  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const [syncing, setSyncing] = useState(false);
  const lastManualSyncRef = useRef<number>(0);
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

  const handleSyncNow = async () => {
    if (!authUserId) {
      setAuthModalOpen(true);
      return;
    }
    const now = Date.now();
    if (now - lastManualSyncRef.current < 3000) {
      showToast('Please wait a moment before syncing again');
      return;
    }
    lastManualSyncRef.current = now;
    setSyncing(true);
    try {
      const res = await syncWorkspaceWithSupabase(db, authUserId);
      showToast(`Cloud synced: ↑${res.pushed} pushed, ↓${res.pulled} pulled, ${res.conflicts} conflicts`);
    } catch (err) {
      showToast(formatSyncError(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleExportBackup = async () => {
    const payload = await exportAllData(db, authUserId ?? settings?.userId ?? 'local-user');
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
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      showToast('Backup file exceeds 10 MB limit');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.json')) {
      showToast('Please select a valid .json backup file');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '')) as OcdecBackupPayload;
        if (!parsed || typeof parsed !== 'object' || !parsed.data) {
          throw new Error('Invalid OCDEC backup format');
        }
        await restoreAllData(db, parsed);
        showToast('Backup restored successfully');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid backup file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif-display text-3xl text-[#1C1917]">Profile, Sync &amp; Backup</h1>
        <p className="text-xs text-[#8A8279] mt-0.5">
          Your account, cross-device cloud sync, and local backups
        </p>
      </div>

      {/* Profile */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
          <User className="w-4 h-4 text-[#B85D38]" />
          Profile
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
            <label className="block text-[11px] text-[#8A8279] mb-1">Account</label>
            <input
              disabled
              value={authUserEmail ?? (authUserId ? authUserId : 'Local workspace (Not signed in)')}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-[#8A8279]"
            />
          </div>
        </div>
      </section>

      {/* Cloud Account & Sync */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#4A7856]" />
            Cross-Device Cloud Sync
          </h2>
          <p className="text-[11px] text-[#8A8279] mt-0.5">
            {authUserId
              ? `Signed in as ${authUserEmail ?? 'Cloud user'} · Last synced: ${
                  settings?.lastSyncedAt ? settings.lastSyncedAt.slice(0, 19).replace('T', ' ') : 'Just now'
                }`
              : 'Sign in to automatically sync your workspace across all devices.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {authUserId ? (
            <>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4A7856] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync Now'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOutUser();
                  showToast('Signed out');
                }}
                className="px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs text-[#A94D4D] hover:bg-[#FAEEEE]"
              >
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-[#B85D38] text-white text-xs font-medium hover:opacity-90"
            >
              Sign In / Create Account
            </button>
          )}
        </div>
      </section>

      {/* Full Backup & Restore */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1917]">Complete Data Export &amp; Restore</h2>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Download all Life Map nodes, tasks, vision cards, habits, notes, and settings as JSON.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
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
            <HardDrive className="w-4 h-4 text-[#43647D]" />
            <div>
              <h2 className="text-sm font-semibold text-[#1C1917]">Automatic Local Backups</h2>
              <p className="text-[11px] text-[#8A8279]">
                Automatically saves rolling snapshots on startup and every 5 minutes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              const snap = await runAutoBackup(db);
              setAutoSnapshots(getAutoBackupSnapshots());
              if (snap) showToast(`Saved local snapshot (${snap.taskCount} tasks)`);
            }}
            className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F5]"
          >
            Snapshot Now
          </button>
        </div>

        <div className="space-y-1.5">
          {autoSnapshots.length === 0 ? (
            <p className="text-xs text-[#8A8279]">No automatic snapshots recorded yet.</p>
          ) : (
            autoSnapshots.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]/80 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#1C1917]">
                    {new Date(s.createdAt).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-[#8A8279]">
                    {s.taskCount} tasks · {s.eventCount} events · {s.treeCount} trees
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await restoreAutoBackup(db, s.id);
                    showToast('Restored from automatic snapshot');
                  }}
                  className="px-2.5 py-1 rounded-lg border border-[#E6E0D6] bg-white text-[11px] font-medium hover:bg-[#F5F2EC]"
                >
                  Restore
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Install as Desktop / System App (PWA) */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B85D38]/12 text-[#B85D38] flex items-center justify-center">
            <Laptop className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917]">Install OCDEC as a Desktop App</h2>
            <p className="text-xs text-[#8A8279]">
              Install once for an offline-ready standalone window.
            </p>
          </div>
        </div>
        {installPrompt ? (
          <button
            type="button"
            onClick={async () => {
              await installPrompt.prompt();
              setInstallPrompt(null);
            }}
            className="px-4 py-2 rounded-xl bg-[#B85D38] text-white text-xs font-medium hover:opacity-90"
          >
            Install App Now
          </button>
        ) : (
          <span className="text-[11px] text-[#8A8279] px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]">
            Use browser menu → Install OCDEC
          </span>
        )}
      </section>
    </div>
  );
}
