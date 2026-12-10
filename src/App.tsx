import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { CalendarView } from './components/calendar/CalendarView';
import { CategoryDashboard } from './components/category/CategoryDashboard';
import { CommandPalette } from './components/common/CommandPalette';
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
import { runAutoBackup } from './services/syncEngine';
import { useAppStore } from './store/useAppStore';

export function App() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const {
    activeView,
    activeNodeId,
    navigate,
    goBack,
    goForward,
    setQuickAddOpen,
    setCommandPaletteOpen,
    setFocusModalOpen,
    openTaskDetail,
    showToast,
    toastMessage,
  } = useAppStore();
  const gPressedAt = useRef<number>(0);
  const notifiedTasks = useRef<Set<string>>(new Set());

  useEffect(() => {
    ensureSeeded(db)
      .then(() => setReady(true))
      .catch((err) => {
        setInitError(err instanceof Error ? err.message : 'Failed to initialize local database');
        setReady(true);
      });
  }, []);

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

      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
        return;
      }

      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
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
        if (key === 'h') navigate('habits');
        if (key === 'i') navigate('integrations');
        if (key === 's') navigate('settings');
        gPressedAt.current = 0;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goBack, goForward, navigate, openTaskDetail, setCommandPaletteOpen, setFocusModalOpen, setQuickAddOpen, showToast]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-3 h-3 rounded-full bg-[#B85D38] mx-auto animate-pulse" />
          <p className="text-xs font-medium text-[#57534E]">Initializing Shivam&apos;s OCDEC...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden flex bg-[#FAF8F5] text-[#1C1917]">
      <Sidebar />

      <main className="flex-1 min-w-0 h-screen flex flex-col overflow-hidden relative">
        <div
          key={`${activeView}:${activeNodeId ?? ''}`}
          className={`animate-view-enter flex-1 min-h-0 ${
            activeView === 'life-map' ||
            activeView === 'scratch-board' ||
            activeView === 'my-day' ||
            activeView === 'calendar'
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
          {activeView === 'habits' && <HabitsView />}
          {activeView === 'analytics' && <AnalyticsView />}
          {activeView === 'integrations' && <IntegrationsView />}
          {activeView === 'settings' && <SyncSettingsView />}
          {activeView === 'category' && activeNodeId && <CategoryDashboard nodeId={activeNodeId} />}
        </div>
      </main>

      <QuickAddModal />
      <CommandPalette />
      <FocusModeModal />
      <TaskDetailDrawer />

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
          className="animate-toast-in fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#1C1917] text-[#FAF8F5] text-xs font-medium shadow-xl border border-white/10"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
