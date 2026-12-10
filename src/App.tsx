import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { CalendarView } from './components/calendar/CalendarView';
import { CategoryDashboard } from './components/category/CategoryDashboard';
import { AuthModal } from './components/common/AuthModal';
import { CommandPalette } from './components/common/CommandPalette';
import { NotificationDrawer } from './components/common/NotificationDrawer';
import { FocusModeModal } from './components/focus/FocusModeModal';
import { GoalsVisionView } from './components/goals/GoalsVisionView';
import { HabitsView } from './components/habits/HabitsView';
import { IntegrationsView } from './components/integrations/IntegrationsView';
import { Sidebar } from './components/layout/Sidebar';
import { LifeMapView } from './components/lifemap/LifeMapView';
import { MyDayView } from './components/myday/MyDayView';
import { ScratchBoardView } from './components/scratchboard/ScratchBoardView';
import { SyncSettingsView } from './components/settings/SyncSettingsView';
import { QuickAddModal } from './components/tasks/QuickAddModal';
import { TaskDetailDrawer } from './components/tasks/TaskDetailDrawer';
import { TaskManagerView } from './components/tasks/TaskManagerView';
import { db } from './db/database';
import { ensureSeeded } from './db/seed';
import { performRedo, performUndo } from './services/historyManager';
import { syncWorkspaceWithSupabase } from './services/cloudSync';
import { getSupabaseClient, isSupabaseConfigured } from './services/supabaseClient';
import { runAutoBackup } from './services/syncEngine';
import { useAppStore } from './store/useAppStore';

