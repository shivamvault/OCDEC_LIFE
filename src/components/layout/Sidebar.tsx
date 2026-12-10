import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Flame,
  Moon,
  Network,
  PenTool,
  Plug,
  Plus,
  Search,
  Settings,
  Square,
  Sun,
  Target,
  Timer,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createCategoryNode, deleteLifeNodeCascade, logTaskTime } from '../../db/actions';
import { db } from '../../db/database';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { AppView } from '../../types/models';
import { IconRenderer } from '../common/IconRenderer';
import { UndoRedoButtons } from '../common/UndoRedoButtons';

export function Sidebar() {
  const {
    activeView,
    activeNodeId,
    navHistory,
    navForward,
    sidebarCollapsed,
    navigate,
    goBack,
    goForward,
    toggleSidebar,
    setCommandPaletteOpen,
    setFocusModalOpen,
    activeTimerTaskId,
    timerStartedAt,
    stopTimerState,
    showToast,
  } = useAppStore();

  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [elapsed, setElapsed] = useState(0);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatColor, setNewCatColor] = useState('#43647D');
  const [profileOpen, setProfileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('ocdec_theme') !== 'light');

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem('ocdec_theme', next ? 'dark' : 'light');
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!activeTimerTaskId || !timerStartedAt) {
      setElapsed(0);
      return;
    }
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - timerStartedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [activeTimerTaskId, timerStartedAt]);

  const categories = useLiveQuery(
    () =>
      db.lifeNodes
        .where('kind')
        .equals('category')
        .filter((n) => !n.deletedAt)
        .sortBy('order'),
    []
  );

  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && t.status !== 'done').toArray(), []);
  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const conflicts = useLiveQuery(() => db.syncConflicts.count(), []);
  const activeTimerTask = useLiveQuery(
    () => (activeTimerTaskId ? db.tasks.get(activeTimerTaskId) : undefined),
    [activeTimerTaskId]
  );

  const taskCountByCat = new Map<string, number>();
  tasks?.forEach((t) => {
    taskCountByCat.set(t.categoryId, (taskCountByCat.get(t.categoryId) ?? 0) + 1);
  });

  const navItems: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }>; shortcut?: string }> = [
    { id: 'my-day', label: 'My Day', icon: Sun, shortcut: 'G D' },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: 'G C' },
    { id: 'life-map', label: 'Life Map', icon: Network, shortcut: 'G M' },
    { id: 'habits', label: 'Habits', icon: Flame, shortcut: 'G H' },
    { id: 'goals', label: 'Vision Board', icon: Target, shortcut: 'G G' },
    { id: 'scratch-board', label: 'Temp Board', icon: PenTool, shortcut: 'G B' },
  ];

  const handleStopTimer = async () => {
    if (!activeTimerTaskId || !timerStartedAt) return;
    const secs = Math.max(1, Math.floor((Date.now() - timerStartedAt) / 1000));
    await logTaskTime(activeTimerTaskId, secs, timerStartedAt);
    stopTimerState();
    showToast(`Logged ${formatDuration(secs)} to task`);
  };

  return (
    <aside
      style={
        darkMode
          ? {
              backgroundImage:
                "linear-gradient(to bottom, rgba(16, 19, 18, 0.96) 0%, rgba(16, 19, 18, 0.90) 68%, rgba(16, 19, 18, 0.45) 100%), url('/backgrounds/sidebar-sunset.jpg')",
              backgroundSize: 'cover',
              backgroundPosition: 'bottom center',
            }
          : undefined
      }
      className={`h-screen sticky top-0 flex flex-col bg-[#F5F2EC] border-r border-[#E6E0D6] transition-all duration-200 select-none ${sidebarCollapsed ? 'w-[72px]' : 'w-[264px]'
        }`}
    >
      {/* Top Brand + User Profile */}
      <div className="relative px-3 pt-3 pb-2.5 border-b border-[#E6E0D6] space-y-2">
        <div className="flex items-center justify-between px-1">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#B85D38] shrink-0" />
              <span className="font-semibold tracking-tight text-[15px] text-[#1C1917] truncate">
                Shivam&apos;s OCDEC
              </span>
            </div>
          )}
          <button
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#EAE4DC] hover:text-[#1C1917] transition-colors"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* User Profile Trigger */}
        <button
          onClick={() => setProfileOpen((o) => !o)}
          title="Profile, Theme, Integrations & Backup"
          className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] transition-colors ${sidebarCollapsed ? 'justify-center' : ''
            }`}
        >
          <div className="w-7 h-7 rounded-full bg-[#1C1917] text-[#FAF8F5] flex items-center justify-center text-xs font-semibold shrink-0">
            {(settings?.userName ?? 'S').slice(0, 1).toUpperCase()}
          </div>
          {!sidebarCollapsed && (
            <>
              <div className="min-w-0 flex-1 text-left">
                <div className="text-xs font-semibold text-[#1C1917] truncate">
                  {settings?.userName ?? 'Shivam'}
                </div>
                <div className="text-[10px] text-[#8A8279]">
                  {darkMode ? 'Dark Mode' : 'Light Mode'}
                </div>
              </div>
              {(conflicts ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#B85D38] text-white">
                  {conflicts}
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-[#8A8279] shrink-0" />
            </>
          )}
        </button>

        {profileOpen && (
          <div className="animate-modal-pop absolute left-3 right-3 top-full mt-1.5 z-40 rounded-2xl bg-white border border-[#E6E0D6] shadow-xl p-1.5 space-y-0.5 text-xs">
            <button
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-[#FAF8F5] text-[#1C1917] transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {darkMode ? (
                  <Sun className="w-3.5 h-3.5 text-[#B58333]" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-[#43647D]" />
                )}
                <span>{darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </span>
              <span className="text-[10px] font-mono-num text-[#8A8279]">
                {darkMode ? 'Dark' : 'Light'}
              </span>
            </button>

            <button
              onClick={() => {
                navigate('integrations');
                setProfileOpen(false);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-colors ${activeView === 'integrations'
                ? 'bg-[#F3EFE9] font-medium text-[#1C1917]'
                : 'hover:bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              <Plug className="w-3.5 h-3.5" />
              <span>Integrations</span>
            </button>

            <button
              onClick={() => {
                navigate('settings');
                setProfileOpen(false);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl transition-colors ${activeView === 'settings'
                ? 'bg-[#F3EFE9] font-medium text-[#1C1917]'
                : 'hover:bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              <span className="inline-flex items-center gap-2">
                <Settings className="w-3.5 h-3.5" />
                <span>Sync &amp; Backup</span>
              </span>
              {(conflicts ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#B85D38] text-white">
                  {conflicts}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Command Search, Focus & Navigation Controls */}
      <div className="px-3 pt-3 pb-2 space-y-1.5">
        {!sidebarCollapsed && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => setCommandPaletteOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] text-[11px] text-[#57534E] hover:text-[#1C1917] transition-colors"
            >
              <Search className="w-3 h-3" />
              <span>Search</span>
              <kbd className="ml-auto text-[9px] text-[#A8A29E] font-mono-num">⌘K</kbd>
            </button>
            <button
              onClick={() => setFocusModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] text-[11px] text-[#57534E] hover:text-[#1C1917] transition-colors"
            >
              <Timer className="w-3 h-3 text-[#B85D38]" />
              <span>Focus</span>
            </button>
          </div>
        )}
        {!sidebarCollapsed && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={goBack}
              disabled={navHistory.length === 0}
              title="Go back (Alt+Left)"
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
            <button
              onClick={goForward}
              disabled={navForward.length === 0}
              title="Go forward (Alt+Right)"
              className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <span>Forward</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
        {!sidebarCollapsed && <UndoRedoButtons />}
      </div>

      {/* Primary Navigation */}
      <nav className="px-2.5 py-1 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              title={item.label}
              className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] transition-all duration-150 ${
                isActive
                  ? darkMode
                    ? 'bg-gradient-to-r from-[#B85D38]/32 to-[#B85D38]/8 text-white font-medium border border-[#D97757]/40 shadow-[0_4px_16px_-4px_rgba(184,93,56,0.35)]'
                    : 'bg-[#FFFFFF] text-[#1C1917] font-medium shadow-xs border border-[#E6E0D6]'
                  : 'text-[#57534E] hover:bg-[#EAE4DC]/70 hover:text-[#1C1917]'
              }`}
            >
              {isActive && !sidebarCollapsed && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-[#B85D38]" />
              )}
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#B85D38]' : ''}`} />
              {!sidebarCollapsed && (
                <>
                  <span className="truncate">{item.label}</span>
                  {item.id === 'settings' && (conflicts ?? 0) > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#B85D38] text-white">
                      {conflicts}
                    </span>
                  )}
                  {item.shortcut && !(item.id === 'settings' && (conflicts ?? 0) > 0) && (
                    <span className="ml-auto text-[10px] text-[#A8A29E] font-mono-num">
                      {item.shortcut}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Life Categories */}
      {!sidebarCollapsed && (
        <div className="flex-1 overflow-y-auto px-2.5 pt-3 pb-2 border-t border-[#E6E0D6]/80 mt-2">
          <div className="px-2 pb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8A8279]">
              Life Categories ({categories?.length ?? 0})
            </span>
            <button
              onClick={() => setAddingCat((v) => !v)}
              title="Add life category"
              className="p-0.5 rounded text-[#8A8279] hover:text-[#1C1917] hover:bg-[#EAE4DC]/70 transition-colors"
            >
              {addingCat ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
          </div>

          {addingCat && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatTitle.trim()) return;
                const created = await createCategoryNode({
                  title: newCatTitle.trim(),
                  color: newCatColor,
                });
                setNewCatTitle('');
                setAddingCat(false);
                showToast(`Added "${created.title}"`);
                navigate('category', created.id);
              }}
              className="mb-2 p-2 rounded-xl bg-white border border-[#E6E0D6] space-y-2"
            >
              <input
                autoFocus
                value={newCatTitle}
                onChange={(e) => setNewCatTitle(e.target.value)}
                placeholder="New category name..."
                className="w-full px-2 py-1 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] text-[11px] text-[#1C1917] outline-none focus:border-[#B85D38]"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {['#43647D', '#4A7856', '#B85D38', '#B58333', '#A94D4D', '#6B5B7B'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-3.5 h-3.5 rounded-full ${newCatColor === c ? 'ring-2 ring-offset-1 ring-[#1C1917]' : ''
                        }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-2 py-0.5 rounded-md bg-[#1C1917] text-white text-[10px] font-medium hover:bg-[#322E2A]"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <div className="space-y-0.5">
            {categories?.map((cat) => {
              const isSelected = activeView === 'category' && activeNodeId === cat.id;
              const openCount = taskCountByCat.get(cat.id) ?? 0;
              return (
                <div
                  key={cat.id}
                  className={`group/cat flex items-center gap-1 rounded-lg transition-colors ${isSelected
                    ? 'bg-[#FFFFFF] text-[#1C1917] font-medium border border-[#E6E0D6] shadow-2xs'
                    : 'text-[#57534E] hover:bg-[#EAE4DC]/60 hover:text-[#1C1917]'
                    }`}
                >
                  <button
                    onClick={() => navigate('category', cat.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 text-[12px] text-left"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <IconRenderer name={cat.icon} className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="truncate flex-1">{cat.title}</span>
                    {openCount > 0 && (
                      <span className="text-[10px] font-mono-num text-[#8A8279] px-1">
                        {openCount}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await deleteLifeNodeCascade(cat.id);
                      if (activeView === 'category' && activeNodeId === cat.id) {
                        navigate('my-day');
                      }
                      showToast(`Removed "${cat.title}"`);
                    }}
                    title={`Remove ${cat.title}`}
                    className="opacity-0 group-hover/cat:opacity-100 p-1 mr-1 rounded text-[#8A8279] hover:text-[#A94D4D] transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Timer & Offline Status Footer */}
      <div className="p-2.5 border-t border-[#E6E0D6] space-y-2">
        {activeTimerTaskId && (
          <div className="px-2.5 py-2 rounded-xl bg-[#B85D38]/10 border border-[#B85D38]/25">
            {!sidebarCollapsed && (
              <p className="text-[11px] font-medium text-[#8E4725] truncate">
                {activeTimerTask?.title ?? 'Focus Timer'}
              </p>
            )}
            <div className="flex items-center justify-between mt-1">
              <span className="text-xs font-mono-num font-semibold text-[#B85D38]">
                {formatDuration(elapsed)}
              </span>
              <button
                onClick={handleStopTimer}
                title="Stop and log time"
                className="p-1 rounded-md bg-[#B85D38] text-white hover:bg-[#9C4C2B] transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-[#8A8279]">
          {isOnline ? (
            <Cloud className="w-3.5 h-3.5 text-[#4A7856] shrink-0" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#B58333] shrink-0" />
          )}
          {!sidebarCollapsed && (
            <span className="truncate">
              {isOnline ? 'Local-first · Sync ready' : 'Offline mode · Saved locally'}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}
