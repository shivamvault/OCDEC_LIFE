import { format } from 'date-fns';
import type { OcdecDatabase } from '../db/database';
import type { CalendarEvent, TaskItem } from '../types/models';

export interface ParsedIcsEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  startIso: string; // local YYYY-MM-DDTHH:mm:ss
  endIso: string; // local YYYY-MM-DDTHH:mm:ss
  dateStr: string; // YYYY-MM-DD
  startTime: string | null; // HH:mm
  durationMinutes: number;
  allDay: boolean;
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDateTime(raw: string): {
  localIso: string;
  dateStr: string;
  timeStr: string | null;
  allDay: boolean;
  ms: number;
} {
  const clean = raw.trim();
  // All-day YYYYMMDD
  if (/^\d{8}$/.test(clean)) {
    const y = clean.slice(0, 4);
    const m = clean.slice(4, 6);
    const d = clean.slice(6, 8);
    const dateStr = `${y}-${m}-${d}`;
    return {
      localIso: `${dateStr}T00:00:00`,
      dateStr,
      timeStr: null,
      allDay: true,
      ms: new Date(`${dateStr}T00:00:00`).getTime(),
    };
  }

  // UTC YYYYMMDDTHHMMSSZ -> convert to local wall-clock time
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, mo, d, h, mi, s] = utcMatch;
    const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)));
    const dateStr = format(dt, 'yyyy-MM-dd');
    const timeStr = format(dt, 'HH:mm');
    return {
      localIso: `${dateStr}T${timeStr}:00`,
      dateStr,
      timeStr,
      allDay: false,
      ms: dt.getTime(),
    };
  }

  // Local YYYYMMDDTHHMMSS
  const localMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localMatch) {
    const [, y, mo, d, h, mi] = localMatch;
    const dateStr = `${y}-${mo}-${d}`;
    const timeStr = `${h}:${mi}`;
    return {
      localIso: `${dateStr}T${timeStr}:00`,
      dateStr,
      timeStr,
      allDay: false,
      ms: new Date(`${dateStr}T${timeStr}:00`).getTime(),
    };
  }

  const fallback = new Date(clean);
  const dateStr = format(fallback, 'yyyy-MM-dd');
  const timeStr = format(fallback, 'HH:mm');
  return {
    localIso: `${dateStr}T${timeStr}:00`,
    dateStr,
    timeStr,
    allDay: false,
    ms: fallback.getTime(),
  };
}

/**
 * Parses RFC 5545 .ics calendar text into normalized local CalendarEvent/Task payloads.
 */
export function parseIcsEvents(icsText: string): ParsedIcsEvent[] {
  // Unfold RFC 5545 continuation lines (CRLF or LF followed by space/tab)
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const results: ParsedIcsEvent[] = [];
  let inEvent = false;
  let props: Record<string, string> = {};

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      props = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      inEvent = false;
      if (props.DTSTART && props.SUMMARY) {
        const start = parseIcsDateTime(props.DTSTART);
        const end = props.DTEND ? parseIcsDateTime(props.DTEND) : start;
        const durationMinutes = Math.max(
          15,
          Math.round((end.ms - start.ms) / 60_000) || 60
        );
        results.push({
          uid: props.UID || `${start.dateStr}-${props.SUMMARY}`,
          summary: unescapeIcsText(props.SUMMARY),
          description: props.DESCRIPTION ? unescapeIcsText(props.DESCRIPTION) : '',
          location: props.LOCATION ? unescapeIcsText(props.LOCATION) : '',
          startIso: start.localIso,
          endIso: end.localIso,
          dateStr: start.dateStr,
          startTime: start.timeStr,
          durationMinutes,
          allDay: start.allDay,
        });
      }
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const rawKey = line.slice(0, colonIdx);
    const key = rawKey.split(';')[0].toUpperCase();
    const val = line.slice(colonIdx + 1);
    props[key] = val;
  }

  return results;
}

/**
 * Idempotently imports parsed .ics events into both CalendarEvents and Tasks.
 * Existing records (including soft-deleted ones) are never overwritten.
 */
export async function importIcsIntoDb(
  database: OcdecDatabase,
  icsText: string,
  options?: {
    categoryId?: string;
    createTasks?: boolean;
    todayStr?: string;
    source?: CalendarEvent['source'];
  }
): Promise<{ eventsAdded: number; tasksAdded: number }> {
  const parsed = parseIcsEvents(icsText);
  const categoryId = options?.categoryId ?? 'cat-academics';
  const createTasks = options?.createTasks ?? true;
  const todayStr = options?.todayStr ?? format(new Date(), 'yyyy-MM-dd');
  const source = options?.source ?? 'google';
  const now = new Date().toISOString();

  let eventsAdded = 0;
  let tasksAdded = 0;

  for (const ev of parsed) {
    const safeUid = ev.uid.replace(/[^a-zA-Z0-9_-]/g, '_');
    const eventId = `ics-ev-${safeUid}`;
    const existingEv = await database.calendarEvents.get(eventId);
    if (!existingEv) {
      const record: CalendarEvent = {
        id: eventId,
        userId: 'shivam-local',
        createdAt: now,
        updatedAt: now,
        version: 1,
        deletedAt: null,
        syncStatus: 'synced',
        title: ev.summary,
        description: ev.description || undefined,
        start: ev.startIso,
        end: ev.endIso,
        allDay: ev.allDay,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        location: ev.location || undefined,
        categoryId,
        source,
      };
      await database.calendarEvents.put(record);
      eventsAdded++;
    }

    if (createTasks) {
      const taskId = `ics-task-${safeUid}`;
      const existingTask = await database.tasks.get(taskId);
      if (!existingTask) {
        const isPast = ev.dateStr < todayStr;
        const task: TaskItem = {
          id: taskId,
          userId: 'shivam-local',
          createdAt: now,
          updatedAt: now,
          version: 1,
          deletedAt: null,
          syncStatus: 'synced',
          title: ev.summary,
          description: [ev.description, ev.location ? `Location: ${ev.location}` : '']
            .filter(Boolean)
            .join(' · '),
          categoryId,
          nodeId: categoryId,
          status: isPast ? 'done' : 'todo',
          priority: 'high',
          startDate: ev.dateStr,
          dueDate: ev.dateStr,
          startTime: ev.startTime,
          durationMinutes: ev.durationMinutes,
          subtasks: [],
          dependencies: [],
          recurrence: 'none',
          notes: ev.description || '',
          attachments: [],
          comments: [],
          timeEntries: [],
          totalTimeSeconds: 0,
          isMyDay: ev.dateStr === todayStr,
          tags: ['exam', 'bca-sem-3'],
          completedAt: isPast ? now : null,
        };
        await database.tasks.put(task);
        tasksAdded++;
      }
    }
  }

  return { eventsAdded, tasksAdded };
}
