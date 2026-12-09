import { useLiveQuery } from 'dexie-react-hooks';
import {
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from 'date-fns';
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Hash,
  Minus,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  createHabit,
  deleteHabit,
  saveJournalEntry,
  setHabitDayLog,
  toggleHabitArchive,
  toggleHabitCompletion,
  toggleHabitPause,
  updateHabit,
} from '../../db/actions';
import { db } from '../../db/database';
import {
  calculateHabitPeriodRate,
  calculateMonthlyHabitSummary,
  calculateScheduledHabitStreak,
  formatHabitScheduleLabel,
  getHabitDayState,
  getHabitDayValue,
  isHabitScheduledOnDate,
} from '../../services/habitUtils';
import { useAppStore } from '../../store/useAppStore';
import type { Habit, HabitScheduleType, HabitType } from '../../types/models';

type MatrixViewMode = 'today' | 'weekly' | 'monthly';

const HABIT_COLORS = ['#4A7856', '#B85D38', '#43647D', '#B58333', '#A94D4D', '#6B5B7B'];
const WEEKDAY_LABELS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];
const MOOD_LABELS: Array<{ val: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { val: 1, label: 'Low' },
  { val: 2, label: 'Tired' },
  { val: 3, label: 'Steady' },
  { val: 4, label: 'Good' },
  { val: 5, label: 'Great' },
];

