import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Globe,
  GripVertical,
  MapPin,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createCalendarEvent,
  createTask,
  deleteCalendarEvent,
  updateCalendarEvent,
  updateTask,
} from '../../db/actions';
import { db } from '../../db/database';
import { importIcsIntoDb } from '../../services/icsImporter';
import {
  buildTimelineForDate,
  minutesToTimeStr,
  timeStrToMinutes,
  type TimelineBlock,
} from '../../services/myDayUtils';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { CalendarEvent, LifeNode, RecurrenceRule, TaskItem } from '../../types/models';

const START_HOUR = 0; // 12 AM
const END_HOUR = 23; // 11 PM
const HOUR_HEIGHT = 60; // 60px per hour (1px per minute) for comfortable scrolling
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
const TOTAL_HOURS = HOURS.length;
const GRID_HEIGHT_PX = TOTAL_HOURS * HOUR_HEIGHT;

type CalViewMode = 'day' | 'week' | 'month' | 'schedule';

interface MyDayTimelineProps {
  tasks: TaskItem[];
  events: CalendarEvent[];
  catMap: Map<string, LifeNode>;
  todayStr: string;
}

export function MyDayTimeline({ tasks, events, catMap, todayStr }: MyDayTimelineProps) {
  const { openTaskDetail, navigate, showToast } = useAppStore();
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<CalViewMode>('week');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const [use24h, setUse24h] = useState(false);
  const [showWeekends, setShowWeekends] = useState(true);

  const [draggedItem, setDraggedItem] = useState<{
    kind: 'task' | 'event';
    id: string;
    durationMinutes: number;
    grabOffsetPx: number;
  } | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    dateStr: string;
    startMinutes: number;
    durationMinutes: number;
  } | null>(null);

  // Create Task/Event modal from clicking an empty slot
  const [createOpen, setCreateOpen] = useState(false);
  const [createKind, setCreateKind] = useState<'event' | 'task'>('event');
  const [createTitle, setCreateTitle] = useState('');
  const [createDate, setCreateDate] = useState(todayStr);
  const [createStart, setCreateStart] = useState('09:00');
  const [createEnd, setCreateEnd] = useState('10:00');
  const [createAllDay, setCreateAllDay] = useState(false);
  const [createLocation, setCreateLocation] = useState('');
  const [createCategory, setCreateCategory] = useState('cat-daily');
  const [createRecurrence, setCreateRecurrence] = useState<RecurrenceRule>('none');

  // Event Detail / Edit modal
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);

  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const localTz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const categories = useMemo(() => Array.from(catMap.values()), [catMap]);

  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  // Scroll to 7 AM by default when entering Day/Week timeline view
  useEffect(() => {
    if ((viewMode === 'week' || viewMode === 'day') && gridContainerRef.current) {
      gridContainerRef.current.scrollTop = 7 * HOUR_HEIGHT;
    }
  }, [viewMode]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(cursorDate, { weekStartsOn: 1 });
    const all = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    return showWeekends ? all : all.slice(0, 5);
  }, [cursorDate, showWeekends]);

  const visibleColumns = useMemo(() => {
    return viewMode === 'day' ? [cursorDate] : weekDays;
  }, [viewMode, cursorDate, weekDays]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursorDate), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursorDate), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [cursorDate]);

  const cursorDateStr = format(cursorDate, 'yyyy-MM-dd');

  const unscheduledToday = useMemo(() => {
    return tasks.filter((t) => {
      if (t.deletedAt || t.status === 'done' || t.startTime) return false;
      if (t.startDate) return t.startDate === cursorDateStr;
      if (t.dueDate) return t.dueDate === cursorDateStr;
      return Boolean(t.isMyDay && cursorDateStr === todayStr);
    });
  }, [tasks, cursorDateStr, todayStr]);

  const columnTimelines = useMemo(() => {
    return visibleColumns.map((day) => {
      const dStr = format(day, 'yyyy-MM-dd');
      return {
        day,
        dateStr: dStr,
        ...buildTimelineForDate(tasks, events, catMap, dStr, todayStr),
      };
    });
  }, [visibleColumns, tasks, events, catMap, todayStr]);

  const summaryStats = useMemo(() => {
    const planned = columnTimelines.reduce((a, c) => a + c.plannedMinutes, 0);
    const actual = columnTimelines.reduce((a, c) => a + c.actualSeconds, 0);
    const conflicts = columnTimelines.reduce((a, c) => a + c.conflictCount, 0);
    return { planned, actual, conflicts };
  }, [columnTimelines]);

  const formatHourLabel = (hr: number) => {
    if (use24h) return `${String(hr).padStart(2, '0')}:00`;
    if (hr === 0) return '12 AM';
    if (hr < 12) return `${hr} AM`;
    if (hr === 12) return '12 PM';
    return `${hr - 12} PM`;
  };

  const stepPeriod = (dir: -1 | 1) => {
    if (viewMode === 'day') setCursorDate((d) => (dir === 1 ? addDays(d, 1) : subDays(d, 1)));
    else if (viewMode === 'week' || viewMode === 'schedule')
      setCursorDate((d) => (dir === 1 ? addWeeks(d, 1) : subWeeks(d, 1)));
    else setCursorDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
  };

  const openSlotModal = (dateStr: string, hour: number) => {
    const startStr = `${String(hour).padStart(2, '0')}:00`;
    const endStr = `${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`;
    setCreateKind('event');
    setCreateTitle('');
    setCreateDate(dateStr);
    setCreateStart(startStr);
    setCreateEnd(endStr);
    setCreateAllDay(false);
    setCreateLocation('');
    setCreateRecurrence('none');
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim()) return;

    if (createKind === 'event') {
      await createCalendarEvent({
        title: createTitle.trim(),
        start: `${createDate}T${createStart}:00`,
        end: `${createDate}T${createEnd}:00`,
        allDay: createAllDay,
        recurrence: createRecurrence,
        timeZone: localTz,
        location: createLocation.trim() || undefined,
        categoryId: createCategory,
        source: 'local',
      });
      showToast('Calendar event created');
    } else {
      const sMin = timeStrToMinutes(createStart);
      const eMin = timeStrToMinutes(createEnd);
      const dur = Math.max(15, eMin - sMin);
      await createTask({
        title: createTitle.trim(),
        categoryId: createCategory,
        startDate: createDate,
        dueDate: createDate,
        startTime: createAllDay ? null : createStart,
        durationMinutes: dur,
        recurrence: createRecurrence,
        isMyDay: createDate === todayStr,
      });
      showToast('Scheduled task created');
    }
    setCreateOpen(false);
  };

  const computeSnappedDropMinutes = (
    e: React.DragEvent<HTMLDivElement>,
    grabOffsetPx: number
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawY = e.clientY - rect.top - grabOffsetPx;
    const clampedY = Math.max(0, Math.min(GRID_HEIGHT_PX - 15, rawY));
    const rawMins = START_HOUR * 60 + (clampedY / HOUR_HEIGHT) * 60;
    return Math.max(0, Math.min(23 * 60 + 45, Math.round(rawMins / 15) * 15));
  };

  const handleDragOverColumn = (e: React.DragEvent<HTMLDivElement>, targetDateStr: string) => {
    e.preventDefault();
    if (!draggedItem) return;
    const snappedMinutes = computeSnappedDropMinutes(e, draggedItem.grabOffsetPx);
    setDropPreview((prev) =>
      prev &&
        prev.dateStr === targetDateStr &&
        prev.startMinutes === snappedMinutes &&
        prev.durationMinutes === draggedItem.durationMinutes
        ? prev
        : {
          dateStr: targetDateStr,
          startMinutes: snappedMinutes,
          durationMinutes: draggedItem.durationMinutes,
        }
    );
  };

  const handleDropOnColumn = async (
    e: React.DragEvent<HTMLDivElement>,
    targetDateStr: string
  ) => {
    e.preventDefault();
    if (!draggedItem) return;
    const snappedMinutes = computeSnappedDropMinutes(e, draggedItem.grabOffsetPx);
    const newStart = minutesToTimeStr(snappedMinutes);

    if (draggedItem.kind === 'task') {
      await updateTask(draggedItem.id, {
        startDate: targetDateStr,
        startTime: newStart,
        isMyDay: targetDateStr === todayStr,
      });
    } else {
      const endMins = Math.min(23 * 60 + 59, snappedMinutes + draggedItem.durationMinutes);
      await updateCalendarEvent(draggedItem.id, {
        start: `${targetDateStr}T${newStart}:00`,
        end: `${targetDateStr}T${minutesToTimeStr(endMins)}:00`,
      });
    }
    setDraggedItem(null);
    setDropPreview(null);
    showToast(`Moved to ${targetDateStr} at ${newStart}`);
  };

  const startResizeBlock = (e: React.PointerEvent, block: TimelineBlock) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const origDur = block.durationMinutes;
    const pxPerHour = HOUR_HEIGHT;

    const onUp = async (upEv: PointerEvent) => {
      window.removeEventListener('pointerup', onUp);
      const deltaPx = upEv.clientY - startY;
      const deltaMins = Math.round(((deltaPx / pxPerHour) * 60) / 15) * 15;
      const nextDur = Math.max(15, origDur + deltaMins);
      if (nextDur === origDur) return;

      if (block.kind === 'task') {
        await updateTask(block.id, { durationMinutes: nextDur });
      } else {
        const nextEnd = Math.min(23 * 60 + 59, block.startMinutes + nextDur);
        await updateCalendarEvent(block.id, {
          end: `${block.dateStr}T${minutesToTimeStr(nextEnd)}:00`,
        });
      }
      showToast(`Duration updated to ${nextDur}m`);
    };

    window.addEventListener('pointerup', onUp);
  };

  const themeSurface = darkTheme
    ? 'bg-[#1C1917] text-[#FAF8F5] border-[#332E2A]'
    : 'bg-white text-[#1C1917] border-[#E6E0D6]';
  const themeGridBorder = darkTheme ? 'border-[#2E2A26]' : 'border-[#F0ECE4]';
  const themeMutedText = darkTheme ? 'text-[#A8A29E]' : 'text-[#8A8279]';

  return (
    <div className="h-full flex flex-col min-h-0 space-y-2">
      {/* Google Calendar-style Top Toolbar */}
      <div className={`shrink-0 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-2.5 shadow-2xs ${themeSurface}`}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setCursorDate(new Date())}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${darkTheme
              ? 'border-[#3D3732] hover:bg-[#2A2521] text-[#FAF8F5]'
              : 'border-[#E6E0D6] hover:bg-[#FAF8F5] text-[#1C1917]'
              }`}
          >
            Today
          </button>

          <div
            className={`flex items-center rounded-xl border p-0.5 ${darkTheme ? 'border-[#3D3732] bg-[#26221E]' : 'border-[#E6E0D6] bg-[#FAF8F5]'
              }`}
          >
            <button
              onClick={() => stepPeriod(-1)}
              className="p-1 rounded-lg hover:bg-[#B85D38]/10 transition-colors"
              title="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => stepPeriod(1)}
              className="p-1 rounded-lg hover:bg-[#B85D38]/10 transition-colors"
              title="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="text-base font-semibold tracking-tight px-1">
            {format(cursorDate, 'MMMM yyyy')}
          </h2>

          <input
            type="date"
            value={cursorDateStr}
            onChange={(e) => e.target.value && setCursorDate(new Date(`${e.target.value}T12:00:00`))}
            title="Jump to date"
            className={`px-2 py-1 rounded-lg border text-[11px] font-mono-num outline-none ${darkTheme
              ? 'bg-[#26221E] border-[#3D3732] text-[#FAF8F5]'
              : 'bg-[#FAF8F5] border-[#E6E0D6] text-[#57534E]'
              }`}
          />

          <span className={`hidden xl:inline-flex items-center gap-1 text-[10px] font-mono-num px-2 py-0.5 rounded-md ${themeMutedText}`}>
            <Globe className="w-3 h-3" />
            {localTz}
          </span>
        </div>

        {/* Right Controls: Planned/Actual + View Switcher + Settings */}
        <div className="flex flex-wrap items-center gap-2 relative">
          <div className={`hidden sm:flex items-center gap-2 text-[11px] font-mono-num ${themeMutedText}`}>
            <span>Planned {formatDuration(summaryStats.planned * 60)}</span>
            <span>·</span>
            <span className="text-[#4A7856]">Actual {formatDuration(summaryStats.actual)}</span>
            {summaryStats.conflicts > 0 && (
              <span className="inline-flex items-center gap-1 text-[#A94D4D] font-sans font-medium">
                <AlertTriangle className="w-3 h-3" />
                {summaryStats.conflicts}
              </span>
            )}
          </div>

          <div
            className={`flex p-0.5 rounded-xl border ${darkTheme ? 'bg-[#26221E] border-[#3D3732]' : 'bg-[#F3EFE9] border-[#E6E0D6]'
              }`}
          >
            {(['day', 'week', 'month', 'schedule'] as CalViewMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${viewMode === m
                  ? darkTheme
                    ? 'bg-[#B85D38] text-white'
                    : 'bg-white text-[#1C1917] shadow-2xs'
                  : themeMutedText
                  }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#B85D38] text-white text-xs font-medium hover:bg-[#9C4C2B] shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Event
          </button>

          <button
            onClick={() => setSettingsOpen((o) => !o)}
            title="Calendar Settings"
            className={`p-1.5 rounded-xl border ${darkTheme ? 'border-[#3D3732] hover:bg-[#2A2521]' : 'border-[#E6E0D6] hover:bg-[#FAF8F5]'
              }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {settingsOpen && (
            <div className="animate-modal-pop absolute right-0 top-11 z-30 w-64 bg-white text-[#1C1917] border border-[#E6E0D6] rounded-2xl shadow-xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Calendar Settings
                </span>
                <button onClick={() => setSettingsOpen(false)} className="text-[#8A8279]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  {darkTheme ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  Dark Calendar Theme
                </span>
                <input
                  type="checkbox"
                  checked={darkTheme}
                  onChange={(e) => setDarkTheme(e.target.checked)}
                  className="accent-[#B85D38]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span>24-Hour Clock</span>
                <input
                  type="checkbox"
                  checked={use24h}
                  onChange={(e) => setUse24h(e.target.checked)}
                  className="accent-[#B85D38]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span>Show Weekends</span>
                <input
                  type="checkbox"
                  checked={showWeekends}
                  onChange={(e) => setShowWeekends(e.target.checked)}
                  className="accent-[#B85D38]"
                />
              </label>

              <label className="w-full py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-xs font-medium text-[#1C1917] hover:bg-[#F3EFE9] flex items-center justify-center cursor-pointer">
                Import .ics to Calendar &amp; Tasks
                <input
                  type="file"
                  accept=".ics,text/calendar"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const res = await importIcsIntoDb(db, text, { todayStr });
                    setSettingsOpen(false);
                    showToast(
                      `Imported ${res.eventsAdded} event(s) & ${res.tasksAdded} task(s)`
                    );
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                onClick={() => {
                  setSettingsOpen(false);
                  navigate('integrations');
                }}
                className="w-full py-1.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] text-xs font-medium text-[#43647D] hover:bg-[#F3EFE9]"
              >
                Google Calendar Sync →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Unscheduled Tasks Tray (Drag onto any Day/Hour slot) */}
      {unscheduledToday.length > 0 && (viewMode === 'week' || viewMode === 'day') && (
        <div className={`shrink-0 rounded-2xl border px-4 py-2 flex flex-wrap items-center gap-2 shadow-2xs ${themeSurface}`}>
          <span className={`text-[10px] font-semibold uppercase tracking-wider mr-1 ${themeMutedText}`}>
            Unscheduled ({unscheduledToday.length})
          </span>
          {unscheduledToday.map((t) => {
            const cat = catMap.get(t.categoryId);
            return (
              <div
                key={t.id}
                draggable
                onDragStart={() =>
                  setDraggedItem({
                    kind: 'task',
                    id: t.id,
                    durationMinutes: t.durationMinutes ?? 30,
                    grabOffsetPx: 0,
                  })
                }
                onDragEnd={() => {
                  setDraggedItem(null);
                  setDropPreview(null);
                }}
                onClick={() => openTaskDetail(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-medium cursor-grab active:cursor-grabbing transition-all ${darkTheme
                  ? 'bg-[#26221E] border-[#3D3732] hover:border-[#B85D38]/60 text-[#FAF8F5]'
                  : 'bg-[#FAF8F5] border-[#E6E0D6] hover:border-[#B85D38]/50 hover:bg-white text-[#1C1917]'
                  }`}
              >
                <GripVertical className="w-3 h-3 opacity-40" />
                {cat && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                )}
                <span className="truncate max-w-[150px]">{t.title}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* ================= WEEK & DAY GOOGLE CALENDAR GRID (Scrollable 24h) ================= */}
      {(viewMode === 'week' || viewMode === 'day') && (
        <div className={`flex-1 min-h-0 rounded-2xl border overflow-hidden flex flex-col ${themeSurface}`}>
          <div ref={gridContainerRef} className="flex-1 min-h-0 overflow-y-auto relative">
            {/* Sticky Day Headers + All-Day Row */}
            <div
              className={`sticky top-0 z-30 border-b ${themeGridBorder} ${darkTheme ? 'bg-[#1C1917]' : 'bg-white'
                }`}
            >
              <div
                className="grid"
                style={{
                  gridTemplateColumns: `56px repeat(${visibleColumns.length}, minmax(0, 1fr))`,
                }}
              >
                <div className={`p-1.5 text-[10px] font-mono-num text-right pr-2 pt-3 ${themeMutedText}`}>
                  {localTz.split('/')[1]?.slice(0, 3).toUpperCase() || 'LOC'}
                </div>
                {columnTimelines.map((col) => {
                  const isToday = col.dateStr === todayStr;
                  return (
                    <div
                      key={col.dateStr}
                      className={`border-l ${themeGridBorder} py-2 px-1.5 text-center ${isToday ? (darkTheme ? 'bg-[#B85D38]/[0.05]' : 'bg-[#B85D38]/[0.025]') : ''
                        }`}
                    >
                      <div
                        className={`text-[10px] font-semibold uppercase tracking-wider ${isToday ? 'text-[#B85D38]' : themeMutedText
                          }`}
                      >
                        {format(col.day, 'EEE')}
                      </div>
                      <button
                        onClick={() => {
                          setCursorDate(col.day);
                          setViewMode('day');
                        }}
                        className={`mt-0.5 w-7 h-7 rounded-full inline-flex items-center justify-center text-sm font-semibold transition-colors ${isToday
                          ? 'bg-[#B85D38] text-white'
                          : darkTheme
                            ? 'hover:bg-[#2A2521] text-[#FAF8F5]'
                            : 'hover:bg-[#FAF8F5] text-[#1C1917]'
                          }`}
                      >
                        {format(col.day, 'd')}
                      </button>

                      {/* All-Day Events */}
                      {col.allDayEvents.length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {col.allDayEvents.map((ev) => (
                            <button
                              key={ev.id}
                              onClick={() => setEditingEvent({ ...ev })}
                              className="w-full text-left px-1.5 py-0.5 rounded bg-[#43647D] text-white text-[9px] font-medium truncate"
                            >
                              {ev.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Scrollable 24-Hour Time Grid (60px / hour) */}
            <div
              className="grid relative"
              style={{
                height: `${GRID_HEIGHT_PX}px`,
                gridTemplateColumns: `56px repeat(${visibleColumns.length}, minmax(0, 1fr))`,
              }}
            >
              {/* Left Fixed Hour Labels */}
              <div className="select-none relative" style={{ height: `${GRID_HEIGHT_PX}px` }}>
                {HOURS.map((hr, idx) => (
                  <div
                    key={hr}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className={`pr-2 text-right text-[10px] font-mono-num leading-none ${idx === 0 ? 'pt-1' : '-translate-y-1.5'
                      } ${themeMutedText}`}
                  >
                    {formatHourLabel(hr)}
                  </div>
                ))}
              </div>

              {/* Day Columns */}
              {columnTimelines.map((col) => {
                const isToday = col.dateStr === todayStr;
                const nowOffsetPx = Math.max(
                  0,
                  Math.min(
                    GRID_HEIGHT_PX,
                    ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT
                  )
                );
                const showNow =
                  isToday && nowMinutes >= START_HOUR * 60 && nowMinutes <= (END_HOUR + 1) * 60;

                return (
                  <div
                    key={col.dateStr}
                    style={{ height: `${GRID_HEIGHT_PX}px` }}
                    onDragOver={(e) => handleDragOverColumn(e, col.dateStr)}
                    onDrop={(e) => handleDropOnColumn(e, col.dateStr)}
                    className={`relative border-l ${themeGridBorder} ${isToday ? (darkTheme ? 'bg-[#B85D38]/[0.04]' : 'bg-[#B85D38]/[0.02]') : ''
                      }`}
                  >
                    {/* Clickable Hourly Slots */}
                    {HOURS.map((hr) => (
                      <div
                        key={hr}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                        onClick={() => openSlotModal(col.dateStr, hr)}
                        className={`relative border-t ${themeGridBorder} hover:bg-[#B85D38]/5 cursor-pointer transition-colors`}
                      >
                        <div
                          className={`pointer-events-none absolute left-0 right-0 top-1/2 border-t border-dashed ${darkTheme ? 'border-[#26221E]' : 'border-[#F7F4EE]'
                            }`}
                        />
                      </div>
                    ))}

                    {/* Live 15-min Snap Drop Preview */}
                    {dropPreview && dropPreview.dateStr === col.dateStr && (
                      <div
                        style={{
                          top: `${((dropPreview.startMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT}px`,
                          height: `${Math.max(24, (dropPreview.durationMinutes / 60) * HOUR_HEIGHT)}px`,
                        }}
                        className="pointer-events-none absolute left-1 right-1 z-25 rounded-lg border-2 border-dashed border-[#B85D38] bg-[#B85D38]/12 px-2 py-0.5 flex items-start justify-between"
                      >
                        <span className="text-[10px] font-mono-num font-semibold text-[#B85D38]">
                          {minutesToTimeStr(dropPreview.startMinutes)}
                        </span>
                      </div>
                    )}

                    {/* Current-Time Indicator on Today's Column */}
                    {showNow && (
                      <div
                        style={{ top: `${nowOffsetPx}px` }}
                        className="absolute left-0 right-0 z-20 flex items-center pointer-events-none -translate-y-1/2"
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full bg-[#B85D38] -ml-1.5 ring-2 ${darkTheme ? 'ring-[#1C1917]' : 'ring-white'
                            }`}
                        />
                        <div className="flex-1 h-[2px] bg-[#B85D38]" />
                      </div>
                    )}

                    {/* Positioned Event & Task Blocks */}
                    {col.blocks.map((block) => {
                      const clampedStart = Math.max(START_HOUR * 60, block.startMinutes);
                      const clampedEnd = Math.min(
                        (END_HOUR + 1) * 60,
                        block.startMinutes + block.durationMinutes
                      );
                      const visibleDuration = Math.max(20, clampedEnd - clampedStart);
                      const topPx = ((clampedStart - START_HOUR * 60) / 60) * HOUR_HEIGHT;
                      const heightPx = Math.max(24, (visibleDuration / 60) * HOUR_HEIGHT);
                      const widthPct = 100 / block.totalColumns;
                      const leftPct = block.column * widthPct;

                      return (
                        <div
                          key={`${block.id}-${col.dateStr}`}
                          draggable
                          onDragStart={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setDraggedItem({
                              kind: block.kind,
                              id: block.id,
                              durationMinutes: block.durationMinutes,
                              grabOffsetPx: Math.max(0, e.clientY - rect.top),
                            });
                          }}
                          onDragEnd={() => {
                            setDraggedItem(null);
                            setDropPreview(null);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (block.kind === 'task') openTaskDetail(block.id);
                            else if (block.event) setEditingEvent({ ...block.event });
                          }}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            backgroundColor:
                              block.kind === 'event'
                                ? block.color
                                : darkTheme
                                  ? '#2C2622'
                                  : '#FFFFFF',
                            borderColor: block.color,
                            borderLeftWidth: '4px',
                          }}
                          className={`group absolute z-10 rounded-lg border px-2 py-1 shadow-xs hover:shadow-md transition-shadow overflow-hidden cursor-pointer select-none flex flex-col justify-start ${block.kind === 'event'
                            ? 'text-white ring-1 ring-black/5'
                            : darkTheme
                              ? 'text-[#FAF8F5]'
                              : 'text-[#1C1917]'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1 min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              {block.kind === 'task' && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateTask(block.id, { status: block.done ? 'todo' : 'done' });
                                  }}
                                  className="shrink-0"
                                >
                                  {block.done ? (
                                    <CheckCircle2 className="w-3 h-3 text-[#4A7856]" />
                                  ) : (
                                    <Circle className="w-3 h-3 opacity-60" />
                                  )}
                                </button>
                              )}
                              <span
                                className={`text-[11px] font-semibold truncate leading-tight ${block.done ? 'line-through opacity-60' : ''
                                  }`}
                              >
                                {block.title}
                              </span>
                            </div>

                            {block.source === 'google' && (
                              <span className="text-[8px] px-1 rounded bg-white/25 shrink-0">
                                GCal
                              </span>
                            )}
                          </div>

                          {block.durationMinutes >= 40 && (
                            <div className="text-[10px] font-mono-num opacity-80 truncate leading-tight flex items-center gap-1 mt-0.5">
                              <span>
                                {minutesToTimeStr(block.startMinutes)}–
                                {minutesToTimeStr(block.startMinutes + block.durationMinutes)}
                              </span>
                              {block.location && (
                                <span className="inline-flex items-center gap-0.5 truncate">
                                  <MapPin className="w-2.5 h-2.5" />
                                  {block.location}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Bottom-Edge Resize Handle */}
                          <div
                            onPointerDown={(e) => startResizeBlock(e, block)}
                            onClick={(e) => e.stopPropagation()}
                            title="Drag to resize duration"
                            className="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize hover:bg-black/15"
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= MONTH VIEW ================= */}
      {viewMode === 'month' && (
        <div className={`rounded-2xl border p-4 space-y-2 ${themeSurface}`}>
          <div className={`grid grid-cols-7 gap-2 text-center text-[11px] font-semibold ${themeMutedText}`}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const tl = buildTimelineForDate(tasks, events, catMap, dStr, todayStr);
              const inMonth = isSameMonth(day, cursorDate);
              const isToday = dStr === todayStr;

              return (
                <button
                  key={dStr}
                  onClick={() => {
                    setCursorDate(day);
                    setViewMode('day');
                  }}
                  className={`min-h-[88px] p-1.5 rounded-xl border text-left flex flex-col transition-colors ${isToday
                    ? 'border-[#B85D38] bg-[#B85D38]/6'
                    : inMonth
                      ? `${themeGridBorder} hover:border-[#B85D38]/50`
                      : 'border-transparent opacity-35'
                    }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-semibold mb-1 ${isToday ? 'bg-[#B85D38] text-white' : ''
                      }`}
                  >
                    {format(day, 'd')}
                  </span>
                  <div className="space-y-0.5 w-full">
                    {tl.allDayEvents.slice(0, 1).map((ev) => (
                      <div key={ev.id} className="text-[10px] px-1.5 py-0.5 rounded bg-[#43647D] text-white truncate">
                        {ev.title}
                      </div>
                    ))}
                    {tl.blocks.slice(0, 2).map((b) => (
                      <div
                        key={b.id}
                        style={{ backgroundColor: b.color }}
                        className="text-[10px] px-1.5 py-0.5 rounded text-white truncate"
                      >
                        {minutesToTimeStr(b.startMinutes)} {b.title}
                      </div>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= SCHEDULE (AGENDA) VIEW ================= */}
      {viewMode === 'schedule' && (
        <div className={`rounded-2xl border divide-y ${themeSurface} ${themeGridBorder}`}>
          {Array.from({ length: 14 }, (_, i) => addDays(cursorDate, i)).map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const tl = buildTimelineForDate(tasks, events, catMap, dStr, todayStr);
            if (tl.blocks.length === 0 && tl.allDayEvents.length === 0) return null;

            return (
              <div key={dStr} className="p-4 flex flex-col sm:flex-row gap-4">
                <div className="w-32 shrink-0">
                  <div className="text-xs font-semibold">{format(day, 'EEE, d MMM')}</div>
                  <div className={`text-[10px] font-mono-num ${themeMutedText}`}>
                    {tl.plannedMinutes}m scheduled
                  </div>
                </div>
                <div className="flex-1 space-y-1.5">
                  {tl.allDayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      onClick={() => setEditingEvent({ ...ev })}
                      className="w-full text-left px-3 py-1.5 rounded-xl bg-[#43647D] text-white text-xs font-medium"
                    >
                      All day · {ev.title}
                    </button>
                  ))}
                  {tl.blocks.map((b) => (
                    <button
                      key={b.id}
                      onClick={() =>
                        b.kind === 'task'
                          ? openTaskDetail(b.id)
                          : b.event && setEditingEvent({ ...b.event })
                      }
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left text-xs ${themeGridBorder}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                        <span className="font-mono-num text-[11px] opacity-75 shrink-0">
                          {minutesToTimeStr(b.startMinutes)}–{minutesToTimeStr(b.startMinutes + b.durationMinutes)}
                        </span>
                        <span className="font-medium truncate">{b.title}</span>
                      </div>
                      <span className="text-[10px] uppercase opacity-60 shrink-0">
                        {b.source === 'google' ? 'GCal' : b.kind}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Event / Task Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white text-[#1C1917] border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex bg-[#F3EFE9] p-0.5 rounded-xl">
                {(['event', 'task'] as const).map((k) => (
                  <button
                    type="button"
                    key={k}
                    onClick={() => setCreateKind(k)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium capitalize ${createKind === k ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#57534E]'
                      }`}
                  >
                    {k === 'event' ? 'Calendar Event' : 'OCDEC Task'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 rounded-lg text-[#8A8279]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              autoFocus
              required
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder={createKind === 'event' ? 'Add event title...' : 'Add task title...'}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
            />

            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                value={createDate}
                onChange={(e) => setCreateDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs"
              />
              <input
                type="time"
                disabled={createAllDay}
                value={createStart}
                onChange={(e) => setCreateStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs disabled:opacity-40"
              />
              <input
                type="time"
                disabled={createAllDay}
                value={createEnd}
                onChange={(e) => setCreateEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs disabled:opacity-40"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={createCategory}
                onChange={(e) => setCreateCategory(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              <select
                value={createRecurrence}
                onChange={(e) => setCreateRecurrence(e.target.value as RecurrenceRule)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            {createKind === 'event' && (
              <div className="flex items-center justify-between gap-2">
                <input
                  value={createLocation}
                  onChange={(e) => setCreateLocation(e.target.value)}
                  placeholder="Location (optional)"
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none"
                />
                <label className="flex items-center gap-1.5 text-xs text-[#57534E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createAllDay}
                    onChange={(e) => setCreateAllDay(e.target.checked)}
                    className="accent-[#B85D38]"
                  />
                  All day
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3 py-1.5 rounded-xl text-xs text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Event Detail / Edit / Delete Modal */}
      {editingEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingEvent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white text-[#1C1917] border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#57534E]">
                <CalendarIcon className="w-4 h-4 text-[#43647D]" />
                <span>{editingEvent.source === 'google' ? 'Google Calendar Event' : 'Calendar Event'}</span>
              </div>
              <button onClick={() => setEditingEvent(null)} className="p-1 rounded-lg text-[#8A8279]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              value={editingEvent.title}
              onChange={(e) => setEditingEvent({ ...editingEvent, title: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm font-semibold outline-none focus:border-[#B85D38]"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="datetime-local"
                value={editingEvent.start.slice(0, 16)}
                onChange={(e) => setEditingEvent({ ...editingEvent, start: `${e.target.value}:00` })}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6]"
              />
              <input
                type="datetime-local"
                value={editingEvent.end.slice(0, 16)}
                onChange={(e) => setEditingEvent({ ...editingEvent, end: `${e.target.value}:00` })}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                value={editingEvent.location ?? ''}
                onChange={(e) => setEditingEvent({ ...editingEvent, location: e.target.value })}
                placeholder="Location..."
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] outline-none"
              />
              <select
                value={editingEvent.recurrence ?? 'none'}
                onChange={(e) =>
                  setEditingEvent({ ...editingEvent, recurrence: e.target.value as RecurrenceRule })
                }
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] bg-white"
              >
                <option value="none">No repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                onClick={async () => {
                  await deleteCalendarEvent(editingEvent.id);
                  setEditingEvent(null);
                  showToast('Event deleted');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs text-[#A94D4D] hover:bg-[#FAEEEE]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
              <button
                onClick={async () => {
                  await updateCalendarEvent(editingEvent.id, {
                    title: editingEvent.title,
                    start: editingEvent.start,
                    end: editingEvent.end,
                    location: editingEvent.location,
                    recurrence: editingEvent.recurrence,
                  });
                  setEditingEvent(null);
                  showToast('Event updated');
                }}
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
