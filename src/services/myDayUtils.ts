import { parseISO } from 'date-fns';
import type { CalendarEvent, LifeNode, TaskItem } from '../types/models';

export interface GroupedMyDayTasks {
  overdue: TaskItem[];
  priorities: TaskItem[];
  other: TaskItem[];
  completed: TaskItem[];
  upcoming: TaskItem[];
}

/**
 * Strictly groups persisted tasks by actual date fields without inferring dates from titles.
 * Every task belongs to at most one group so section counts and overview totals always match.
 */
export function groupMyDayTasks(tasks: TaskItem[], todayStr: string): GroupedMyDayTasks {
  const overdue: TaskItem[] = [];
  const priorities: TaskItem[] = [];
  const other: TaskItem[] = [];
  const completed: TaskItem[] = [];
  const upcoming: TaskItem[] = [];

  for (const t of tasks) {
    if (t.deletedAt) continue;

    const isCompletedTodayScope =
      t.status === 'done' &&
      (t.isMyDay ||
        t.dueDate === todayStr ||
        t.startDate === todayStr ||
        Boolean(t.completedAt && t.completedAt.startsWith(todayStr)));

    if (t.status === 'done') {
      if (isCompletedTodayScope) completed.push(t);
      continue;
    }

    const isOverdue = Boolean(t.dueDate && t.dueDate < todayStr);
    if (isOverdue) {
      overdue.push(t);
      continue;
    }

    const isForToday = t.isMyDay || t.dueDate === todayStr || t.startDate === todayStr;

    if (isForToday) {
      if (t.priority === 'urgent' || t.priority === 'high') {
        priorities.push(t);
      } else {
        other.push(t);
      }
      continue;
    }

    const isFuture =
      (t.dueDate && t.dueDate > todayStr) || (t.startDate && t.startDate > todayStr);
    if (isFuture) {
      upcoming.push(t);
    }
  }

  return { overdue, priorities, other, completed, upcoming };
}

export interface TimelineBlock {
  kind: 'task' | 'event';
  source: 'task' | 'local' | 'google';
  id: string;
  title: string;
  dateStr: string;
  startMinutes: number; // minutes from 00:00
  durationMinutes: number;
  color: string;
  done: boolean;
  hasConflict: boolean;
  column: number;
  totalColumns: number;
  actualSeconds: number;
  task?: TaskItem;
  event?: CalendarEvent;
  location?: string;
}

export function timeStrToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTimeStr(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isTaskScheduledForDate(t: TaskItem, dateStr: string, todayStr: string): boolean {
  if (t.deletedAt || !t.startTime) return false;
  if (t.startDate) return t.startDate === dateStr;
  if (t.dueDate) return t.dueDate === dateStr;
  return Boolean(t.isMyDay && dateStr === todayStr);
}

export function doesEventOccurOnDate(ev: CalendarEvent, dateStr: string): boolean {
  if (ev.deletedAt) return false;
  const evDateStr = ev.start.slice(0, 10);
  if (evDateStr === dateStr) return true;
  if (!ev.recurrence || ev.recurrence === 'none' || dateStr < evDateStr) return false;

  const base = parseISO(evDateStr);
  const target = parseISO(dateStr);
  if (ev.recurrence === 'daily') return true;
  if (ev.recurrence === 'weekly') return base.getDay() === target.getDay();
  if (ev.recurrence === 'monthly') return base.getDate() === target.getDate();
  return false;
}

export function buildTimelineForDate(
  tasks: TaskItem[],
  events: CalendarEvent[],
  catMap: Map<string, LifeNode>,
  dateStr: string,
  todayStr: string
): {
  blocks: TimelineBlock[];
  allDayEvents: CalendarEvent[];
  plannedMinutes: number;
  actualSeconds: number;
  conflictCount: number;
} {
  const blocks: TimelineBlock[] = [];
  const allDayEvents: CalendarEvent[] = [];

  for (const t of tasks) {
    if (!isTaskScheduledForDate(t, dateStr, todayStr)) continue;
    blocks.push({
      kind: 'task',
      source: 'task',
      id: t.id,
      title: t.title,
      dateStr,
      startMinutes: timeStrToMinutes(t.startTime!),
      durationMinutes: t.durationMinutes ?? 30,
      color: catMap.get(t.categoryId)?.color ?? '#B85D38',
      done: t.status === 'done',
      hasConflict: false,
      column: 0,
      totalColumns: 1,
      actualSeconds: t.totalTimeSeconds ?? 0,
      task: t,
    });
  }

  for (const ev of events) {
    if (!doesEventOccurOnDate(ev, dateStr)) continue;
    if (ev.allDay) {
      allDayEvents.push(ev);
      continue;
    }
    const s = ev.start.slice(11, 16) || '09:00';
    const e = ev.end.slice(11, 16) || '10:00';
    const startMinutes = timeStrToMinutes(s);
    const endMinutes = timeStrToMinutes(e);
    blocks.push({
      kind: 'event',
      source: ev.source,
      id: ev.id,
      title: ev.title,
      dateStr,
      startMinutes,
      durationMinutes: Math.max(15, endMinutes - startMinutes),
      color:
        (ev.categoryId && catMap.get(ev.categoryId)?.color) ||
        (ev.source === 'google' ? '#43647D' : '#4A7856'),
      done: false,
      hasConflict: false,
      column: 0,
      totalColumns: 1,
      actualSeconds: 0,
      event: ev,
      location: ev.location,
    });
  }

  blocks.sort((a, b) => a.startMinutes - b.startMinutes || b.durationMinutes - a.durationMinutes);

  // Google-Calendar-style overlap detection & side-by-side column assignment
  let conflictCount = 0;
  const clusters: TimelineBlock[][] = [];

  for (const b of blocks) {
    const placedCluster = clusters.find((cluster) =>
      cluster.some((existing) => b.startMinutes < existing.startMinutes + existing.durationMinutes)
    );
    if (placedCluster) {
      placedCluster.push(b);
    } else {
      clusters.push([b]);
    }
  }

  for (const cluster of clusters) {
    if (cluster.length === 1) continue;
    const colEnds: number[] = [];
    for (const item of cluster) {
      item.hasConflict = true;
      conflictCount++;
      let assigned = colEnds.findIndex((endMin) => endMin <= item.startMinutes);
      if (assigned === -1) {
        assigned = colEnds.length;
        colEnds.push(item.startMinutes + item.durationMinutes);
      } else {
        colEnds[assigned] = item.startMinutes + item.durationMinutes;
      }
      item.column = assigned;
    }
    const total = Math.max(1, colEnds.length);
    for (const item of cluster) {
      item.totalColumns = total;
    }
  }

  const plannedMinutes = blocks.reduce((acc, b) => acc + b.durationMinutes, 0);
  const actualSeconds = blocks.reduce((acc, b) => acc + b.actualSeconds, 0);

  return { blocks, allDayEvents, plannedMinutes, actualSeconds, conflictCount };
}
