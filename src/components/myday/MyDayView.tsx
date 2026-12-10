import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, format } from 'date-fns';
import {
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Layers,
  Pencil,
  Play,
  Plus,
  Search,
  Square,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createTask, logTaskTime, updateTask } from '../../db/actions';
import { db } from '../../db/database';
import { parseQuickTaskInput } from '../../services/dateParser';
import { groupMyDayTasks } from '../../services/myDayUtils';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { TaskItem, TaskPriority } from '../../types/models';

type MyDaySortMode = 'default' | 'priority' | 'dueDate' | 'startTime' | 'alphabetical' | 'category';
type SectionKey = 'overdue' | 'priorities' | 'other' | 'completed' | 'upcoming';

const SORT_LABELS: Record<MyDaySortMode, string> = {
  default: 'Added Order',
  priority: 'Priority',
  dueDate: 'Due Date',
  startTime: 'Start Time',
  alphabetical: 'A–Z',
  category: 'Category',
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  urgent: 'bg-[#A94D4D]/12 text-[#A94D4D] border-[#A94D4D]/25',
  high: 'bg-[#B85D38]/12 text-[#B85D38] border-[#B85D38]/25',
  medium: 'bg-[#B58333]/12 text-[#8B621F] border-[#B58333]/25',
  low: 'bg-[#F3EFE9] text-[#57534E] border-[#E6E0D6]',
};

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function MyDayView() {
  const {
    openTaskDetail,
    showToast,
    setCommandPaletteOpen,
    activeTimerTaskId,
    timerStartedAt,
    startTimer,
    stopTimerState,
  } = useAppStore();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const today = useMemo(() => new Date(), []);
  const todayStr = format(today, 'yyyy-MM-dd');
  const tomorrowStr = format(addDays(today, 1), 'yyyy-MM-dd');

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('cat-daily');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [sortBy, setSortBy] = useState<MyDaySortMode>('default');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [customDateTaskId, setCustomDateTaskId] = useState<string | null>(null);

  const [collapsedSections, setCollapsedSections] = useState<Record<SectionKey, boolean>>({
    overdue: false,
    priorities: false,
    other: false,
    completed: true,
    upcoming: false,
  });

  // Live timer ticker
  useEffect(() => {
    if (!activeTimerTaskId || !timerStartedAt) {
      setElapsedSec(0);
      return;
    }
    setElapsedSec(Math.floor((Date.now() - timerStartedAt) / 1000));
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - timerStartedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [activeTimerTaskId, timerStartedAt]);

  // Shortcut 'a' to focus Quick Add bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      if (typing) return;
      if (e.key.toLowerCase() === 'a' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const settings = useLiveQuery(() => db.settings.get('default-settings'), []);
  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const sortList = (list: TaskItem[]) => {
    const copy = [...list];
    switch (sortBy) {
      case 'priority': {
        const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
        return copy.sort((a, b) => rank[a.priority] - rank[b.priority]);
      }
      case 'dueDate':
        return copy.sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'));
      case 'startTime':
        return copy.sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'));
      case 'alphabetical':
        return copy.sort((a, b) => a.title.localeCompare(b.title));
      case 'category':
        return copy.sort((a, b) => {
          const catA = catMap.get(a.categoryId)?.title ?? '';
          const catB = catMap.get(b.categoryId)?.title ?? '';
          return catA.localeCompare(catB);
        });
      default:
        return copy;
    }
  };

  // Strict, mutually-exclusive grouping via groupMyDayTasks
  const sections = useMemo(() => {
    const grouped = groupMyDayTasks(tasks, todayStr);
    return {
      overdue: sortList(grouped.overdue),
      priorities: sortList(grouped.priorities),
      other: sortList(grouped.other),
      completed: sortList(grouped.completed),
      upcoming: sortList(grouped.upcoming),
    };
  }, [tasks, todayStr, sortBy, catMap]);

  // Consistent Daily Overview KPIs
  const overviewStats = useMemo(() => {
    const total =
      sections.overdue.length +
      sections.priorities.length +
      sections.other.length +
      sections.completed.length;
    const completed = sections.completed.length;
    const pending = total - completed;
    const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, progressPct };
  }, [sections]);

  const parsedPreview = useMemo(() => {
    if (!newTitle.trim()) return null;
    return parseQuickTaskInput(newTitle, today);
  }, [newTitle, today]);

  const handleAddMyDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const parsed = parseQuickTaskInput(newTitle, today);
    const targetDate = parsed.dueDate ?? todayStr;
    const matchedCategory = parsed.categoryHint
      ? categories.find((c) => c.title.toLowerCase().includes(parsed.categoryHint!))
      : undefined;

    await createTask({
      title: parsed.title,
      categoryId: matchedCategory?.id ?? newCategory,
      nodeId: matchedCategory?.id ?? newCategory,
      priority: parsed.priority ?? newPriority,
      dueDate: targetDate,
      startDate: targetDate,
      startTime: parsed.startTime,
      durationMinutes: parsed.durationMinutes ?? 30,
      recurrence: parsed.recurrence ?? 'none',
      isMyDay: targetDate === todayStr,
    });
    setNewTitle('');
    showToast(targetDate === todayStr ? 'Added to My Day' : `Scheduled for ${targetDate}`);
  };

  const handleToggleDone = async (t: TaskItem) => {
    const next = t.status === 'done' ? 'todo' : 'done';
    await updateTask(t.id, { status: next });
    showToast(next === 'done' ? 'Task completed' : 'Task reopened');
  };

  const handleReschedule = async (t: TaskItem, nextDate: string) => {
    await updateTask(t.id, {
      dueDate: nextDate,
      startDate: nextDate,
      isMyDay: nextDate === todayStr,
    });
    showToast(
      `Rescheduled to ${nextDate === todayStr ? 'Today' : nextDate === tomorrowStr ? 'Tomorrow' : nextDate}`
    );
  };

  const handleDuplicateTask = async (t: TaskItem) => {
    await createTask({
      title: `${t.title} (Copy)`,
      description: t.description,
      categoryId: t.categoryId,
      nodeId: t.nodeId,
      priority: t.priority,
      startDate: t.startDate,
      dueDate: t.dueDate,
      startTime: t.startTime,
      durationMinutes: t.durationMinutes,
      isMyDay: t.isMyDay,
      recurrence: t.recurrence,
      tags: t.tags,
    });
    showToast('Task duplicated');
  };

  const handleStopFocus = async (taskId: string) => {
    if (!timerStartedAt) return;
    const secs = Math.max(1, Math.floor((Date.now() - timerStartedAt) / 1000));
    await logTaskTime(taskId, secs, timerStartedAt);
    stopTimerState();
    showToast(`Logged ${formatDuration(secs)}`);
  };

  const toggleSection = (key: SectionKey) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderTaskCard = (t: TaskItem, highlightPriority = false) => {
    const cat = catMap.get(t.categoryId);
    const done = t.status === 'done';
    const subDone = t.subtasks.filter((s) => s.completed).length;
    const isTiming = activeTimerTaskId === t.id;
    const isOverdue = !done && Boolean(t.dueDate) && t.dueDate! < todayStr;

    const isPriority = !done && t.priority === 'urgent' || (!done && t.priority === 'high');

    return (
      <div
        key={t.id}
        className={`group min-h-[58px] flex items-center gap-3.5 px-4 py-2.5 rounded-xl border transition-all duration-150 ${done
          ? 'bg-[#F7F4EE]/70 border-[#EAE4DC] opacity-75 hover:opacity-100'
          : highlightPriority
            ? 'bg-white border-[#D97757]/55 shadow-[0_0_24px_-8px_rgba(217,119,87,0.35)]'
            : isPriority
              ? 'bg-white border-[#E6E0D6] border-l-[3px] border-l-[#B85D38] dark:border-l-[#E2A26E] hover:border-[#CFC6B8] hover:shadow-sm'
              : 'bg-white border-[#E6E0D6] hover:border-[#CFC6B8] hover:shadow-sm'
          }`}
      >
        <button
          onClick={() => handleToggleDone(t)}
          className="text-[#8A8279] hover:text-[#4A7856] transition-colors shrink-0"
          title={done ? 'Mark incomplete' : 'Complete task'}
        >
          {done ? (
            <CheckCircle2 className="w-5 h-5 text-[#4A7856]" />
          ) : (
            <Circle className="w-5 h-5" />
          )}
        </button>

        {/* Task Main Content */}
        <button onClick={() => openTaskDetail(t.id)} className="flex-1 text-left min-w-0">
          <div
            className={`text-[13.5px] font-medium truncate leading-snug ${done ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'
              }`}
          >
            {t.title}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#8A8279] mt-1">
            {cat && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#57534E]">
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                <span className="truncate max-w-[140px]">{cat.title}</span>
              </span>
            )}
            {t.dueDate && (
              <span
                className={`inline-flex items-center gap-1 font-mono-num ${isOverdue ? 'text-[#A94D4D] font-semibold' : ''
                  }`}
              >
                <Calendar className="w-3 h-3" />
                {t.dueDate === todayStr ? 'Today' : t.dueDate === tomorrowStr ? 'Tomorrow' : t.dueDate}
              </span>
            )}
            {t.startTime && (
              <span className="inline-flex items-center gap-1 font-mono-num text-[#57534E]">
                <Clock className="w-3 h-3 text-[#8A8279]" />
                {t.startTime} ({t.durationMinutes ?? 30}m)
              </span>
            )}
            {t.subtasks.length > 0 && (
              <span className="inline-flex items-center gap-1 font-mono-num">
                <CheckSquare className="w-3 h-3" />
                {subDone}/{t.subtasks.length}
              </span>
            )}
            {t.totalTimeSeconds > 0 && (
              <span className="inline-flex items-center gap-1 font-mono-num text-[#4A7856] font-medium">
                {formatDuration(t.totalTimeSeconds)} logged
              </span>
            )}
          </div>
        </button>

        {/* Hover Actions + Priority */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isTiming ? (
            <button
              onClick={() => handleStopFocus(t.id)}
              title="Stop focus timer and log time"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#B85D38] text-white text-[11px] font-mono-num font-medium shadow-xs"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              {formatDuration(elapsedSec)}
            </button>
          ) : (
            !done && (
              <button
                onClick={() => startTimer(t.id)}
                title="Start focus timer"
                className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#B85D38] transition-all"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            )
          )}

          <button
            onClick={() => openTaskDetail(t.id)}
            title="Edit task details"
            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917] transition-all"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => handleDuplicateTask(t)}
            title="Duplicate task"
            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917] transition-all"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <select
            value={t.priority}
            onChange={(e) => updateTask(t.id, { priority: e.target.value as TaskPriority })}
            title="Change priority"
            className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border capitalize outline-none cursor-pointer ${PRIORITY_BADGE[t.priority]}`}
          >
            <option value="urgent">urgent</option>
            <option value="high">high</option>
            <option value="medium">medium</option>
            <option value="low">low</option>
          </select>

          {!done &&
            (customDateTaskId === t.id ? (
              <div className="flex items-center gap-1">
                <input
                  type="date"
                  autoFocus
                  defaultValue={t.dueDate ?? todayStr}
                  onChange={(e) => {
                    if (e.target.value) {
                      handleReschedule(t, e.target.value);
                      setCustomDateTaskId(null);
                    }
                  }}
                  className="px-1.5 py-0.5 rounded-lg border border-[#B85D38] bg-white text-[10px] text-[#1C1917] outline-none"
                />
                <button
                  onClick={() => setCustomDateTaskId(null)}
                  title="Cancel"
                  className="p-0.5 text-[#8A8279] hover:text-[#1C1917]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value === 'today') handleReschedule(t, todayStr);
                  else if (e.target.value === 'tomorrow') handleReschedule(t, tomorrowStr);
                  else if (e.target.value === 'custom') setCustomDateTaskId(t.id);
                }}
                title="Quick reschedule"
                className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] text-[10px] text-[#57534E] outline-none cursor-pointer transition-opacity"
              >
                <option value="">Move...</option>
                <option value="today">Today</option>
                <option value="tomorrow">Tomorrow</option>
                <option value="custom">Custom...</option>
              </select>
            ))}
        </div>
      </div>
    );
  };

  const renderSection = (
    key: SectionKey,
    title: string,
    list: TaskItem[],
    accentClass = 'text-[#1C1917]'
  ) => {
    if (list.length === 0) return null;
    const isCollapsed = collapsedSections[key];

    return (
      <section className="space-y-2.5">
        <button
          onClick={() => toggleSection(key)}
          className="w-full flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-[#57534E] hover:text-[#1C1917] transition-colors group"
        >
          {isCollapsed ? (
            <ChevronRight className="w-3.5 h-3.5 text-[#8A8279]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#8A8279]" />
          )}
          <span className={accentClass}>{title}</span>
          <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#E6E0D6] text-[#57534E]">
            {list.length}
          </span>
          <div className="flex-1 h-px bg-[#EAE4DC]/80 group-hover:bg-[#D6CFC5] transition-colors" />
        </button>

        {!isCollapsed && (
          <div className="space-y-2">
            {list.map((item) => renderTaskCard(item, key === 'priorities'))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="h-full flex bg-[#FAF8F5] overflow-hidden">
      {/* Main Left Command Centre */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Fixed Header: Greeting + Date + Search | 4 Glassmorphic KPI Cards */}
        <header className="shrink-0 px-6 sm:px-8 pt-5 pb-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#B85D38]/12 dark:bg-[#E2A26E]/15 text-[#B85D38] dark:text-[#E2A26E] flex items-center justify-center shrink-0 mt-0.5">
                <Sun className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-serif-display text-2xl sm:text-[30px] text-[#1C1917] leading-none tracking-tight">
                  {getGreeting(today.getHours())}, {settings?.userName ?? 'User'}
                </h1>
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A8279] font-medium mt-1.5">
                  {format(today, 'EEEE, d MMMM yyyy')}
                </p>
              </div>
            </div>

            <button
              onClick={() => setCommandPaletteOpen(true)}
              className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white border border-[#E6E0D6] hover:border-[#CFC6B8] text-xs text-[#8A8279] hover:text-[#1C1917] shadow-2xs transition-colors min-w-[220px] sm:min-w-[280px]"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate flex-1 text-left">Search tasks, notes, categories...</span>
              <kbd className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[#F3EFE9] text-[#8A8279]">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex items-center gap-3.5 shadow-2xs">
              <div className="w-9 h-9 rounded-full bg-[#B85D38]/12 dark:bg-[#E2A26E]/15 text-[#B85D38] dark:text-[#E2A26E] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="font-mono-num text-xl font-semibold text-[#1C1917] leading-none">
                  {overviewStats.total}
                </div>
                <div className="text-[11px] text-[#8A8279] mt-1">Total Tasks</div>
              </div>
            </div>

            <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex items-center gap-3.5 shadow-2xs">
              <div className="w-9 h-9 rounded-full bg-[#4A7856]/15 dark:bg-[#52B788]/15 text-[#4A7856] dark:text-[#52B788] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <div className="font-mono-num text-xl font-semibold text-[#1C1917] leading-none">
                  {overviewStats.completed}
                </div>
                <div className="text-[11px] text-[#8A8279] mt-1">Completed</div>
              </div>
            </div>

            <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex items-center gap-3.5 shadow-2xs">
              <div className="w-9 h-9 rounded-full bg-[#B58333]/15 dark:bg-[#E2A26E]/15 text-[#B58333] dark:text-[#E2A26E] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="font-mono-num text-xl font-semibold text-[#1C1917] leading-none">
                  {overviewStats.pending}
                </div>
                <div className="text-[11px] text-[#8A8279] mt-1">Pending</div>
              </div>
            </div>

            <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex items-center gap-3.5 shadow-2xs">
              <div className="w-9 h-9 rounded-full bg-[#4A7856]/12 dark:bg-[#52B788]/15 text-[#4A7856] dark:text-[#52B788] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-num text-xl font-semibold text-[#1C1917] leading-none">
                    {overviewStats.progressPct}%
                  </span>
                  <span className="text-[11px] text-[#8A8279]">Overall Progress</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-[#F3EFE9] overflow-hidden">
                  <div
                    className="h-full bg-[#4A7856] dark:bg-[#52B788] rounded-full transition-all duration-500"
                    style={{ width: `${overviewStats.progressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Tasks Glass Container */}
        <div className="flex-1 min-h-0 px-6 sm:px-8 pb-3 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-[#E6E0D6] bg-white/60 dark:bg-[#0F1714]/65 backdrop-blur-md px-5 py-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EAE4DC]/70">
              <p className="text-xs text-[#8A8279]">
                {overviewStats.pending > 0
                  ? `${overviewStats.pending} active task${overviewStats.pending === 1 ? '' : 's'} remaining today`
                  : 'All tasks for today are complete'}
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E6E0D6] shadow-2xs text-xs text-[#57534E]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#8A8279]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MyDaySortMode)}
                  className="bg-transparent outline-none text-xs font-medium text-[#1C1917] cursor-pointer"
                >
                  {(Object.keys(SORT_LABELS) as MyDaySortMode[]).map((k) => (
                    <option key={k} value={k}>
                      Sort: {SORT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {overviewStats.total === 0 && sections.upcoming.length === 0 ? (
              <div className="py-12 flex items-center justify-center">
                <div className="bg-white border border-[#E6E0D6] rounded-2xl px-8 py-8 text-center max-w-sm shadow-2xs space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] flex items-center justify-center mx-auto text-[#B58333]">
                    <Sun className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-[#1C1917]">Your Day Is Clear</h2>
                  <p className="text-xs text-[#8A8279] leading-relaxed">
                    Add tasks below to organize your day.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {renderSection('overdue', 'Overdue', sections.overdue, 'text-[#A94D4D]')}
                {renderSection('priorities', "Today's Priorities", sections.priorities)}
                {renderSection('other', 'Other Tasks', sections.other)}
                {renderSection('completed', 'Completed', sections.completed, 'text-[#4A7856] dark:text-[#52B788]')}
                {renderSection('upcoming', 'Upcoming', sections.upcoming)}
              </>
            )}
          </div>
        </div>

        {/* Fixed Compact Bottom Quick Add Bar */}
        <div className="shrink-0 px-6 sm:px-8 pb-5 pt-1 space-y-1.5">
          {parsedPreview &&
            (parsedPreview.dueDate ||
              parsedPreview.startTime ||
              parsedPreview.durationMinutes ||
              parsedPreview.priority ||
              parsedPreview.recurrence ||
              parsedPreview.categoryHint) && (
              <div className="flex flex-wrap items-center gap-2 px-1 text-[11px] text-[#57534E]">
                <span>Detected:</span>
                {parsedPreview.dueDate && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6] font-mono-num">
                    {parsedPreview.dueDate === todayStr
                      ? 'Today'
                      : parsedPreview.dueDate === tomorrowStr
                        ? 'Tomorrow'
                        : parsedPreview.dueDate}
                  </span>
                )}
                {parsedPreview.startTime && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6] font-mono-num">
                    {parsedPreview.endTime
                      ? `${parsedPreview.startTime}–${parsedPreview.endTime}`
                      : parsedPreview.startTime}
                  </span>
                )}
                {parsedPreview.durationMinutes && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6] font-mono-num">
                    {parsedPreview.durationMinutes}m
                  </span>
                )}
                {parsedPreview.priority && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6] capitalize">
                    !{parsedPreview.priority}
                  </span>
                )}
                {parsedPreview.recurrence && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6] capitalize">
                    ↻ {parsedPreview.recurrence}
                  </span>
                )}
                {parsedPreview.categoryHint && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E0D6]">
                    #{parsedPreview.categoryHint}
                  </span>
                )}
              </div>
            )}

          <form
            onSubmit={handleAddMyDay}
            className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E0D6] shadow-sm focus-within:border-[#B85D38] dark:focus-within:border-[#E2A26E] focus-within:ring-2 focus-within:ring-[#B85D38]/10 transition-all"
          >
            <span className="w-7 h-7 rounded-lg bg-[#B85D38]/15 dark:bg-[#E2A26E]/20 text-[#B85D38] dark:text-[#E2A26E] flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4" />
            </span>
            <input
              ref={inputRef}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Quick add ('A') · e.g. 'Study 5am-6pm tomorrow /h daily #academics'"
              className="flex-1 min-w-[160px] text-xs sm:text-sm bg-transparent outline-none text-[#1C1917] placeholder:text-[#A8A29E]"
            />
            <div className="flex items-center gap-1.5 ml-auto">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="max-w-[160px] px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] text-[11px] text-[#57534E] outline-none truncate"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] text-[11px] text-[#57534E] outline-none capitalize"
              >
                <option value="urgent">urgent</option>
                <option value="high">high</option>
                <option value="medium">medium</option>
                <option value="low">low</option>
              </select>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] text-xs font-semibold hover:opacity-90 shrink-0 transition-opacity"
              >
                Add
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
