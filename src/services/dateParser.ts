import { addDays, format, nextDay, type Day } from 'date-fns';
import type { TaskPriority } from '../types/models';

export interface ParsedTaskInput {
  title: string;
  dueDate: string | null;
  startTime: string | null;
  priority: TaskPriority | null;
}

const WEEKDAYS: Record<string, Day> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

/**
 * Parses basic natural-language dates, times, and priority tags from a quick-add string.
 * Examples:
 * - "Pay utilities bill by Friday 6pm" -> title: "Pay utilities bill", dueDate: next Friday, startTime: "18:00"
 * - "Review budget tomorrow at 9:30am !high" -> title: "Review budget", dueDate: tomorrow, startTime: "09:30", priority: "high"
 */
export function parseQuickTaskInput(raw: string, referenceDate = new Date()): ParsedTaskInput {
  let text = raw.trim();
  let dueDate: string | null = null;
  let startTime: string | null = null;
  let priority: TaskPriority | null = null;

  // Priority tags: !urgent, !high, !medium, !low
  const prioMatch = text.match(/(?:^|\s)!(urgent|high|medium|low)\b/i);
  if (prioMatch) {
    priority = prioMatch[1].toLowerCase() as TaskPriority;
    text = text.replace(prioMatch[0], ' ').trim();
  }

  // Time: "at 6pm", "6:30 pm", "18:00", "by 9am"
  const timeMatch = text.match(/\b(?:at|by)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const min = Number(timeMatch[2] ?? '0');
    const meridiem = timeMatch[3].toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
      startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      text = text.replace(timeMatch[0], '').trim();
    }
  } else {
    const milMatch = text.match(/\b(?:at|by)\s+(\d{1,2}):(\d{2})\b/i);
    if (milMatch) {
      const hour = Number(milMatch[1]);
      const min = Number(milMatch[2]);
      if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
        startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
        text = text.replace(milMatch[0], '').trim();
      }
    }
  }

  // Relative dates: today, tomorrow, next week, weekday names
  const todayMatch = text.match(/\b(?:by|on|for)?\s*\btoday\b/i);
  if (todayMatch) {
    dueDate = format(referenceDate, 'yyyy-MM-dd');
    text = text.replace(todayMatch[0], '').trim();
  } else {
    const tomorrowMatch = text.match(/\b(?:by|on|for)?\s*\btomorrow\b/i);
    if (tomorrowMatch) {
      dueDate = format(addDays(referenceDate, 1), 'yyyy-MM-dd');
      text = text.replace(tomorrowMatch[0], '').trim();
    } else {
      const nextWeekMatch = text.match(/\b(?:by|on|for)?\s*\bnext\s+week\b/i);
      if (nextWeekMatch) {
        dueDate = format(addDays(referenceDate, 7), 'yyyy-MM-dd');
        text = text.replace(nextWeekMatch[0], '').trim();
      } else {
        const dayMatch = text.match(
          /\b(?:by|on|next)?\s*\b(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thur|thu|friday|fri|saturday|sat)\b/i
        );
        if (dayMatch) {
          const targetDay = WEEKDAYS[dayMatch[1].toLowerCase()];
          if (targetDay !== undefined) {
            dueDate = format(nextDay(referenceDate, targetDay), 'yyyy-MM-dd');
            text = text.replace(dayMatch[0], '').trim();
          }
        }
      }
    }
  }

  // Clean trailing prepositions left over
  const cleanTitle = text.replace(/\s+(?:by|on|at|for)$/i, '').replace(/\s{2,}/g, ' ').trim();

  return {
    title: cleanTitle || raw.trim(),
    dueDate,
    startTime,
    priority,
  };
}