export function App() {
  const [ready, setReady] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const {
    activeView,
    activeNodeId,
    navigate,
    syncFromHistory,
    goBack,
    goForward,
    setQuickAddOpen,
    setCommandPaletteOpen,
    setFocusModalOpen,
    openTaskDetail,
    setAuthModalOpen,
    showToast,
    toastMessage,
    setAuthUser,
  } = useAppStore();
  const gPressedAt = useRef<number>(0);
  const notifiedTasks = useRef<Set<string>>(new Set());

  useEffect(() => {
    ensureSeeded(db)
      .catch((err) => {
        setInitError(err instanceof Error ? err.message : 'Failed to initialize local database');
      })
      .finally(() => {
        setReady(true);
        setSplashVisible(false);
      });
  }, []);

  // Sync browser Back/Forward buttons & trackpad two-finger swipe gestures
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const state = e.state as { view?: string; nodeId?: string | null } | null;
      if (state?.view) {
        syncFromHistory(state.view as typeof activeView, state.nodeId ?? null);
      } else {
        const hash = window.location.hash.replace(/^#\/?/, '');
        const [seg, param] = hash.split('/');
        if (seg) {
          syncFromHistory(
            seg as typeof activeView,
            seg === 'category' && param ? decodeURIComponent(param) : null
          );
        } else {
          syncFromHistory('my-day', null);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [syncFromHistory]);

  // Due-task browser notification scheduler
  useEffect(() => {
    if (!ready) return;
    const checkDueTasks = async () => {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const settings = await db.settings.get('default-settings');
      if (!settings?.notificationsEnabled) return;
      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const dueToday = await db.tasks
        .filter((t) => !t.deletedAt && t.status !== 'done' && t.dueDate === todayStr)
        .toArray();
      for (const t of dueToday) {
        if (!notifiedTasks.current.has(t.id)) {
          notifiedTasks.current.add(t.id);
          new Notification("OCDEC Due Today", { body: t.title });
        }
      }
    };

    checkDueTasks();
    const timer = setInterval(checkDueTasks, 60_000);
    return () => clearInterval(timer);
  }, [ready]);

  // Automatic rolling local backup (on load, every 5 min, and before unload)
  useEffect(() => {
    if (!ready) return;
    const startupTimer = setTimeout(() => {
      runAutoBackup(db);
    }, 3000);
    const intervalTimer = setInterval(() => {
      runAutoBackup(db);
    }, 5 * 60_000);
    const onBeforeUnload = () => {
      runAutoBackup(db);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      clearTimeout(startupTimer);
      clearInterval(intervalTimer);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [ready]);

  // Supabase Auth listener & automatic per-user cloud sync
  useEffect(() => {
    if (!ready) return;
    const client = getSupabaseClient();
    if (!client) return;

    let syncInterval: ReturnType<typeof setInterval> | null = null;

    const handleSessionUser = async (
      user: { id: string; email?: string | null; user_metadata?: { full_name?: string } } | null
    ) => {
      setAuthUser(user?.id ?? null, user?.email ?? null);
      if (syncInterval) {
        clearInterval(syncInterval);
        syncInterval = null;
      }
      if (user) {
        const metaName = user.user_metadata?.full_name?.trim();
        const settings = await db.settings.get('default-settings');
        if (settings) {
          const nextName =
            metaName && (settings.userName === 'User' || settings.userName === 'Shivam')
              ? metaName
              : settings.userName;
          if (settings.userId !== user.id || nextName !== settings.userName) {
            await db.settings.put({ ...settings, userId: user.id, userName: nextName });
            const root = await db.lifeNodes.get('node-shivam-root');
            if (root && root.title !== nextName) {
              await db.lifeNodes.put({ ...root, title: nextName, updatedAt: new Date().toISOString() });
            }
          }
        }
        syncWorkspaceWithSupabase(db, user.id).catch(() => undefined);
        syncInterval = setInterval(() => {
          if (navigator.onLine) {
            syncWorkspaceWithSupabase(db, user.id).catch(() => undefined);
          }
        }, 3 * 60_000);
      }
    };

    client.auth.getUser().then(({ data }) => {
      const user = data.user ?? null;
      handleSessionUser(user);
      if (!user && isSupabaseConfigured() && !sessionStorage.getItem('ocdec_auth_prompted')) {
        setAuthModalOpen(true);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      handleSessionUser(session?.user ?? null);
    });

    return () => {
      sub.subscription.unsubscribe();
      if (syncInterval) clearInterval(syncInterval);
    };
  }, [ready, setAuthUser, setAuthModalOpen]);

  // Background Browser Notification scheduler for due-today tasks
  useEffect(() => {
    if (!ready || typeof window === 'undefined' || !('Notification' in window)) return;
    const notified = new Set<string>();
    const checkDue = async () => {
      if (Notification.permission !== 'granted') return;
      const settings = await db.settings.get('default-settings');
      if (!settings?.notificationsEnabled) return;
      const today = format(new Date(), 'yyyy-MM-dd');
      const nowHHMM = format(new Date(), 'HH:mm');
      const tasks = await db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray();
      for (const t of tasks) {
        if (t.dueDate === today && t.startTime === nowHHMM && !notified.has(t.id)) {
          notified.add(t.id);
          new Notification('OCDEC Reminder', { body: `${t.title} is starting now` });
        }
      }
    };
    const timer = setInterval(checkDue, 60_000);
    return () => clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setQuickAddOpen(false);
        setCommandPaletteOpen(false);
        setFocusModalOpen(false);
        openTaskDetail(null);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }

      if ((e.altKey && (e.key === 'ArrowLeft' || e.key === 'Backspace')) || ((e.metaKey || e.ctrlKey) && e.key === '[')) {
        e.preventDefault();
        e.stopPropagation();
        goBack();
        return;
      }

      if ((e.altKey && e.key === 'ArrowRight') || ((e.metaKey || e.ctrlKey) && e.key === ']')) {
        e.preventDefault();
        e.stopPropagation();
        goForward();
        return;
      }

      if (isTyping) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        performUndo().then((label) => {
          if (label) showToast(`Undid: ${label}`);
        });
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        performRedo().then((label) => {
          if (label) showToast(`Redid: ${label}`);
        });
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === '/') {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }

      if (key === 'q') {
        e.preventDefault();
        setQuickAddOpen(true);
        return;
      }

      if (key === 'g' && Date.now() - gPressedAt.current >= 900) {
        gPressedAt.current = Date.now();
        return;
      }

      if (Date.now() - gPressedAt.current < 900) {
        if (key === 'm') navigate('life-map');
        if (key === 'b') navigate('scratch-board');
        if (key === 'd' || key === 'y') navigate('my-day');
        if (key === 'c') navigate('calendar');
        if (key === 'g') navigate('goals');
        if (key === 'f') navigate('focus');
        if (key === 'h') navigate('habits');
        if (key === 'i') navigate('integrations');
        if (key === 's') navigate('settings');
        gPressedAt.current = 0;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [goBack, goForward, navigate, openTaskDetail, setCommandPaletteOpen, setFocusModalOpen, setQuickAddOpen, showToast]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0B110F] flex items-center justify-center">
        <div className="animate-splash-reveal text-center space-y-4 w-56">
          <div className="flex items-center justify-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#B85D38] dark:bg-[#E2A26E] animate-pulse" />
            <span className="font-semibold tracking-[0.18em] text-sm text-[#1C1917] dark:text-[#F5F3EF]">
              OCDEC - LIFE
            </span>
          </div>
          <div className="h-[2px] w-full rounded-full bg-[#E6E0D6] dark:bg-white/10 overflow-hidden">
            <div className="animate-splash-line h-full w-full bg-[#B85D38] dark:bg-[#E2A26E] rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen overflow-hidden flex bg-[#FAF8F5] text-[#1C1917]">
      {/* Atmospheric Twilight Mountain & Forest Backdrop (Dark Mode) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-0 dark:opacity-100 transition-opacity duration-500 overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 72% 8%, rgba(217, 134, 78, 0.28), transparent 65%), radial-gradient(ellipse 55% 45% at 12% 92%, rgba(217, 134, 78, 0.22), transparent 60%), linear-gradient(180deg, #0E1715 0%, #0A110F 55%, #070D0B 100%)',
        }}
      >
        <svg
          className="absolute inset-0 w-full h-full opacity-55"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id="mtnBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B2A26" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#0A110F" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="mtnMid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#121E1B" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#070C0A" stopOpacity="1" />
            </linearGradient>
          </defs>
          {/* Distant twilight peaks */}
          <path
            d="M0 320 L180 240 L340 285 L520 190 L700 250 L880 140 L1060 215 L1240 160 L1440 230 L1440 900 L0 900 Z"
            fill="url(#mtnBack)"
          />
          {/* Mid forest ridge */}
          <path
            d="M0 440 L210 380 L430 430 L640 355 L860 410 L1100 325 L1310 385 L1440 350 L1440 900 L0 900 Z"
            fill="url(#mtnMid)"
          />
          {/* Foreground pine silhouettes bottom-left & right */}
          <path
            d="M0 780 L30 720 L55 780 L85 690 L115 780 L145 730 L175 790 L210 740 L245 810 L0 810 Z"
            fill="#060A08"
            opacity="0.85"
          />
          <path
            d="M1220 260 L1250 180 L1275 260 L1305 150 L1335 260 L1370 190 L1405 265 L1440 210 L1440 300 L1200 300 Z"
            fill="#09100D"
            opacity="0.7"
          />
        </svg>
      </div>

      <div className="relative z-10 flex h-full w-full overflow-hidden">
      <Sidebar />

      <main className="flex-1 min-w-0 h-screen flex flex-col overflow-hidden relative">
        <div
          key={`${activeView}:${activeNodeId ?? ''}`}
          className={`animate-view-enter flex-1 min-h-0 ${
            activeView === 'life-map' ||
            activeView === 'scratch-board' ||
            activeView === 'my-day' ||
            activeView === 'calendar' ||
            activeView === 'focus'
              ? 'overflow-hidden'
              : 'overflow-y-auto'
          }`}
        >
          {activeView === 'life-map' && <LifeMapView />}
          {activeView === 'scratch-board' && <ScratchBoardView />}
          {activeView === 'my-day' && <MyDayView />}
          {activeView === 'calendar' && <CalendarView />}
          {activeView === 'tasks' && <TaskManagerView />}
          {activeView === 'goals' && <GoalsVisionView />}
          {activeView === 'focus' && <FocusModeModal embedded />}
          {activeView === 'habits' && <HabitsView />}
          {activeView === 'integrations' && <IntegrationsView />}
          {activeView === 'settings' && <SyncSettingsView />}
          {activeView === 'category' && activeNodeId && <CategoryDashboard nodeId={activeNodeId} />}
        </div>
      </main>
      </div>

      <QuickAddModal />
      <CommandPalette />
      <AuthModal />
      <NotificationDrawer />
      {activeView !== 'focus' && <FocusModeModal />}
      <TaskDetailDrawer />

      {splashVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 bg-[#FAF8F5] dark:bg-[#0B110F] flex items-center justify-center transition-opacity duration-300 opacity-0"
        />
      )}

      {initError && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#A94D4D] text-white text-xs font-medium shadow-lg"
        >
          Local storage warning: {initError}
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast-in fixed bottom-5 right-5 z-[100] px-4 py-2.5 rounded-xl bg-[#1C1917] text-[#FAF8F5] text-xs font-medium shadow-xl border border-white/10"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