export function HabitsView() {
  const { showToast } = useAppStore();
  const [viewMode, setViewMode] = useState<MatrixViewMode>('weekly');
  const [filterCategory, setFilterCategory] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [weekCursor, setWeekCursor] = useState(() => new Date());
  const [monthCursor, setMonthCursor] = useState(() => new Date());
  const [showUnscheduledToday, setShowUnscheduledToday] = useState(false);

  // Menus & popovers
  const [openMenuHabitId, setOpenMenuHabitId] = useState<string | null>(null);
  const [cellPopover, setCellPopover] = useState<{
    habit: Habit;
    dateStr: string;
    valueInput: string;
  } | null>(null);

  // Create / Edit Habit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('cat-health');
  const [formColor, setFormColor] = useState('#4A7856');
  const [formType, setFormType] = useState<HabitType>('yes_no');
  const [formTargetValue, setFormTargetValue] = useState('2');
  const [formUnit, setFormUnit] = useState('L');
  const [formSchedule, setFormSchedule] = useState<HabitScheduleType>('daily');
  const [formSelectedDays, setFormSelectedDays] = useState<number[]>([1, 3, 5]);
  const [formTargetPerWeek, setFormTargetPerWeek] = useState(5);
  const [formIntervalDays, setFormIntervalDays] = useState(2);

  // Optional Daily Reflection
  const [reflectionOpen, setReflectionOpen] = useState(false);
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [personalNote, setPersonalNote] = useState('');
  const [observations, setObservations] = useState('');

  const allHabits = useLiveQuery(() => db.habits.filter((h) => !h.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => format(today, 'yyyy-MM-dd'), [today]);

  const todayJournal = useLiveQuery(
    () =>
      db.journalEntries
        .where('date')
        .equals(todayStr)
        .filter((j) => !j.deletedAt)
        .first(),
    [todayStr]
  );

  useEffect(() => {
    if (todayJournal) {
      setMood(todayJournal.mood);
      setPersonalNote(todayJournal.highlights);
      setObservations(todayJournal.reflection);
    }
  }, [todayJournal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setCellPopover(null);
        setOpenMenuHabitId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const activeHabits = useMemo(() => allHabits.filter((h) => !h.archived), [allHabits]);

  const visibleHabits = useMemo(() => {
    return allHabits.filter((h) => {
      if (!showArchived && h.archived) return false;
      if (filterCategory !== 'all' && h.categoryId !== filterCategory) return false;
      return true;
    });
  }, [allHabits, showArchived, filterCategory]);

  // Date ranges for Weekly & Monthly views
  const weekDays = useMemo(() => {
    const start = startOfWeek(weekCursor, { weekStartsOn: 1 });
    const end = endOfWeek(weekCursor, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end }).map((d) => ({
      date: d,
      dateStr: format(d, 'yyyy-MM-dd'),
      dayShort: format(d, 'EEE'),
      dayNum: format(d, 'd'),
    }));
  }, [weekCursor]);

  const monthDays = useMemo(() => {
    const start = startOfMonth(monthCursor);
    const end = endOfMonth(monthCursor);
    return eachDayOfInterval({ start, end }).map((d) => ({
      date: d,
      dateStr: format(d, 'yyyy-MM-dd'),
      dayInitial: format(d, 'EEEEE'),
      dayNum: format(d, 'd'),
    }));
  }, [monthCursor]);

  const currentMonthDateStrs = useMemo(() => {
    return eachDayOfInterval({
      start: startOfMonth(today),
      end: endOfMonth(today),
    }).map((d) => format(d, 'yyyy-MM-dd'));
  }, [today]);

  // 4 Compact Summary Statistics
  const stats = useMemo(() => {
    const nonPausedActive = activeHabits.filter((h) => !h.paused);
    const scheduledToday = nonPausedActive.filter((h) => isHabitScheduledOnDate(h, todayStr));
    const doneToday = scheduledToday.filter(
      (h) => getHabitDayState(h, todayStr, todayStr) === 'completed'
    ).length;
    const todayPct =
      scheduledToday.length > 0 ? Math.round((doneToday / scheduledToday.length) * 100) : 0;

    let bestStreak = 0;
    for (const h of activeHabits) {
      const s = calculateScheduledHabitStreak(h, today).currentStreak;
      if (s > bestStreak) bestStreak = s;
    }

    const monthlyRates = nonPausedActive
      .map((h) => calculateHabitPeriodRate(h, currentMonthDateStrs, todayStr))
      .filter((r) => r.expected > 0 || r.completed > 0);
    const monthlyConsistency =
      monthlyRates.length > 0
        ? Math.round(monthlyRates.reduce((acc, r) => acc + r.pct, 0) / monthlyRates.length)
        : 0;

    return {
      doneToday,
      scheduledTodayCount: scheduledToday.length,
      todayPct,
      activeCount: nonPausedActive.length,
      pausedCount: activeHabits.length - nonPausedActive.length,
      bestStreak,
      monthlyConsistency,
    };
  }, [activeHabits, today, todayStr, currentMonthDateStrs]);

  // Monthly Summary for selected month
  const summaryMonthDate = viewMode === 'monthly' ? monthCursor : today;
  const monthlySummary = useMemo(
    () => calculateMonthlyHabitSummary(allHabits, summaryMonthDate, todayStr),
    [allHabits, summaryMonthDate, todayStr]
  );

  // Today View partition
  const todayPartition = useMemo(() => {
    const scheduled: Habit[] = [];
    const unscheduledOrPaused: Habit[] = [];
    for (const h of visibleHabits) {
      if (h.paused || !isHabitScheduledOnDate(h, todayStr)) {
        unscheduledOrPaused.push(h);
      } else {
        scheduled.push(h);
      }
    }
    return { scheduled, unscheduledOrPaused };
  }, [visibleHabits, todayStr]);

  // Modal helpers
  const openCreateModal = () => {
    setEditingHabit(null);
    setFormTitle('');
    setFormCategory('cat-health');
    setFormColor('#4A7856');
    setFormType('yes_no');
    setFormTargetValue('2');
    setFormUnit('L');
    setFormSchedule('daily');
    setFormSelectedDays([1, 3, 5]);
    setFormTargetPerWeek(5);
    setFormIntervalDays(2);
    setModalOpen(true);
  };

  const openEditModal = (h: Habit) => {
    setEditingHabit(h);
    setFormTitle(h.title);
    setFormCategory(h.categoryId);
    setFormColor(h.color);
    setFormType(h.habitType ?? 'yes_no');
    setFormTargetValue(String(h.targetValue ?? (h.habitType === 'duration' ? 60 : 2)));
    setFormUnit(h.unit ?? (h.habitType === 'duration' ? 'min' : h.habitType === 'numeric' ? 'L' : ''));
    setFormSchedule(
      h.scheduleType ?? (h.frequency === 'weekly' || h.targetPerWeek < 7 ? 'times_per_week' : 'daily')
    );
    setFormSelectedDays(h.scheduledDays ?? [1, 3, 5]);
    setFormTargetPerWeek(h.targetPerWeek || 5);
    setFormIntervalDays(h.customIntervalDays ?? 2);
    setOpenMenuHabitId(null);
    setModalOpen(true);
  };

  const handleSaveHabitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    const parsedTarget = Math.max(0.1, Number(formTargetValue) || 1);

    const payload = {
      title: formTitle.trim(),
      categoryId: formCategory,
      color: formColor,
      habitType: formType,
      targetValue: formType === 'yes_no' ? undefined : parsedTarget,
      unit:
        formType === 'numeric' || formType === 'duration'
          ? formUnit.trim() || (formType === 'duration' ? 'min' : 'units')
          : undefined,
      scheduleType: formSchedule,
      scheduledDays: formSchedule === 'selected_days' ? formSelectedDays : undefined,
      customIntervalDays: formSchedule === 'custom_interval' ? Math.max(1, formIntervalDays) : undefined,
      targetPerWeek:
        formSchedule === 'times_per_week'
          ? formTargetPerWeek
          : formSchedule === 'weekdays'
            ? 5
            : formSchedule === 'selected_days'
              ? Math.max(1, formSelectedDays.length)
              : 7,
      frequency: (formSchedule === 'daily' ? 'daily' : 'weekly') as 'daily' | 'weekly',
    };

    if (editingHabit) {
      await updateHabit(editingHabit.id, payload);
      showToast('Habit updated');
    } else {
      await createHabit(payload);
      showToast('Habit created');
    }
    setModalOpen(false);
  };

  const handleCellClick = async (habit: Habit, dateStr: string, e: React.MouseEvent) => {
    if (dateStr > todayStr) return;
    const type = habit.habitType ?? 'yes_no';
    // Shift-click or Numeric/Duration opens inline check-in popover for value / skip / pause
    if (e.shiftKey || type === 'numeric' || type === 'duration') {
      const curVal = getHabitDayValue(habit, dateStr);
      setCellPopover({
        habit,
        dateStr,
        valueInput: String(curVal || habit.targetValue || 1),
      });
      return;
    }

    const scheduledSnapshot = isHabitScheduledOnDate(habit, dateStr);
    const currentState = getHabitDayState(habit, dateStr, todayStr);
    if (currentState === 'completed') {
      await setHabitDayLog(habit.id, dateStr, null);
    } else {
      await setHabitDayLog(habit.id, dateStr, {
        status: 'completed',
        value: habit.targetValue ?? 1,
        scheduledSnapshot,
      });
    }
  };

  const handleQuickNumericStep = async (habit: Habit, dateStr: string, delta: number) => {
    const target = Math.max(0.1, habit.targetValue ?? 1);
    const current = getHabitDayValue(habit, dateStr);
    const nextVal = Math.max(0, Math.round((current + delta) * 10) / 10);
    const scheduledSnapshot = isHabitScheduledOnDate(habit, dateStr);

    if (nextVal <= 0) {
      await setHabitDayLog(habit.id, dateStr, null);
      return;
    }
    await setHabitDayLog(habit.id, dateStr, {
      status: nextVal >= target ? 'completed' : 'paused', // partial progress tracked in value
      value: nextVal,
      scheduledSnapshot,
    });
  };

  const handleSaveReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveJournalEntry({
      date: todayStr,
      mood,
      energy: mood,
      highlights: personalNote.trim(),
      reflection: observations.trim(),
    });
    showToast('Daily reflection saved');
  };

  const renderHabitTypeBadge = (h: Habit) => {
    const t = h.habitType ?? 'yes_no';
    if (t === 'numeric') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-[#8A8279]">
          <Hash className="w-2.5 h-2.5" />
          {h.targetValue ?? 1} {h.unit ?? ''}
        </span>
      );
    }
    if (t === 'duration') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-[#8A8279]">
          <Clock className="w-2.5 h-2.5" />
          {h.targetValue ?? 30} {h.unit ?? 'min'}
        </span>
      );
    }
    if (t === 'frequency') {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-num text-[#8A8279]">
          <Repeat className="w-2.5 h-2.5" />
          {h.targetPerWeek || 1}x/wk
        </span>
      );
    }
    return null;
  };

  const renderActionMenu = (h: Habit) => {
    const isOpen = openMenuHabitId === h.id;
    return (
      <div className="relative">
        <button
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuHabitId(isOpen ? null : h.id);
          }}
          className="p-1 rounded-lg text-[#8A8279] hover:text-[#1C1917] hover:bg-[#F3EFE9] transition-colors"
          title="More actions"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {isOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop absolute right-0 top-7 z-40 w-44 rounded-xl bg-white border border-[#E6E0D6] shadow-lg py-1 text-xs text-[#1C1917]"
          >
            <button
              onClick={() => openEditModal(h)}
              className="w-full px-3 py-1.5 text-left hover:bg-[#FAF8F5] flex items-center gap-2"
            >
              <Pencil className="w-3.5 h-3.5 text-[#8A8279]" />
              Edit habit
            </button>
            <button
              onClick={async () => {
                await toggleHabitPause(h.id);
                setOpenMenuHabitId(null);
                showToast(h.paused ? 'Habit resumed' : 'Habit paused');
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#FAF8F5] flex items-center gap-2"
            >
              {h.paused ? (
                <>
                  <Play className="w-3.5 h-3.5 text-[#4A7856]" />
                  Resume habit
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 text-[#B58333]" />
                  Pause habit
                </>
              )}
            </button>
            <button
              onClick={async () => {
                await toggleHabitArchive(h.id);
                setOpenMenuHabitId(null);
                showToast(h.archived ? 'Habit restored' : 'Habit archived (history kept)');
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#FAF8F5] flex items-center gap-2"
            >
              {h.archived ? (
                <>
                  <ArchiveRestore className="w-3.5 h-3.5 text-[#43647D]" />
                  Restore habit
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5 text-[#8A8279]" />
                  Archive habit
                </>
              )}
            </button>
            <div className="my-1 border-t border-[#EAE4DC]" />
            <button
              onClick={async () => {
                await deleteHabit(h.id);
                setOpenMenuHabitId(null);
                showToast('Habit deleted');
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#FAF8F5] text-[#A94D4D] flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete habit
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      onClick={() => openMenuHabitId && setOpenMenuHabitId(null)}
      className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif-display text-3xl text-[#1C1917] leading-tight">Habit Tracker</h1>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Compact habit journal · Shift-click any cell to skip or enter custom values
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 3 Tracking Views */}
          <div className="flex bg-[#F3EFE9] p-1 rounded-xl border border-[#E6E0D6]">
            {(['today', 'weekly', 'monthly'] as MatrixViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-all ${
                  viewMode === mode
                    ? 'bg-[#1C1917] text-white shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white text-[#1C1917] outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <button
            onClick={() => setShowArchived((s) => !s)}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              showArchived
                ? 'bg-[#1C1917] text-white border-[#1C1917]'
                : 'bg-white border-[#E6E0D6] text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Archived
          </button>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Habit
          </button>
        </div>
      </div>

      {/* 4 Compact Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E6E0D6] hover:border-[#D2C9BC] rounded-xl px-4 py-3 shadow-2xs transition-colors">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#8A8279]">
            <span>Today&apos;s Completion</span>
            <span className="font-mono-num text-[#4A7856] font-semibold">{stats.todayPct}%</span>
          </div>
          <div className="font-mono-num text-xl font-semibold text-[#1C1917] mt-0.5">
            {stats.doneToday}
            <span className="text-xs text-[#8A8279] font-normal">/{stats.scheduledTodayCount}</span>
          </div>
          <div className="mt-1.5 h-1 rounded-full bg-[#F3EFE9] overflow-hidden">
            <div
              className="h-full bg-[#4A7856] rounded-full transition-all duration-300"
              style={{ width: `${stats.todayPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] hover:border-[#D2C9BC] rounded-xl px-4 py-3 shadow-2xs transition-colors flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">Active Habits</div>
            <div className="font-mono-num text-xl font-semibold text-[#1C1917] mt-0.5">
              {stats.activeCount}
              {stats.pausedCount > 0 && (
                <span className="ml-2 text-[11px] font-sans font-normal text-[#8A8279]">
                  · {stats.pausedCount} paused
                </span>
              )}
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#1C1917]/40" />
        </div>

        <div className="bg-white border border-[#E6E0D6] hover:border-[#D2C9BC] rounded-xl px-4 py-3 shadow-2xs transition-colors flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">
              Best Current Streak
            </div>
            <div className="font-mono-num text-xl font-semibold text-[#B85D38] mt-0.5 flex items-center gap-1">
              <Flame className="w-4 h-4" />
              {stats.bestStreak}
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#B85D38]" />
        </div>

        <div className="bg-white border border-[#E6E0D6] hover:border-[#D2C9BC] rounded-xl px-4 py-3 shadow-2xs transition-colors flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">
              Monthly Consistency
            </div>
            <div className="font-mono-num text-xl font-semibold text-[#4A7856] mt-0.5">
              {stats.monthlyConsistency}%
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#4A7856]" />
        </div>
      </div>

      {/* ================= VIEW 1: TODAY ================= */}
      {viewMode === 'today' && (
        <div className="bg-white border border-[#E6E0D6] rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#EAE4DC] bg-[#FAF8F5]/70 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1C1917]">
              <CalendarDays className="w-3.5 h-3.5 text-[#8A8279]" />
              <span>{format(today, 'EEEE, d MMMM yyyy')}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-24 h-1.5 rounded-full bg-[#EAE4DC] overflow-hidden">
                <div
                  className="h-full bg-[#4A7856] transition-all duration-300"
                  style={{ width: `${stats.todayPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono-num text-[#57534E]">
                {stats.doneToday}/{stats.scheduledTodayCount} scheduled
              </span>
            </div>
          </div>

          {todayPartition.scheduled.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#8A8279]">
              No habits scheduled for today. Create a habit or switch to Weekly/Monthly view.
            </div>
          ) : (
            <div className="divide-y divide-[#F0ECE4]">
              {todayPartition.scheduled.map((h) => {
                const cat = catMap.get(h.categoryId);
                const state = getHabitDayState(h, todayStr, todayStr);
                const done = state === 'completed';
                const skipped = state === 'skipped';
                const val = getHabitDayValue(h, todayStr);
                const hType = h.habitType ?? 'yes_no';
                const streak = calculateScheduledHabitStreak(h, today);
                const rate = calculateHabitPeriodRate(h, currentMonthDateStrs, todayStr);

                return (
                  <div
                    key={h.id}
                    className={`flex items-center gap-3 px-4 py-2.5 hover:bg-[#FAF8F5]/60 transition-colors ${
                      done ? 'bg-[#FAF8F5]/40' : ''
                    }`}
                  >
                    {/* Check-in Control */}
                    <button
                      onClick={() => toggleHabitCompletion(h.id, todayStr)}
                      style={{
                        backgroundColor: done ? h.color : 'transparent',
                        borderColor: done ? h.color : '#CFC6B8',
                      }}
                      className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors"
                      title={done ? 'Undo check-in' : 'Complete today'}
                    >
                      {done && <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />}
                      {skipped && <Minus className="w-3 h-3 text-[#8A8279]" />}
                    </button>

                    {/* Habit Name & Metadata */}
                    <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span
                        className={`text-[13px] font-medium truncate ${
                          done ? 'line-through text-[#8A8279]' : 'text-[#1C1917]'
                        }`}
                      >
                        {h.title}
                      </span>
                      {cat && (
                        <span className="text-[10px] text-[#8A8279] hidden sm:inline">
                          {cat.title}
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FAF8F5] border border-[#EAE4DC] text-[#57534E]">
                        {formatHabitScheduleLabel(h)}
                      </span>
                      {renderHabitTypeBadge(h)}
                      {skipped && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F3EFE9] text-[#8A8279]">
                          Skipped
                        </span>
                      )}
                    </div>

                    {/* Numeric / Duration Inline Stepper */}
                    {(hType === 'numeric' || hType === 'duration') && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() =>
                            handleQuickNumericStep(h, todayStr, hType === 'duration' ? -15 : -1)
                          }
                          className="w-6 h-6 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5] flex items-center justify-center text-[#57534E]"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono-num text-[11px] min-w-[64px] text-center text-[#1C1917]">
                          {val}/{h.targetValue ?? 1} {h.unit ?? ''}
                        </span>
                        <button
                          onClick={() =>
                            handleQuickNumericStep(h, todayStr, hType === 'duration' ? 15 : 1)
                          }
                          className="w-6 h-6 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5] flex items-center justify-center text-[#57534E]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {/* Frequency Weekly Progress */}
                    {hType === 'frequency' && (
                      <span className="text-[11px] font-mono-num text-[#57534E] shrink-0">
                        {calculateHabitPeriodRate(
                          h,
                          weekDays.map((w) => w.dateStr),
                          todayStr
                        ).completed}
                        /{h.targetPerWeek || 1} wk
                      </span>
                    )}

                    {/* Skip Today Button */}
                    {!done && (
                      <button
                        onClick={() =>
                          setHabitDayLog(
                            h.id,
                            todayStr,
                            skipped ? null : { status: 'skipped', scheduledSnapshot: true }
                          )
                        }
                        title={skipped ? 'Clear skip' : 'Skip today'}
                        className={`p-1 rounded-lg text-[#8A8279] hover:text-[#1C1917] hover:bg-[#F3EFE9] shrink-0 ${
                          skipped ? 'bg-[#F3EFE9] text-[#1C1917]' : ''
                        }`}
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Streak & Monthly % */}
                    <div className="w-12 text-right font-mono-num text-xs text-[#B85D38] shrink-0">
                      {streak.currentStreak}
                      {streak.unit}
                    </div>
                    <div className="w-11 text-right font-mono-num text-xs text-[#4A7856] shrink-0">
                      {rate.pct}%
                    </div>

                    {renderActionMenu(h)}
                  </div>
                );
              })}
            </div>
          )}

          {todayPartition.unscheduledOrPaused.length > 0 && (
            <div className="border-t border-[#EAE4DC] bg-[#FAF8F5]/50">
              <button
                onClick={() => setShowUnscheduledToday((s) => !s)}
                className="w-full px-4 py-2 flex items-center gap-2 text-[11px] font-medium text-[#8A8279] hover:text-[#1C1917]"
              >
                {showUnscheduledToday ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>
                  Unscheduled / Paused / Archived ({todayPartition.unscheduledOrPaused.length})
                </span>
              </button>
              {showUnscheduledToday && (
                <div className="divide-y divide-[#F0ECE4] border-t border-[#EAE4DC]">
                  {todayPartition.unscheduledOrPaused.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between px-4 py-2 text-xs text-[#8A8279]"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: h.color }}
                        />
                        <span>{h.title}</span>
                        <span className="text-[10px]">
                          {h.archived ? '(Archived)' : h.paused ? '(Paused)' : formatHabitScheduleLabel(h)}
                        </span>
                      </div>
                      {renderActionMenu(h)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= VIEW 2: WEEKLY MATRIX (Mon-Sun) ================= */}
      {viewMode === 'weekly' && (
        <div className="bg-white border border-[#E6E0D6] rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#EAE4DC] bg-[#FAF8F5]/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setWeekCursor((d) => subWeeks(d, 1))}
                className="p-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5]"
                title="Previous week"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setWeekCursor(new Date())}
                className="px-2.5 py-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5] text-[11px] font-medium"
              >
                This Week
              </button>
              <button
                onClick={() => setWeekCursor((d) => addWeeks(d, 1))}
                className="p-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5]"
                title="Next week"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-medium text-[#1C1917] ml-1">
                {format(weekDays[0].date, 'MMM d')} – {format(weekDays[6].date, 'MMM d, yyyy')}
              </span>
            </div>
            <span className="text-[11px] text-[#8A8279] hidden sm:inline">
              {visibleHabits.length} habits
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EAE4DC] text-[10px] uppercase tracking-wider text-[#8A8279] bg-[#FAF8F5]/40">
                  <th className="py-2 pl-4 pr-3 font-semibold min-w-[210px]">Habit</th>
                  {weekDays.map((d) => {
                    const isToday = d.dateStr === todayStr;
                    return (
                      <th
                        key={d.dateStr}
                        className={`py-2 px-2 text-center font-semibold w-12 ${
                          isToday ? 'text-[#B85D38] bg-[#B85D38]/[0.04]' : ''
                        }`}
                      >
                        <div>{d.dayShort}</div>
                        <div className="font-mono-num text-[10px] font-normal">{d.dayNum}</div>
                      </th>
                    );
                  })}
                  <th className="py-2 px-2 text-right font-semibold w-16">Streak</th>
                  <th className="py-2 px-2 text-right font-semibold w-14">Week %</th>
                  <th className="py-2 pr-3 pl-1 text-right font-semibold w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {visibleHabits.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-xs text-[#8A8279]">
                      No habits yet. Click &ldquo;New Habit&rdquo; to start your matrix.
                    </td>
                  </tr>
                ) : (
                  visibleHabits.map((h) => {
                    const streak = calculateScheduledHabitStreak(h, today);
                    const weekRate = calculateHabitPeriodRate(
                      h,
                      weekDays.map((d) => d.dateStr),
                      todayStr
                    );
                    return (
                      <tr
                        key={h.id}
                        className={`hover:bg-[#FAF8F5]/70 transition-colors ${
                          h.paused || h.archived ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-2 pl-4 pr-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: h.color }}
                            />
                            <span className="text-[12.5px] font-medium text-[#1C1917] truncate max-w-[180px]">
                              {h.title}
                            </span>
                            {renderHabitTypeBadge(h)}
                            {h.paused && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#F3EFE9] text-[#8A8279]">
                                Paused
                              </span>
                            )}
                          </div>
                        </td>

                        {weekDays.map((d) => {
                          const state = getHabitDayState(h, d.dateStr, todayStr);
                          const isToday = d.dateStr === todayStr;
                          const isFuture = state === 'future';
                          const isUnscheduled = state === 'unscheduled';

                          return (
                            <td
                              key={d.dateStr}
                              className={`py-1.5 px-1 text-center ${
                                isToday ? 'bg-[#B85D38]/[0.04]' : ''
                              }`}
                            >
                              <button
                                disabled={isFuture}
                                onClick={(e) => handleCellClick(h, d.dateStr, e)}
                                title={`${h.title} · ${d.dateStr} (${state})`}
                                style={
                                  state === 'completed'
                                    ? { backgroundColor: h.color, borderColor: h.color }
                                    : undefined
                                }
                                className={`w-6 h-6 mx-auto rounded-md border flex items-center justify-center transition-all ${
                                  state === 'completed'
                                    ? 'text-white'
                                    : state === 'missed'
                                      ? 'border-[#A94D4D]/35 bg-[#A94D4D]/[0.04] hover:border-[#A94D4D]'
                                      : state === 'skipped'
                                        ? 'border-[#D6CFC5] bg-[#F3EFE9] text-[#8A8279]'
                                        : state === 'paused'
                                          ? 'border-[#E6E0D6] bg-[#FAF8F5] text-[#A8A29E]'
                                          : isUnscheduled
                                            ? 'border-dashed border-[#E6E0D6] text-[#D6CFC5] hover:border-[#8A8279]'
                                            : isFuture
                                              ? 'border-[#F0ECE4] bg-[#FAF8F5]/40 cursor-default'
                                              : 'border-[#CFC6B8] bg-white hover:border-[#1C1917]'
                                }`}
                              >
                                {state === 'completed' && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                                {state === 'skipped' && <Minus className="w-3 h-3" />}
                                {state === 'paused' && <span className="text-[9px]">P</span>}
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-2 px-2 text-right font-mono-num text-xs text-[#B85D38]">
                          {streak.currentStreak}
                          {streak.unit}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-xs text-[#4A7856]">
                          {weekRate.pct}%
                        </td>
                        <td className="py-2 pr-3 pl-1 text-right">{renderActionMenu(h)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VIEW 3: MONTHLY JOURNAL MATRIX ================= */}
      {viewMode === 'monthly' && (
        <div className="bg-white border border-[#E6E0D6] rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#EAE4DC] bg-[#FAF8F5]/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMonthCursor((d) => subMonths(d, 1))}
                className="p-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5]"
                title="Previous month"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setMonthCursor(new Date())}
                className="px-2.5 py-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5] text-[11px] font-medium"
              >
                This Month
              </button>
              <button
                onClick={() => setMonthCursor((d) => addMonths(d, 1))}
                className="p-1 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#FAF8F5]"
                title="Next month"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-semibold text-[#1C1917] ml-1">
                {format(monthCursor, 'MMMM yyyy')}
              </span>
            </div>

            {/* Compact Legend */}
            <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#8A8279]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#4A7856]" /> Done
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs border border-[#A94D4D]/45 bg-[#A94D4D]/10" />{' '}
                Missed
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs border border-[#D6CFC5] bg-[#F3EFE9]" />{' '}
                Skipped
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs border border-dashed border-[#E6E0D6]" />{' '}
                Unscheduled
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EAE4DC] text-[9px] uppercase text-[#8A8279] bg-[#FAF8F5]/50">
                  <th className="sticky left-0 z-10 bg-[#FAF8F5] py-2 pl-4 pr-3 font-semibold min-w-[180px] border-r border-[#EAE4DC]">
                    Habit
                  </th>
                  {monthDays.map((d) => {
                    const isToday = d.dateStr === todayStr;
                    return (
                      <th
                        key={d.dateStr}
                        className={`py-1.5 px-0.5 text-center font-medium min-w-[24px] ${
                          isToday ? 'text-[#B85D38] bg-[#B85D38]/[0.06] font-semibold' : ''
                        }`}
                      >
                        <div>{d.dayInitial}</div>
                        <div className="font-mono-num text-[9px]">{d.dayNum}</div>
                      </th>
                    );
                  })}
                  <th className="py-2 px-2 text-right font-semibold min-w-[52px] border-l border-[#EAE4DC]">
                    Streak
                  </th>
                  <th className="py-2 px-2 text-right font-semibold min-w-[46px]">%</th>
                  <th className="py-2 pr-3 pl-1 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {visibleHabits.length === 0 ? (
                  <tr>
                    <td
                      colSpan={monthDays.length + 4}
                      className="py-10 text-center text-xs text-[#8A8279]"
                    >
                      No habits to display for this month.
                    </td>
                  </tr>
                ) : (
                  visibleHabits.map((h) => {
                    const streak = calculateScheduledHabitStreak(h, today);
                    const monthRate = calculateHabitPeriodRate(
                      h,
                      monthDays.map((d) => d.dateStr),
                      todayStr
                    );

                    return (
                      <tr
                        key={h.id}
                        className={`hover:bg-[#FAF8F5]/70 transition-colors ${
                          h.paused || h.archived ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white py-1.5 pl-4 pr-3 border-r border-[#EAE4DC]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: h.color }}
                            />
                            <span className="text-xs font-medium text-[#1C1917] truncate max-w-[140px]">
                              {h.title}
                            </span>
                          </div>
                        </td>

                        {monthDays.map((d) => {
                          const state = getHabitDayState(h, d.dateStr, todayStr);
                          const isToday = d.dateStr === todayStr;
                          const isFuture = state === 'future';

                          return (
                            <td
                              key={d.dateStr}
                              className={`py-1 px-0.5 text-center ${
                                isToday ? 'bg-[#B85D38]/[0.05]' : ''
                              }`}
                            >
                              <button
                                disabled={isFuture}
                                onClick={(e) => handleCellClick(h, d.dateStr, e)}
                                title={`${h.title} · ${d.dateStr} (${state})`}
                                style={
                                  state === 'completed'
                                    ? { backgroundColor: h.color, borderColor: h.color }
                                    : undefined
                                }
                                className={`w-[18px] h-[18px] mx-auto rounded-[4px] border flex items-center justify-center transition-colors ${
                                  state === 'completed'
                                    ? 'text-white'
                                    : state === 'missed'
                                      ? 'border-[#A94D4D]/40 bg-[#A94D4D]/[0.08] hover:border-[#A94D4D]'
                                      : state === 'skipped'
                                        ? 'border-[#D6CFC5] bg-[#F3EFE9] text-[#8A8279]'
                                        : state === 'paused'
                                          ? 'border-[#E6E0D6] bg-[#FAF8F5] text-[#A8A29E]'
                                          : state === 'unscheduled'
                                            ? 'border-dashed border-[#E6E0D6] hover:border-[#8A8279]'
                                            : isFuture
                                              ? 'border-[#F3EFE9] bg-[#FAF8F5]/30 cursor-default'
                                              : 'border-[#CFC6B8] bg-white hover:border-[#1C1917]'
                                }`}
                              >
                                {state === 'completed' && <Check className="w-2.5 h-2.5 stroke-[2.5]" />}
                                {state === 'skipped' && <Minus className="w-2.5 h-2.5" />}
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-1.5 px-2 text-right font-mono-num text-[11px] text-[#B85D38] border-l border-[#EAE4DC]">
                          {streak.currentStreak}
                          {streak.unit}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num text-[11px] text-[#4A7856]">
                          {monthRate.pct}%
                        </td>
                        <td className="py-1.5 pr-3 pl-1 text-right">{renderActionMenu(h)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SIMPLE MONTHLY SUMMARY ================= */}
      <div className="bg-white border border-[#E6E0D6] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8A8279]">
            {format(summaryMonthDate, 'MMMM')} Summary
          </span>
          <span className="font-mono-num font-semibold text-[#1C1917]">
            {monthlySummary.overallPct}% overall
          </span>
          <span
            className={`font-mono-num text-[11px] ${
              monthlySummary.deltaPct >= 0 ? 'text-[#4A7856]' : 'text-[#A94D4D]'
            }`}
          >
            ({monthlySummary.deltaPct >= 0 ? '+' : ''}
            {monthlySummary.deltaPct}% vs prev month)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[#57534E]">
          <span>
            Check-ins:{' '}
            <strong className="font-mono-num text-[#1C1917]">{monthlySummary.totalCheckins}</strong>
          </span>
          <span>
            Best Streak:{' '}
            <strong className="font-mono-num text-[#B85D38]">{monthlySummary.bestStreak}</strong>
          </span>
          {monthlySummary.mostConsistent && (
            <span>
              Top:{' '}
              <strong className="text-[#1C1917]">{monthlySummary.mostConsistent.title}</strong>{' '}
              <span className="font-mono-num text-[#4A7856]">
                ({monthlySummary.mostConsistent.pct}%)
              </span>
            </span>
          )}
          {monthlySummary.leastConsistent && (
            <span>
              Needs Focus:{' '}
              <strong className="text-[#1C1917]">{monthlySummary.leastConsistent.title}</strong>{' '}
              <span className="font-mono-num text-[#A94D4D]">
                ({monthlySummary.leastConsistent.pct}%)
              </span>
            </span>
          )}
        </div>
      </div>

      {/* ================= OPTIONAL DAILY REFLECTION ================= */}
      <div className="bg-white border border-[#E6E0D6] rounded-2xl overflow-hidden">
        <button
          onClick={() => setReflectionOpen((o) => !o)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-[#57534E] hover:text-[#1C1917] transition-colors"
        >
          <span className="flex items-center gap-2">
            {reflectionOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>Optional Daily Reflection · {format(today, 'MMM d')}</span>
            {todayJournal && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A7856]">
                Recorded
              </span>
            )}
          </span>
          <span className="text-[11px] text-[#8A8279]">Mood &amp; journal notes</span>
        </button>

        {reflectionOpen && (
          <form
            onSubmit={handleSaveReflection}
            className="px-4 pb-4 pt-2 border-t border-[#EAE4DC] space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#8A8279] mr-1">Daily Mood:</span>
              {MOOD_LABELS.map((m) => (
                <button
                  key={m.val}
                  type="button"
                  onClick={() => setMood(m.val)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    mood === m.val
                      ? 'bg-[#1C1917] text-white border-[#1C1917]'
                      : 'bg-[#FAF8F5] border-[#E6E0D6] text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {m.val} · {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                value={personalNote}
                onChange={(e) => setPersonalNote(e.target.value)}
                placeholder="Short personal note..."
                className="px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none focus:border-[#B85D38]"
              />
              <input
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="General observations (energy, triggers, wins)..."
                className="px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none focus:border-[#B85D38]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                Save Reflection
              </button>
            </div>
          </form>
        )}
      </div>

      {/* ================= CELL CHECK-IN POPOVER (Numeric / Duration / Skip) ================= */}
      {cellPopover && (
        <div
          className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4"
          onClick={() => setCellPopover(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-xs bg-white border border-[#E6E0D6] rounded-2xl shadow-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#1C1917]">{cellPopover.habit.title}</h3>
                <p className="text-[11px] font-mono-num text-[#8A8279]">{cellPopover.dateStr}</p>
              </div>
              <button onClick={() => setCellPopover(null)} className="text-[#8A8279]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {(cellPopover.habit.habitType === 'numeric' ||
              cellPopover.habit.habitType === 'duration') && (
              <div className="space-y-1">
                <label className="text-[11px] text-[#8A8279]">
                  Logged ({cellPopover.habit.unit ?? 'value'} · target{' '}
                  {cellPopover.habit.targetValue ?? 1})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={cellPopover.valueInput}
                  onChange={(e) =>
                    setCellPopover({ ...cellPopover, valueInput: e.target.value })
                  }
                  className="w-full px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs font-mono-num outline-none focus:border-[#B85D38]"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                onClick={async () => {
                  const val = Number(cellPopover.valueInput) || cellPopover.habit.targetValue || 1;
                  await setHabitDayLog(cellPopover.habit.id, cellPopover.dateStr, {
                    status: 'completed',
                    value: val,
                    scheduledSnapshot: isHabitScheduledOnDate(
                      cellPopover.habit,
                      cellPopover.dateStr
                    ),
                  });
                  setCellPopover(null);
                }}
                className="py-1.5 rounded-xl bg-[#4A7856] text-white font-medium hover:opacity-90"
              >
                Complete
              </button>
              <button
                onClick={async () => {
                  await setHabitDayLog(cellPopover.habit.id, cellPopover.dateStr, {
                    status: 'skipped',
                    scheduledSnapshot: isHabitScheduledOnDate(
                      cellPopover.habit,
                      cellPopover.dateStr
                    ),
                  });
                  setCellPopover(null);
                }}
                className="py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-[#57534E] font-medium hover:text-[#1C1917]"
              >
                Skip
              </button>
              <button
                onClick={async () => {
                  await setHabitDayLog(cellPopover.habit.id, cellPopover.dateStr, null);
                  setCellPopover(null);
                }}
                className="py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-[#A94D4D] font-medium"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= CREATE / EDIT HABIT MODAL ================= */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveHabitModal}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-md bg-white border border-[#E6E0D6] rounded-2xl shadow-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#1C1917]">
                {editingHabit ? 'Edit Habit' : 'New Habit'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#8A8279]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#57534E]">Habit Name</label>
              <input
                autoFocus
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Drink 2L water, No junk food, Study 3h"
                className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none focus:border-[#B85D38]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#57534E]">Category</label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#57534E]">Habit Type</label>
                <select
                  value={formType}
                  onChange={(e) => {
                    const nextType = e.target.value as HabitType;
                    setFormType(nextType);
                    if (nextType === 'duration') {
                      setFormTargetValue('180');
                      setFormUnit('min');
                    } else if (nextType === 'numeric') {
                      setFormTargetValue('2');
                      setFormUnit('L');
                    } else if (nextType === 'frequency') {
                      setFormSchedule('times_per_week');
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none"
                >
                  <option value="yes_no">Yes / No</option>
                  <option value="numeric">Numeric (e.g. 2 L)</option>
                  <option value="duration">Duration (e.g. 3 hrs)</option>
                  <option value="frequency">Frequency (e.g. 5x / wk)</option>
                </select>
              </div>
            </div>

            {(formType === 'numeric' || formType === 'duration') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#57534E]">Target Value</label>
                  <input
                    type="number"
                    step="any"
                    min={0.1}
                    value={formTargetValue}
                    onChange={(e) => setFormTargetValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] font-mono-num text-xs outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#57534E]">Unit</label>
                  <input
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="L, hrs, min, pages..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#57534E]">Schedule</label>
              <select
                value={formSchedule}
                onChange={(e) => setFormSchedule(e.target.value as HabitScheduleType)}
                className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs outline-none"
              >
                <option value="daily">Every day</option>
                <option value="weekdays">Weekdays only (Mon–Fri)</option>
                <option value="selected_days">Selected weekdays</option>
                <option value="times_per_week">Times per week</option>
                <option value="custom_interval">Custom recurring interval (every N days)</option>
              </select>

              {formSchedule === 'selected_days' && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {WEEKDAY_LABELS.map((w) => {
                    const active = formSelectedDays.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() =>
                          setFormSelectedDays((prev) =>
                            active ? prev.filter((d) => d !== w.day) : [...prev, w.day]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                          active
                            ? 'bg-[#1C1917] text-white border-[#1C1917]'
                            : 'bg-[#FAF8F5] border-[#E6E0D6] text-[#57534E]'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {formSchedule === 'times_per_week' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-[#8A8279]">Target:</span>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    value={formTargetPerWeek}
                    onChange={(e) => setFormTargetPerWeek(Number(e.target.value) || 1)}
                    className="w-16 px-2 py-1 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] font-mono-num"
                  />
                  <span className="text-[11px] text-[#8A8279]">times per week</span>
                </div>
              )}

              {formSchedule === 'custom_interval' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-[#8A8279]">Repeat every</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={formIntervalDays}
                    onChange={(e) => setFormIntervalDays(Number(e.target.value) || 2)}
                    className="w-16 px-2 py-1 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] font-mono-num"
                  />
                  <span className="text-[11px] text-[#8A8279]">days</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                {HABIT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFormColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full transition-transform ${
                      formColor === c ? 'ring-2 ring-offset-2 ring-[#1C1917] scale-110' : ''
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-[#57534E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white font-medium hover:bg-[#322E2A]"
                >
                  {editingHabit ? 'Save Changes' : 'Create Habit'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
