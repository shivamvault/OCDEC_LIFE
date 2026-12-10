import { addDays, addMonths, format, isValid, nextDay, type Day } from 'date-fns';
import type { RecurrenceRule, TaskPriority } from '../types/models';

export interface ParsedTaskInput {
  title: string;
  dueDate: string | null;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  priority: TaskPriority | null;
  recurrence: RecurrenceRule | null;
  categoryHint: string | null;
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
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTHS: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

function to24Hour(hourRaw: number, minRaw: number, meridiem?: string): { hour: number; min: number } | null {
  let hour = hourRaw;
  const min = minRaw;
  if (meridiem) {
    const m = meridiem.toLowerCase();
    if (hour < 1 || hour > 12) return null;
    if (m === 'pm' && hour < 12) hour += 12;
    if (m === 'am' && hour === 12) hour = 0;
  }
  if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
  return { hour, min };
}

function formatHHMM(hour: number, min: number): string {
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * Parses natural-language dates, time ranges, durations, urgency flags,
 * recurrence rules, and category hashtags from a quick-add string.
 *
 * Examples:
 * - "Study 5am-6pm tomorrow /h daily"
 * - "Gym 6 am to 7:30 am 15 Dec /m"
 * - "Submit report 2026-12-20 at 14:00 for 45m /v #academics"
 */
export function parseQuickTaskInput(raw: string, referenceDate = new Date()): ParsedTaskInput {
  let text = raw.trim();
  let dueDate: string | null = null;
  let startTime: string | null = null;
  let endTime: string | null = null;
  let durationMinutes: number | null = null;
  let priority: TaskPriority | null = null;
  let recurrence: RecurrenceRule | null = null;
  let categoryHint: string | null = null;

  // 1. Urgency / Priority shortcuts: /u /v /h /m /l or !urgent !high !medium !low
  const prioMatch = text.match(
    /(?:^|\s)(?:!|\/)(urgent|veryhigh|very|high|medium|med|low|u|v|h|m|l)(?=\s|$)/i
  );
  if (prioMatch) {
    const token = prioMatch[1].toLowerCase();
    if (token === 'u' || token === 'urgent' || token === 'v' || token === 'very' || token === 'veryhigh') {
      priority = 'urgent';
    } else if (token === 'h' || token === 'high') {
      priority = 'high';
    } else if (token === 'm' || token === 'med' || token === 'medium') {
      priority = 'medium';
    } else if (token === 'l' || token === 'low') {
      priority = 'low';
    }
    text = text.replace(prioMatch[0], ' ').trim();
  }

  // 2. Category hashtag (#academics, #health, etc.)
  const catMatch = text.match(/(?:^|\s)#([a-z0-9_-]{2,24})(?=\s|$)/i);
  if (catMatch) {
    categoryHint = catMatch[1].toLowerCase();
    text = text.replace(catMatch[0], ' ').trim();
  }

  // 3. Recurrence: daily, every day, weekly, every week, monthly, every month
  const recMatch = text.match(
    /(?:^|\s)(?:\/)?(?:(every\s+day|everyday|daily|each\s+day)|(every\s+week|weekly|each\s+week)|(every\s+month|monthly|each\s+month))(?=\s|$)/i
  );
  if (recMatch) {
    if (recMatch[1]) recurrence = 'daily';
    else if (recMatch[2]) recurrence = 'weekly';
    else if (recMatch[3]) recurrence = 'monthly';
    text = text.replace(recMatch[0], ' ').trim();
  }

  // 4. Time Range: "5 am to 6 pm", "5am-6pm", "from 9:30am to 11am", "14:00-15:30"
  const rangeMatch = text.match(
    /(?:^|\s)(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–|—)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?=\s|$)/i
  );
  if (rangeMatch && (rangeMatch[3] || rangeMatch[6] || (rangeMatch[2] && rangeMatch[5]))) {
    const startMer = rangeMatch[3] || (!rangeMatch[3] && rangeMatch[6] && Number(rangeMatch[1]) <= 12 ? rangeMatch[6] : undefined);
    const startParsed = to24Hour(Number(rangeMatch[1]), Number(rangeMatch[2] ?? '0'), startMer);
    const endParsed = to24Hour(Number(rangeMatch[4]), Number(rangeMatch[5] ?? '0'), rangeMatch[6]);
    if (startParsed && endParsed) {
      startTime = formatHHMM(startParsed.hour, startParsed.min);
      endTime = formatHHMM(endParsed.hour, endParsed.min);
      let diff = endParsed.hour * 60 + endParsed.min - (startParsed.hour * 60 + startParsed.min);
      if (diff <= 0) diff += 24 * 60;
      durationMinutes = diff;
      text = text.replace(rangeMatch[0], ' ').trim();
    }
  }

  // 5. Single Time if no range matched: "5 AM", "at 6pm", "6:30 pm", "at 18:00", "noon", "evening"
  if (!startTime) {
    const timeMatch = text.match(/(?:^|\s)(?:at|by|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s|$)/i);
    if (timeMatch) {
      const parsed = to24Hour(Number(timeMatch[1]), Number(timeMatch[2] ?? '0'), timeMatch[3]);
      if (parsed) {
        startTime = formatHHMM(parsed.hour, parsed.min);
        text = text.replace(timeMatch[0], ' ').trim();
      }
    } else {
      const milMatch = text.match(/(?:^|\s)(?:at|by|@)\s*(\d{1,2}):(\d{2})(?=\s|$)/i);
      if (milMatch) {
        const parsed = to24Hour(Number(milMatch[1]), Number(milMatch[2]));
        if (parsed) {
          startTime = formatHHMM(parsed.hour, parsed.min);
          text = text.replace(milMatch[0], ' ').trim();
        }
      } else {
        const namedTime = text.match(/(?:^|\s)(?:at\s+)?(noon|midnight|morning|afternoon|evening|night)(?=\s|$)/i);
        if (namedTime) {
          const map: Record<string, string> = {
            noon: '12:00',
            midnight: '00:00',
            morning: '09:00',
            afternoon: '14:00',
            evening: '18:00',
            night: '21:00',
          };
          startTime = map[namedTime[1].toLowerCase()] ?? null;
          text = text.replace(namedTime[0], ' ').trim();
        }
      }
    }
  }

  // 6. Explicit Duration: "for 45m", "30min", "1.5h", "2 hours"
  const durMatch = text.match(
    /(?:^|\s)(?:for\s+)?(\d+(?:\.\d+)?)\s*(min|mins|minute|minutes|hr|hrs|hour|hours|m|h)(?=\s|$)/i
  );
  if (durMatch) {
    const val = Number(durMatch[1]);
    const unit = durMatch[2].toLowerCase();
    const mins = unit.startsWith('h') ? Math.round(val * 60) : Math.round(val);
    if (mins > 0 && mins <= 24 * 60) {
      durationMinutes = mins;
      text = text.replace(durMatch[0], ' ').trim();
    }
  }

  // 7. Specific & Relative Dates
  // 7a. ISO YYYY-MM-DD
  const isoMatch = text.match(/(?:^|\s)(?:on|by|for)?\s*(\d{4})-(\d{1,2})-(\d{1,2})(?=\s|$)/i);
  if (isoMatch) {
    const dt = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    if (isValid(dt)) {
      dueDate = format(dt, 'yyyy-MM-dd');
      text = text.replace(isoMatch[0], ' ').trim();
    }
  }

  // 7b. DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  if (!dueDate) {
    const dmyMatch = text.match(/(?:^|\s)(?:on|by|for)?\s*(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?=\s|$)/i);
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = Number(dmyMatch[2]);
      let year = Number(dmyMatch[3]);
      if (year < 100) year += 2000;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const dt = new Date(year, month - 1, day);
        if (isValid(dt) && dt.getMonth() === month - 1) {
          dueDate = format(dt, 'yyyy-MM-dd');
          text = text.replace(dmyMatch[0], ' ').trim();
        }
      }
    }
  }

  // 7c. "15 Dec", "15th Dec 2026", "Dec 15", "December 25th"
  if (!dueDate) {
    const monthNames = Object.keys(MONTHS).join('|');
    const dmText = text.match(
      new RegExp(`(?:^|\\s)(?:on|by|for)?\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})(?:\\s+(\\d{4}))?(?=\\s|$)`, 'i')
    );
    const mdText = !dmText
      ? text.match(
          new RegExp(`(?:^|\\s)(?:on|by|for)?\\s*(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s|$)`, 'i')
        )
      : null;

    if (dmText) {
      const day = Number(dmText[1]);
      const month = MONTHS[dmText[2].toLowerCase()];
      const year = dmText[3] ? Number(dmText[3]) : referenceDate.getFullYear();
      const dt = new Date(year, month, day);
      if (isValid(dt) && dt.getMonth() === month) {
        dueDate = format(dt, 'yyyy-MM-dd');
        text = text.replace(dmText[0], ' ').trim();
      }
    } else if (mdText) {
      const month = MONTHS[mdText[1].toLowerCase()];
      const day = Number(mdText[2]);
      const year = mdText[3] ? Number(mdText[3]) : referenceDate.getFullYear();
      const dt = new Date(year, month, day);
      if (isValid(dt) && dt.getMonth() === month) {
        dueDate = format(dt, 'yyyy-MM-dd');
        text = text.replace(mdText[0], ' ').trim();
      }
    }
  }

  // 7d. Relative offsets: "in 3 days", "in 2 weeks", "+3d"
  if (!dueDate) {
    const relMatch = text.match(/(?:^|\s)(?:in\s+(\d+)\s+(day|days|week|weeks)|(\+(\d+)d))(?=\s|$)/i);
    if (relMatch) {
      const amount = Number(relMatch[1] ?? relMatch[4]);
      const unit = (relMatch[2] ?? 'd').toLowerCase();
      const days = unit.startsWith('w') ? amount * 7 : amount;
      dueDate = format(addDays(referenceDate, days), 'yyyy-MM-dd');
      text = text.replace(relMatch[0], ' ').trim();
    }
  }

  // 7e. Named relative dates: today, tomorrow/tommorow/tmrw/tmr, next week, next month, weekend, weekdays
  if (!dueDate) {
    const todayMatch = text.match(/(?:^|\s)(?:by|on|for)?\s*(today|tod)(?=\s|$)/i);
    if (todayMatch) {
      dueDate = format(referenceDate, 'yyyy-MM-dd');
      text = text.replace(todayMatch[0], ' ').trim();
    } else {
      const tomorrowMatch = text.match(/(?:^|\s)(?:by|on|for)?\s*(tomorrow|tommorow|tomorow|tmrw|tmr)(?=\s|$)/i);
      if (tomorrowMatch) {
        dueDate = format(addDays(referenceDate, 1), 'yyyy-MM-dd');
        text = text.replace(tomorrowMatch[0], ' ').trim();
      } else {
        const nextWeekMatch = text.match(/(?:^|\s)(?:by|on|for)?\s*next\s+week(?=\s|$)/i);
        if (nextWeekMatch) {
          dueDate = format(addDays(referenceDate, 7), 'yyyy-MM-dd');
          text = text.replace(nextWeekMatch[0], ' ').trim();
        } else {
          const nextMonthMatch = text.match(/(?:^|\s)(?:by|on|for)?\s*next\s+month(?=\s|$)/i);
          if (nextMonthMatch) {
            dueDate = format(addMonths(referenceDate, 1), 'yyyy-MM-dd');
            text = text.replace(nextMonthMatch[0], ' ').trim();
          } else {
            const weekendMatch = text.match(/(?:^|\s)(?:by|on|for)?\s*(?:this\s+)?weekend(?=\s|$)/i);
            if (weekendMatch) {
              dueDate = format(nextDay(referenceDate, 6), 'yyyy-MM-dd');
              text = text.replace(weekendMatch[0], ' ').trim();
            } else {
              const dayMatch = text.match(
                /(?:^|\s)(?:by|on|next|this)?\s*(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)(?=\s|$)/i
              );
              if (dayMatch) {
                const targetDay = WEEKDAYS[dayMatch[1].toLowerCase()];
                if (targetDay !== undefined) {
                  dueDate = format(nextDay(referenceDate, targetDay), 'yyyy-MM-dd');
                  text = text.replace(dayMatch[0], ' ').trim();
                }
              }
            }
          }
        }
      }
    }
  }

  // Clean trailing prepositions left over
  const cleanTitle = text.replace(/\s+(?:by|on|at|for|from)$/i, '').replace(/\s{2,}/g, ' ').trim();

  return {
    title: cleanTitle || raw.trim(),
    dueDate,
    startTime,
    endTime,
    durationMinutes,
    priority,
    recurrence,
    categoryHint,
  };
}
