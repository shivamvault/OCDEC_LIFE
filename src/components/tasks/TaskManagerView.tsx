import { useLiveQuery } from 'dexie-react-hooks';
import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
  subYears,
} from 'date-fns';
import {
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Repeat,
  Settings,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createTask, updateTask } from '../../db/actions';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';
import type { TaskItem, TaskPriority } from '../../types/models';
import { IconRenderer } from '../common/IconRenderer';

type PlannerViewMode = 'week' | 'month' | 'year';

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToDisplay(mins: number): string {
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function TaskManagerView() {
  const { openTaskDetail, showToast } = useAppStore();

  const [viewMode, setViewMode] = useState<PlannerViewMode>('week');
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [filterCat, setFilterCat] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [showCompleted, setShowCompleted] = useState(true);

  // Inline quick-add modal for a specific day/time slot
  const [slotAddOpen, setSlotAddOpen] = useState(false);
  const [slotTitle, setSlotTitle] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [slotDuration, setSlotDuration] = useState(30);
  const [slotCategory, setSlotCategory] = useState('cat-daily');
  const [slotPriority, setSlotPriority] = useState<TaskPriority>('medium');

  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const events = useLiveQuery(() => db.calendarEvents.filter((e) => !e.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (!showCompleted && t.status === 'done') return false;
      if (filterCat !== 'all' && t.categoryId !== filterCat) return false;
      if (filterPriority !== 'all' && t.priority !== filterPriority) return false;
      return true;
    });
  }, [tasks, showCompleted, filterCat, filterPriority]);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  // Week strip (Mon–Sun containing selectedDate)
  const weekDays = useMemo(() => {
    const start = startOfWeek(selectedDate, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  // Month grid
  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(selectedDate), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(selectedDate), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [selectedDate]);

  // Tasks & Events for selectedDate
  const dayTasks = useMemo(() => {
    return filteredTasks.filter((t) => {
      if (t.dueDate === selectedDateStr) return true;
      if (!t.dueDate && t.isMyDay && isSameDay(selectedDate, new Date())) return true;
      return false;
    });
  }, [filteredTasks, selectedDateStr, selectedDate]);

  const anytimeTasks = useMemo(() => dayTasks.filter((t) => !t.startTime), [dayTasks]);

  // Timed items (tasks with startTime + calendarEvents on selectedDateStr)
  type TimelineBlock =
    | {
        kind: 'task';
        id: string;
        title: string;
        startMin: number;
        duration: number;
        color: string;
        icon: string;
        done: boolean;
        recurrence: TaskItem['recurrence'];
        subtasksDone: number;
        subtasksTotal: number;
        task: TaskItem;
      }
    | {
        kind: 'event';
        id: string;
        title: string;
        startMin: number;
        duration: number;
        color: string;
        icon: string;
        location?: string;
      };

  const timelineBlocks = useMemo(() => {
    const list: TimelineBlock[] = [];

    for (const t of dayTasks) {
      if (!t.startTime) continue;
      const cat = catMap.get(t.categoryId);
      list.push({
        kind: 'task',
        id: t.id,
        title: t.title,
        startMin: timeToMinutes(t.startTime),
        duration: t.durationMinutes ?? 30,
        color: cat?.color ?? '#E07A70',
        icon: cat?.icon ?? 'CheckSquare',
        done: t.status === 'done',
        recurrence: t.recurrence,
        subtasksDone: t.subtasks.filter((s) => s.completed).length,
        subtasksTotal: t.subtasks.length,
        task: t,
      });
    }

    for (const ev of events) {
      if (!ev.start.startsWith(selectedDateStr)) continue;
      const startTimeStr = ev.start.slice(11, 16);
      const endTimeStr = ev.end.slice(11, 16);
      const startMin = timeToMinutes(startTimeStr);
      const endMin = timeToMinutes(endTimeStr);
      const cat = ev.categoryId ? catMap.get(ev.categoryId) : undefined;
      list.push({
        kind: 'event',
        id: ev.id,
        title: ev.title,
        startMin,
        duration: Math.max(15, endMin - startMin),
        color: cat?.color ?? '#43647D',
        icon: cat?.icon ?? 'Calendar',
        location: ev.location,
      });
    }

    list.sort((a, b) => a.startMin - b.startMin);
    return list;
  }, [dayTasks, events, selectedDateStr, catMap]);

  const handleToggleTask = async (t: TaskItem) => {
    const next = t.status === 'done' ? 'todo' : 'done';
    await updateTask(t.id, { status: next });
    showToast(next === 'done' ? 'Completed' : 'Reopened');
  };

  const openSlotAdd = (prefillTime = '') => {
    setSlotTitle('');
    setSlotTime(prefillTime);
    setSlotDuration(30);
    setSlotCategory(filterCat !== 'all' ? filterCat : 'cat-daily');
    setSlotPriority('medium');
    setSlotAddOpen(true);
  };

  const handleCreateSlotTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotTitle.trim()) return;
    await createTask({
      title: slotTitle.trim(),
      categoryId: slotCategory,
      priority: slotPriority,
      startDate: selectedDateStr,
      dueDate: selectedDateStr,
      startTime: slotTime || null,
      durationMinutes: slotDuration,
      isMyDay: isSameDay(selectedDate, new Date()),
    });
    setSlotAddOpen(false);
    showToast('Task scheduled');
  };

  const stepPeriod = (dir: -1 | 1) => {
    if (viewMode === 'week') setSelectedDate((d) => (dir === 1 ? addWeeks(d, 1) : subWeeks(d, 1)));
    else if (viewMode === 'month') setSelectedDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
    else setSelectedDate((d) => (dir === 1 ? addYears(d, 1) : subYears(d, 1)));
  };

  const getDayDots = (day: Date) => {
    const dStr = format(day, 'yyyy-MM-dd');
    const items = filteredTasks.filter((t) => t.dueDate === dStr);
    return items.slice(0, 4).map((t) => catMap.get(t.categoryId)?.color ?? '#E07A70');
  };

  return (
    <div className="min-h-screen bg-[#F7F5F2] relative pb-24">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-6 space-y-5">
        {/* Top Clean Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917]">
              {viewMode === 'year' ? (
                <span className="text-[#EC847B]">{format(selectedDate, 'yyyy')}</span>
              ) : (
                <>
                  {format(selectedDate, 'd. MMMM')}{' '}
                  <span className="text-[#EC847B]">{format(selectedDate, 'yyyy')}</span>
                </>
              )}
            </h1>

            <div className="flex items-center gap-0.5 ml-1">
              <button
                onClick={() => stepPeriod(-1)}
                className="p-1.5 rounded-full text-[#8A8279] hover:bg-white hover:text-[#1C1917] transition-colors"
                title="Previous"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setSelectedDate(new Date())}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium text-[#57534E] hover:bg-white transition-colors"
              >
                Today
              </button>
              <button
                onClick={() => stepPeriod(1)}
                className="p-1.5 rounded-full text-[#8A8279] hover:bg-white hover:text-[#1C1917] transition-colors"
                title="Next"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Controls: Week / Month / Year + Options */}
          <div className="flex items-center gap-2 relative">
            <div className="flex bg-white p-1 rounded-full border border-[#E6E0D6] shadow-2xs">
              {(['week', 'month', 'year'] as PlannerViewMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setViewMode(m)}
                  className={`px-3.5 py-1 rounded-full text-xs font-medium capitalize transition-all ${
                    viewMode === m
                      ? 'bg-[#EC847B] text-white shadow-2xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              onClick={() => setOptionsOpen((o) => !o)}
              title="View options & filters"
              className={`p-2 rounded-full border transition-colors shadow-2xs ${
                optionsOpen
                  ? 'bg-[#1C1917] text-white border-[#1C1917]'
                  : 'bg-white text-[#57534E] border-[#E6E0D6] hover:text-[#1C1917]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Options Popover */}
            {optionsOpen && (
              <div className="animate-modal-pop absolute right-0 top-11 z-30 w-64 bg-white border border-[#E6E0D6] rounded-2xl shadow-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                    Planner Options
                  </span>
                  <button
                    onClick={() => setOptionsOpen(false)}
                    className="text-[#8A8279] hover:text-[#1C1917]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                    Category
                  </label>
                  <select
                    value={filterCat}
                    onChange={(e) => setFilterCat(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                    Priority
                  </label>
                  <select
                    value={filterPriority}
                    onChange={(e) => setFilterPriority(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    <option value="all">All Priorities</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <label className="flex items-center justify-between text-xs text-[#1C1917] pt-1 cursor-pointer">
                  <span>Show completed tasks</span>
                  <input
                    type="checkbox"
                    checked={showCompleted}
                    onChange={(e) => setShowCompleted(e.target.checked)}
                    className="accent-[#EC847B]"
                  />
                </label>
              </div>
            )}
          </div>
        </header>

        {/* ================= WEEK VIEW (Structured Timeline) ================= */}
        {viewMode === 'week' && (
          <div className="space-y-4">
            {/* 7-Day Strip */}
            <div className="grid grid-cols-7 gap-1 text-center px-2">
              {weekDays.map((day) => {
                const active = isSameDay(day, selectedDate);
                const dots = getDayDots(day);
                return (
                  <button
                    key={day.toISOString()}
                    onClick={() => setSelectedDate(day)}
                    className="flex flex-col items-center py-1.5 rounded-2xl hover:bg-white/60 transition-colors"
                  >
                    <span className="text-[11px] font-medium text-[#8A8279] mb-1">
                      {format(day, 'EEE')}
                    </span>
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all ${
                        active
                          ? 'bg-[#EC847B] text-white shadow-sm'
                          : 'text-[#1C1917]'
                      }`}
                    >
                      {format(day, 'd')}
                    </span>
                    <div className="flex items-center gap-0.5 mt-1.5 h-2">
                      {dots.map((c, idx) => (
                        <span
                          key={idx}
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Rounded White Timeline Sheet */}
            <div className="bg-white rounded-[28px] border border-[#EAE4DC] shadow-[0_6px_28px_-8px_rgba(28,25,23,0.06)] px-6 sm:px-10 pt-3 pb-8 space-y-6">
              <div className="w-10 h-1 rounded-full bg-[#D8D1C7] mx-auto" />

              {/* Anytime / Unscheduled Quick Pills */}
              <div className="flex items-start gap-5 overflow-x-auto pb-2">
                {anytimeTasks.map((t) => {
                  const cat = catMap.get(t.categoryId);
                  const accent = cat?.color ?? '#EC847B';
                  const done = t.status === 'done';
                  return (
                    <div
                      key={t.id}
                      className="flex flex-col items-center gap-1.5 min-w-[74px] max-w-[84px] text-center group"
                    >
                      <button
                        onClick={() => handleToggleTask(t)}
                        title={done ? 'Mark incomplete' : 'Complete task'}
                        className="w-12 h-12 rounded-full flex items-center justify-center transition-transform group-hover:scale-105 border"
                        style={{
                          backgroundColor: done ? `${accent}20` : '#F5F2EC',
                          borderColor: done ? accent : '#EAE4DC',
                          color: accent,
                        }}
                      >
                        <IconRenderer name={cat?.icon ?? 'CheckSquare'} className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => openTaskDetail(t.id)}
                        className={`text-[11px] font-medium leading-tight line-clamp-2 hover:text-[#B85D38] ${
                          done ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'
                        }`}
                      >
                        {t.title}
                      </button>
                    </div>
                  );
                })}

                <button
                  onClick={() => openSlotAdd('')}
                  className="flex flex-col items-center gap-1.5 min-w-[68px] text-center group"
                >
                  <div className="w-12 h-12 rounded-full border border-dashed border-[#D2C9BC] flex items-center justify-center text-[#8A8279] group-hover:border-[#EC847B] group-hover:text-[#EC847B] transition-colors">
                    <Plus className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] text-[#8A8279]">Anytime</span>
                </button>
              </div>

              {/* Vertical Time-Blocked Timeline */}
              {timelineBlocks.length === 0 ? (
                <div className="py-10 text-center space-y-2 border-t border-[#F3EFE9]">
                  <p className="text-sm font-medium text-[#57534E]">
                    No time-blocked tasks for {format(selectedDate, 'MMM d')}
                  </p>
                  <button
                    onClick={() => openSlotAdd('09:00')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EC847B] text-white text-xs font-medium hover:opacity-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Schedule a Time Block
                  </button>
                </div>
              ) : (
                <div className="space-y-1 pt-2">
                  {timelineBlocks.map((block, idx) => {
                    const endMin = block.startMin + block.duration;
                    const nextBlock = timelineBlocks[idx + 1];
                    const gapMins = nextBlock ? nextBlock.startMin - endMin : 0;
                    const isTall = block.duration >= 45;

                    return (
                      <div key={block.id}>
                        <div className="flex items-center gap-4 py-2 group">
                          {/* Left Time Column */}
                          <div className="w-14 text-right text-[11px] font-mono-num text-[#8A8279] shrink-0 space-y-1">
                            <div>
                              {Math.floor(block.startMin / 60)}:
                              {String(block.startMin % 60).padStart(2, '0')}
                            </div>
                            {isTall && (
                              <div className="text-[10px] opacity-75">
                                {Math.floor(endMin / 60)}:{String(endMin % 60).padStart(2, '0')}
                              </div>
                            )}
                          </div>

                          {/* Center Spine + Icon Pill */}
                          <div className="relative flex flex-col items-center shrink-0">
                            <div
                              onClick={() =>
                                block.kind === 'task' && openTaskDetail(block.id)
                              }
                              className={`w-12 flex items-center justify-center rounded-full text-white shadow-xs cursor-pointer transition-transform group-hover:scale-105 ${
                                isTall ? 'h-20' : 'h-12'
                              }`}
                              style={{
                                backgroundColor:
                                  block.kind === 'task' && block.done
                                    ? `${block.color}80`
                                    : block.color,
                              }}
                            >
                              <IconRenderer name={block.icon} className="w-5 h-5" />
                            </div>
                          </div>

                          {/* Details */}
                          <div
                            onClick={() =>
                              block.kind === 'task' && openTaskDetail(block.id)
                            }
                            className="flex-1 min-w-0 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 text-[11px] text-[#8A8279]">
                              <span>
                                {minutesToDisplay(block.startMin)}
                                {block.duration > 0 && ` – ${minutesToDisplay(endMin)} (${block.duration}m)`}
                              </span>
                              {block.kind === 'task' && block.recurrence !== 'none' && (
                                <Repeat className="w-3 h-3" />
                              )}
                            </div>

                            <div
                              className={`text-[15px] font-semibold mt-0.5 truncate ${
                                block.kind === 'task' && block.done
                                  ? 'line-through text-[#A8A29E]'
                                  : 'text-[#1C1917]'
                              }`}
                            >
                              {block.title}
                            </div>

                            {block.kind === 'task' && block.subtasksTotal > 0 && (
                              <div className="inline-flex items-center gap-1 text-[11px] text-[#8A8279] mt-0.5">
                                <CheckSquare className="w-3 h-3" />
                                {block.subtasksDone}/{block.subtasksTotal}
                              </div>
                            )}
                            {block.kind === 'event' && block.location && (
                              <div className="text-[11px] text-[#8A8279] mt-0.5">
                                {block.location}
                              </div>
                            )}
                          </div>

                          {/* Right Check Circle */}
                          {block.kind === 'task' && (
                            <button
                              onClick={() => handleToggleTask(block.task)}
                              className="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all shrink-0"
                              style={{
                                borderColor: block.done ? block.color : `${block.color}90`,
                                backgroundColor: block.done ? block.color : 'transparent',
                                color: '#FFFFFF',
                              }}
                            >
                              {block.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>
                          )}
                        </div>

                        {/* Free Time Gap Indicator */}
                        {gapMins >= 15 && (
                          <div className="flex items-center gap-4 py-2">
                            <div className="w-14 shrink-0" />
                            <div className="w-12 flex justify-center shrink-0">
                              <div className="h-6 border-l-2 border-dashed border-[#E6E0D6]" />
                            </div>
                            <button
                              onClick={() => {
                                const hh = String(Math.floor(endMin / 60)).padStart(2, '0');
                                const mm = String(endMin % 60).padStart(2, '0');
                                openSlotAdd(`${hh}:${mm}`);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs text-[#8A8279] hover:text-[#EC847B] transition-colors"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                <strong className="text-[#EC847B] font-medium">{gapMins}min</strong> of free time?
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= MONTH VIEW ================= */}
        {viewMode === 'month' && (
          <div className="bg-white rounded-[28px] border border-[#EAE4DC] shadow-sm p-6 space-y-4">
            <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-medium text-[#8A8279]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {monthDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const items = filteredTasks.filter((t) => t.dueDate === dStr);
                const inMonth = isSameMonth(day, selectedDate);
                const isSelected = isSameDay(day, selectedDate);

                return (
                  <button
                    key={dStr}
                    onClick={() => {
                      setSelectedDate(day);
                      setViewMode('week');
                    }}
                    className={`min-h-[96px] p-2 rounded-2xl border text-left transition-all flex flex-col ${
                      isSelected
                        ? 'border-[#EC847B] bg-[#EC847B]/6'
                        : inMonth
                          ? 'border-[#EAE4DC] bg-[#FAF8F5]/60 hover:bg-white'
                          : 'border-transparent opacity-40'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold mb-1 ${
                        isSelected ? 'bg-[#EC847B] text-white' : 'text-[#1C1917]'
                      }`}
                    >
                      {format(day, 'd')}
                    </span>
                    <div className="space-y-1 w-full">
                      {items.slice(0, 3).map((t) => {
                        const cat = catMap.get(t.categoryId);
                        return (
                          <div
                            key={t.id}
                            className="text-[10px] px-1.5 py-0.5 rounded-md truncate text-white font-medium"
                            style={{ backgroundColor: cat?.color ?? '#EC847B' }}
                          >
                            {t.title}
                          </div>
                        );
                      })}
                      {items.length > 3 && (
                        <div className="text-[10px] text-[#8A8279] px-1">+{items.length - 3} more</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= YEAR VIEW ================= */}
        {viewMode === 'year' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 12 }, (_, mIdx) => {
              const monthDate = new Date(selectedDate.getFullYear(), mIdx, 1);
              const start = startOfWeek(startOfMonth(monthDate), { weekStartsOn: 1 });
              const end = endOfWeek(endOfMonth(monthDate), { weekStartsOn: 1 });
              const days = eachDayOfInterval({ start, end });

              return (
                <div
                  key={mIdx}
                  className="bg-white rounded-2xl border border-[#EAE4DC] p-4 shadow-2xs space-y-2.5"
                >
                  <button
                    onClick={() => {
                      setSelectedDate(monthDate);
                      setViewMode('month');
                    }}
                    className="text-sm font-semibold text-[#1C1917] hover:text-[#EC847B] transition-colors"
                  >
                    {format(monthDate, 'MMMM')}
                  </button>

                  <div className="grid grid-cols-7 gap-1 text-center text-[9px] text-[#8A8279]">
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                      <div key={i}>{d}</div>
                    ))}
                    {days.map((d) => {
                      const dStr = format(d, 'yyyy-MM-dd');
                      const count = filteredTasks.filter((t) => t.dueDate === dStr).length;
                      const inM = isSameMonth(d, monthDate);
                      const isSel = isSameDay(d, selectedDate);
                      return (
                        <button
                          key={dStr}
                          onClick={() => {
                            setSelectedDate(d);
                            setViewMode('week');
                          }}
                          className={`h-6 rounded-md text-[10px] font-mono-num flex items-center justify-center transition-colors ${
                            !inM
                              ? 'opacity-20'
                              : isSel
                                ? 'bg-[#EC847B] text-white font-semibold'
                                : count > 0
                                  ? 'bg-[#EC847B]/18 text-[#8E4725] font-semibold'
                                  : 'text-[#57534E] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          {format(d, 'd')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Coral '+' Action Button */}
      <button
        onClick={() => openSlotAdd('')}
        title="Schedule new task"
        className="fixed bottom-7 right-7 z-30 w-14 h-14 rounded-full bg-[#EC847B] hover:bg-[#DF6D63] text-white shadow-xl flex items-center justify-center transition-transform hover:scale-105"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Schedule Task Modal */}
      {slotAddOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSlotAddOpen(false)}
        >
          <form
            onSubmit={handleCreateSlotTask}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Schedule on {format(selectedDate, 'MMM d, yyyy')}
              </h3>
              <button
                type="button"
                onClick={() => setSlotAddOpen(false)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              autoFocus
              required
              value={slotTitle}
              onChange={(e) => setSlotTitle(e.target.value)}
              placeholder="What do you want to plan?"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#EC847B]"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Start Time (optional)
                </label>
                <input
                  type="time"
                  value={slotTime}
                  onChange={(e) => setSlotTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Duration (min)
                </label>
                <select
                  value={slotDuration}
                  onChange={(e) => setSlotDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                >
                  {[15, 30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Category</label>
                <select
                  value={slotCategory}
                  onChange={(e) => setSlotCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Priority</label>
                <select
                  value={slotPriority}
                  onChange={(e) => setSlotPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSlotAddOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#EC847B] text-white text-xs font-medium hover:bg-[#DF6D63]"
              >
                Add to Timeline
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
