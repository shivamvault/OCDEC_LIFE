import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Flame,
  LogIn,
  LogOut,
  Moon,
  Network,
  PenTool,
  Plug,
  Plus,
  Settings,
  Square,
  Sun,
  Target,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createCategoryNode, deleteLifeNodeCascade, logTaskTime, updateLifeNode } from '../../db/actions';
import { db } from '../../db/database';
import { formatSyncError, syncWorkspaceWithSupabase } from '../../services/cloudSync';
import { signOutUser } from '../../services/supabaseClient';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { AppView } from '../../types/models';
import { format } from 'date-fns';
import { IconRenderer } from '../common/IconRenderer';

type NavEntry =
  | {
    kind: 'view';
    id: AppView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    shortcut?: string;
  }
  | {
    kind: 'focus';
    id: 'focus';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    shortcut?: string;
  };

export function Sidebar() {
  const {
    activeView,
    activeNodeId,
    sidebarCollapsed,
    navigate,
    toggleSidebar,
    focusModalOpen,
    setFocusModalOpen,
    activeTimerTaskId,
    timerStartedAt,
    stopTimerState,
    showToast,
    authUserId,
    authUserEmail,
    setAuthModalOpen,
    setNotificationDrawerOpen,
    dismissedNotifIds,
  } = useAppStore();

  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [elapsed, setElapsed] = useState(0);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatColor, setNewCatColor] = useState('#43647D');
  const [profileOpen, setProfileOpen] = useState(false);
  const profileDockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (profileDockRef.current && !profileDockRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileOpen]);
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('ocdec_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg' | 'xl'>(() => {
    const saved = localStorage.getItem('ocdec_font_scale');
    return saved === 'sm' || saved === 'lg' || saved === 'xl' ? saved : 'md';
  });

  const handleSetFontScale = (scale: 'sm' | 'md' | 'lg' | 'xl') => {
    const map = { sm: '14px', md: '16px', lg: '17.5px', xl: '19px' };
    setFontScale(scale);
    localStorage.setItem('ocdec_font_scale', scale);
    document.documentElement.style.fontSize = map[scale];
  };
  const [avatarUrl, setAvatarUrl] = useState(() => localStorage.getItem('ocdec_profile_avatar') ?? '');
  const [nameDraft, setNameDraft] = useState('');

  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const conflicts = useLiveQuery(() => db.syncConflicts.count(), []);
  const notifCount =
    useLiveQuery(async () => {
      const today = format(new Date(), 'yyyy-MM-dd');
      const dismissed = new Set(dismissedNotifIds);
      const tasksList = await db.tasks
        .filter((t) => !t.deletedAt && t.status !== 'done')
        .toArray();
      const overdueCount = tasksList.filter(
        (t) => t.dueDate && t.dueDate < today && !dismissed.has(`overdue-${t.id}`)
      ).length;
      const todayTaskCount = tasksList.filter(
        (t) =>
          (t.dueDate === today || (!t.dueDate && t.startDate === today)) &&
          !dismissed.has(`today-${t.id}`)
      ).length;
      const eventsToday = await db.calendarEvents
        .filter((e) => !e.deletedAt && e.start.slice(0, 10) === today && !dismissed.has(`ev-${e.id}`))
        .count();
      const pendingHabits = dismissed.has('habits-today')
        ? 0
        : await db.habits
            .filter((h) => !h.deletedAt && !h.paused && !h.archived && !h.completions?.[today])
            .count();
      return overdueCount + todayTaskCount + eventsToday + (pendingHabits > 0 ? 1 : 0);
    }, [dismissedNotifIds]) ?? 0;

  useEffect(() => {
    if (settings?.userName) {
      setNameDraft(settings.userName);
    }
  }, [settings?.userName]);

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
  const activeTimerTask = useLiveQuery(
    () => (activeTimerTaskId ? db.tasks.get(activeTimerTaskId) : undefined),
    [activeTimerTaskId]
  );

  const taskCountByCat = new Map<string, number>();
  tasks?.forEach((t) => {
    taskCountByCat.set(t.categoryId, (taskCountByCat.get(t.categoryId) ?? 0) + 1);
  });

  const navItems: NavEntry[] = [
    { kind: 'view', id: 'my-day', label: 'My Day', icon: Sun, shortcut: 'G D' },
    { kind: 'view', id: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: 'G C' },
    { kind: 'view', id: 'life-map', label: 'Life Map', icon: Network, shortcut: 'G M' },
    { kind: 'view', id: 'habits', label: 'Habits', icon: Flame, shortcut: 'G H' },
    { kind: 'view', id: 'goals', label: 'Vision Board', icon: Target, shortcut: 'G G' },
    { kind: 'view', id: 'focus', label: 'Focus', icon: Timer, shortcut: 'G F' },
    { kind: 'view', id: 'scratch-board', label: 'Temp Board', icon: PenTool, shortcut: 'G B' },
  ];

  const handleStopTimer = async () => {
    if (!activeTimerTaskId || !timerStartedAt) return;
    const secs = Math.max(1, Math.floor((Date.now() - timerStartedAt) / 1000));
    await logTaskTime(activeTimerTaskId, secs, timerStartedAt);
    stopTimerState();
    showToast(`Logged ${formatDuration(secs)} to task`);
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('Profile image must be 2 MB or smaller');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      localStorage.setItem('ocdec_profile_avatar', dataUrl);
      setAvatarUrl(dataUrl);
      showToast('Profile photo updated');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || !settings) return;
    await db.settings.put({ ...settings, userName: trimmed });
    await updateLifeNode('node-shivam-root', { title: trimmed });
    showToast(`Profile name updated to ${trimmed}`);
  };

  const userName = settings?.userName ?? 'User';

  return (
    <aside
      className={`h-screen sticky top-0 flex flex-col bg-[#F5F2EC] border-r border-[#E6E0D6] transition-all duration-200 select-none ${sidebarCollapsed ? 'w-[76px]' : 'w-[248px]'
        }`}
    >
      {/* Minimal Brand Header (Click OCDEC - LIFE to go Home) */}
      <div
        className={`flex items-center border-b border-[#E6E0D6]/80 ${
          sidebarCollapsed ? 'justify-center px-2 py-3 gap-1' : 'justify-between px-4 py-3.5'
        }`}
      >
        {!sidebarCollapsed && (
          <button
            onClick={() => navigate('my-day')}
            title="Go to Home (My Day)"
            className="flex items-center gap-2.5 min-w-0 group text-left"
          >
            <span className="w-6 h-6 rounded-lg bg-[#B85D38]/15 dark:bg-[#E2A26E]/18 border border-[#B85D38]/30 dark:border-[#E2A26E]/35 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <span className="w-2 h-2 rounded-full bg-[#B85D38] dark:bg-[#E2A26E]" />
            </span>
            <span className="font-semibold tracking-[0.08em] text-[13px] text-[#1C1917] group-hover:text-[#B85D38] dark:group-hover:text-[#E2A26E] transition-colors truncate">
              OCDEC - LIFE
            </span>
          </button>
        )}
        <div className={`flex items-center gap-1 ${sidebarCollapsed ? '' : 'ml-auto'}`}>
          <button
            type="button"
            onClick={() => setNotificationDrawerOpen(true)}
            aria-label="Open notifications"
            title="Notifications"
            className="relative p-1.5 rounded-lg text-[#57534E] hover:bg-[#EAE4DC]/70 hover:text-[#1C1917] transition-colors"
          >
            <Bell className="w-[18px] h-[18px]" />
            {notifCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#B85D38] text-white text-[9px] font-semibold flex items-center justify-center">
                {notifCount > 9 ? '9+' : notifCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#EAE4DC]/70 hover:text-[#1C1917] transition-colors"
          >
            {sidebarCollapsed ? <ChevronRight className="w-[18px] h-[18px]" /> : <ChevronLeft className="w-[18px] h-[18px]" />}
          </button>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="px-3 pt-3 pb-2.5 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.kind === 'focus' ? focusModalOpen : activeView === item.id;
          const openTotal = item.id === 'my-day' ? (tasks?.length ?? 0) : 0;
          return (
            <button
              key={item.id}
              onClick={() =>
                item.kind === 'focus' ? setFocusModalOpen(true) : navigate(item.id)
              }
              title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
              className={`relative w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-all duration-150 ${sidebarCollapsed ? 'justify-center' : ''
                } ${isActive
                  ? 'bg-[#FFFFFF] dark:bg-gradient-to-r dark:from-[#52B788]/18 dark:to-[#52B788]/5 text-[#1C1917] font-medium shadow-xs border border-[#E6E0D6] dark:border-[#52B788]/30'
                  : 'text-[#57534E] hover:bg-[#EAE4DC]/60 hover:text-[#1C1917] border border-transparent'
                }`}
            >
              {isActive && !sidebarCollapsed && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-[#4A7856] dark:bg-[#52B788]" />
              )}
              <Icon
                className={`shrink-0 ${sidebarCollapsed ? 'w-5 h-5' : 'w-[18px] h-[18px]'} ${isActive ? 'text-[#4A7856] dark:text-[#52B788]' : 'opacity-85'
                  }`}
              />
              {!sidebarCollapsed && (
                <>
                  <span className="truncate">{item.label}</span>
                  {openTotal > 0 && (
                    <span className="ml-auto text-[10px] font-mono-num px-1.5 py-0.5 rounded-full bg-[#F3EFE9] dark:bg-white/10 text-[#57534E]">
                      {openTotal}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Life Categories */}
      {!sidebarCollapsed ? (
        <div className="flex-1 overflow-y-auto px-3 pt-3 pb-2 border-t border-[#E6E0D6]/70 mt-1">
          <div className="px-2 pb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A8279]">
              Categories ({categories?.length ?? 0})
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
                  className="px-2 py-0.5 rounded-md bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-[10px] font-medium"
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
                    className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-1.5 text-[12px] text-left"
                  >
                    <IconRenderer
                      name={cat.icon}
                      className="w-4 h-4 shrink-0"
                      style={{ color: cat.color }}
                    />
                    <span className="truncate flex-1">{cat.title}</span>
                    <span className="text-[10px] font-mono-num text-[#8A8279] px-1">
                      {openCount}
                    </span>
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
      ) : (
        <div className="flex-1 overflow-y-auto px-2.5 pt-2.5 pb-2 border-t border-[#E6E0D6]/70 mt-1 space-y-1">
          {categories?.map((cat) => {
            const isSelected = activeView === 'category' && activeNodeId === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => navigate('category', cat.id)}
                title={cat.title}
                aria-label={cat.title}
                className={`w-full flex items-center justify-center p-2 rounded-xl transition-colors ${
                  isSelected
                    ? 'bg-[#FFFFFF] dark:bg-white/10 border border-[#E6E0D6] dark:border-white/15 shadow-2xs'
                    : 'hover:bg-[#EAE4DC]/60 border border-transparent'
                }`}
              >
                <IconRenderer
                  name={cat.icon}
                  className="w-[18px] h-[18px] shrink-0"
                  style={{ color: cat.color }}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom-Left Active Timer + User Profile Dock */}
      <div ref={profileDockRef} className="relative p-2.5 border-t border-[#E6E0D6]/80 space-y-2">
        {activeTimerTaskId && (
          <div className="px-2.5 py-2 rounded-xl bg-[#B85D38]/12 border border-[#B85D38]/25">
            {!sidebarCollapsed && (
              <p className="text-[11px] font-medium text-[#B85D38] dark:text-[#E2A26E] truncate">
                {activeTimerTask?.title ?? 'Focus Timer'}
              </p>
            )}
            <div className="flex items-center justify-between mt-1">
              <span className="font-mono-num text-xs font-semibold text-[#1C1917]">
                {formatDuration(elapsed)}
              </span>
              <button
                onClick={handleStopTimer}
                title="Stop & save time"
                className="p-1 rounded-md bg-[#B85D38] text-white hover:opacity-90"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            </div>
          </div>
        )}

        {/* Upward Profile Popover */}
        {profileOpen && (
          <div
            className={`animate-modal-pop absolute bottom-full mb-2 z-50 rounded-2xl bg-white border border-[#E6E0D6] shadow-2xl p-3 space-y-3 text-xs ${sidebarCollapsed ? 'left-2 w-60' : 'left-2.5 right-2.5'
              }`}
          >
            <div className="flex items-center gap-2.5">
              <label className="relative cursor-pointer group shrink-0" title="Upload profile photo">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={userName}
                    className="w-10 h-10 rounded-full object-cover ring-2 ring-[#B85D38]/40"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#3B6B52] text-white flex items-center justify-center text-sm font-semibold ring-2 ring-white/15">
                    {userName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                  <Camera className="w-4 h-4" />
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                />
              </label>

              <form onSubmit={handleSaveName} className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-1 min-w-0">
                  <input
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Your name"
                    className="min-w-0 flex-1 px-2 py-1 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] text-xs text-[#1C1917] outline-none focus:border-[#B85D38]"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded-lg bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-[10px] font-semibold shrink-0"
                  >
                    Save
                  </button>
                </div>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('ocdec_profile_avatar');
                      setAvatarUrl('');
                      showToast('Profile photo removed');
                    }}
                    className="text-[10px] text-[#8A8279] hover:text-[#A94D4D]"
                  >
                    Remove photo
                  </button>
                )}
              </form>
            </div>

            <div className="border-t border-[#EAE4DC] pt-1.5 space-y-0.5">
              <button
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-[#FAF8F5] text-[#1C1917] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  {darkMode ? (
                    <Sun className="w-3.5 h-3.5 text-[#E2A26E]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-[#43647D]" />
                  )}
                  <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
                </span>
                <span className="text-[10px] font-mono-num text-[#8A8279]">
                  {darkMode ? 'Dark' : 'Light'}
                </span>
              </button>

              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[#1C1917]">
                <span className="text-[11px] text-[#57534E]">Text Size</span>
                <div className="flex items-center gap-1">
                  {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleSetFontScale(sz)}
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase transition-colors ${
                        fontScale === sz
                          ? 'bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210]'
                          : 'bg-[#FAF8F5] text-[#57534E] hover:bg-[#EAE4DC]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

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

              {authUserId ? (
                <>
                  <button
                    onClick={async () => {
                      try {
                        const res = await syncWorkspaceWithSupabase(db, authUserId);
                        showToast(`Cloud synced: ↑${res.pushed} ↓${res.pulled}`);
                      } catch (err) {
                        showToast(formatSyncError(err));
                      }
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-[#FAF8F5] text-[#4A7856] dark:text-[#52B788] transition-colors"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Sync Cloud Now</span>
                  </button>
                  <button
                    onClick={async () => {
                      await signOutUser();
                      setProfileOpen(false);
                      showToast('Signed out (switched to local mode)');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-[#FAF8F5] text-[#A94D4D] transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="truncate">Sign Out ({authUserEmail ?? 'Cloud'})</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-[#FAF8F5] text-[#B85D38] dark:text-[#E2A26E] font-medium transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In / Cloud Sync</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Left Round Profile Button */}
        <button
          onClick={() => setProfileOpen((o) => !o)}
          title="Profile, Photo, Name, Theme, Integrations & Backup"
          className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] transition-colors ${sidebarCollapsed ? 'justify-center' : ''
            }`}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={userName}
              className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-white/20"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#3B6B52] text-white flex items-center justify-center text-xs font-semibold shrink-0 ring-1 ring-white/15">
              {userName.slice(0, 1).toUpperCase()}
            </div>
          )}

          {!sidebarCollapsed && (
            <>
              <div className="min-w-0 flex-1 text-left">
                <div className="text-xs font-semibold text-[#1C1917] truncate">{userName}</div>
                <div className="flex items-center gap-1.5 text-[10px] text-[#8A8279]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-[#4A7856] dark:bg-[#52B788]' : 'bg-[#B85D38]'
                      }`}
                  />
                  <span>
                    {!isOnline ? 'Offline' : authUserId ? 'Cloud synced' : 'Local-first'}
                  </span>
                </div>
              </div>
              {(conflicts ?? 0) > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#B85D38] text-white">
                  {conflicts}
                </span>
              )}
              <ChevronUp
                className={`w-3.5 h-3.5 text-[#8A8279] shrink-0 transition-transform ${profileOpen ? 'rotate-180' : ''
                  }`}
              />
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
