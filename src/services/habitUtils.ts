import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import type { Habit, HabitScheduleType } from '../types/models';

export type ResolvedHabitDayState =
  | 'completed'
  | 'skipped'
  | 'paused'
  | 'missed'
  | 'unscheduled'
  | 'future'
  | 'pending';

export function getEffectiveScheduleType(habit: Habit): HabitScheduleType {
  if (habit.scheduleType) return habit.scheduleType;
  if (habit.frequency === 'weekly' || (habit.targetPerWeek && habit.targetPerWeek < 7)) {
    return 'times_per_week';
  }
  return 'daily';
}

export function isHabitScheduledOnDate(habit: Habit, dateStr: string): boolean {
  const snapshot = habit.logs?.[dateStr]?.scheduledSnapshot;
  if (typeof snapshot === 'boolean') return snapshot;

  const scheduleType = getEffectiveScheduleType(habit);
  const d = parseISO(dateStr);
  const dayOfWeek = d.getDay(); // 0=Sun .. 6=Sat

  switch (scheduleType) {
    case 'daily':
      return true;
    case 'weekdays':
      return dayOfWeek >= 1 && dayOfWeek <= 5;
    case 'selected_days': {
      const days = habit.scheduledDays ?? [];
      return days.length === 0 ? true : days.includes(dayOfWeek);
    }
    case 'times_per_week':
      // Weekly-frequency habits can be checked off on any day of the week
      return true;
    case 'custom_interval': {
      const interval = Math.max(1, habit.customIntervalDays ?? 2);
      const anchorStr = habit.startDate || habit.createdAt?.slice(0, 10) || dateStr;
      const diff = differenceInCalendarDays(d, parseISO(anchorStr));
      return diff >= 0 && diff % interval === 0;
    }
    default:
      return true;
  }
}

export function getHabitDayState(
  habit: Habit,
  dateStr: string,
  todayStr: string
): ResolvedHabitDayState {
  const log = habit.logs?.[dateStr];
  if (log?.status === 'completed' || Boolean(habit.completions?.[dateStr])) {
    return 'completed';
  }
  if (log?.status === 'skipped') return 'skipped';
  if (log?.status === 'paused' || habit.paused) return 'paused';
  if (dateStr > todayStr) return 'future';
  if (!isHabitScheduledOnDate(habit, dateStr)) return 'unscheduled';
  if (dateStr === todayStr) return 'pending';
  return 'missed';
}

export function getHabitDayValue(habit: Habit, dateStr: string): number {
  const log = habit.logs?.[dateStr];
  if (typeof log?.value === 'number') return log.value;
  if (habit.completions?.[dateStr]) return habit.targetValue ?? 1;
  return 0;
}

/**
 * Calculates current streak based on scheduled days.
 * Skipped, paused, and unscheduled days bridge the streak without breaking or inflating it.
 * For times_per_week habits, counts consecutive weeks meeting targetPerWeek.
 */
export function calculateScheduledHabitStreak(
  habit: Habit,
  referenceDate = new Date()
): { currentStreak: number; unit: 'd' | 'w' } {
  const todayStr = format(referenceDate, 'yyyy-MM-dd');
  const scheduleType = getEffectiveScheduleType(habit);

  if (scheduleType === 'times_per_week') {
    const target = Math.max(1, habit.targetPerWeek || 1);
    let currentWeekStart = startOfWeek(referenceDate, { weekStartsOn: 1 });
    let streak = 0;

    // Check up to 52 weeks back
    for (let w = 0; w < 52; w++) {
      const weekEnd = endOfWeek(currentWeekStart, { weekStartsOn: 1 });
      const days = eachDayOfInterval({ start: currentWeekStart, end: weekEnd });
      let hits = 0;
      let anyPausedOrSkipped = false;
      for (const d of days) {
        const dStr = format(d, 'yyyy-MM-dd');
        if (dStr > todayStr) continue;
        const st = getHabitDayState(habit, dStr, todayStr);
        if (st === 'completed') hits++;
        else if (st === 'paused' || st === 'skipped') anyPausedOrSkipped = true;
      }

      if (hits >= target) {
        streak++;
      } else if (w === 0) {
        // Current week still in progress — don't break prior streak yet
      } else if (anyPausedOrSkipped && hits === 0) {
        // Paused week bridges
      } else {
        break;
      }
      currentWeekStart = subDays(currentWeekStart, 7);
    }
    return { currentStreak: streak, unit: 'w' };
  }

  let streak = 0;
  let cursor = referenceDate;

  // Walk back up to 365 days
  for (let i = 0; i < 365; i++) {
    const dStr = format(cursor, 'yyyy-MM-dd');
    const state = getHabitDayState(habit, dStr, todayStr);

    if (state === 'completed') {
      streak++;
    } else if (state === 'pending' && i === 0) {
      // Today hasn't been checked off yet — bridge to yesterday
    } else if (state === 'skipped' || state === 'paused' || state === 'unscheduled') {
      // Non-missed states preserve streak without incrementing
    } else if (state === 'missed') {
      break;
    }
    cursor = subDays(cursor, 1);
  }

  return { currentStreak: streak, unit: 'd' };
}

/**
 * Calculates completion percentage over a list of dateStrs (e.g. a week or a month).
 * Future dates are never counted as missed. Skipped/paused days are excluded from denominator.
 */
export function calculateHabitPeriodRate(
  habit: Habit,
  dateStrs: string[],
  todayStr: string
): { completed: number; expected: number; pct: number } {
  const scheduleType = getEffectiveScheduleType(habit);
  const pastOrToday = dateStrs.filter((d) => d <= todayStr);

  if (pastOrToday.length === 0) {
    return { completed: 0, expected: 0, pct: 0 };
  }

  let completed = 0;
  let scheduledActiveDays = 0;

  for (const dStr of pastOrToday) {
    const state = getHabitDayState(habit, dStr, todayStr);
    if (state === 'completed') {
      completed++;
      scheduledActiveDays++;
    } else if (state === 'missed' || state === 'pending') {
      scheduledActiveDays++;
    }
  }

  if (scheduleType === 'times_per_week') {
    const target = Math.max(1, habit.targetPerWeek || 1);
    const weeksSpan = Math.max(1, pastOrToday.length / 7);
    const expected = Math.max(1, Math.round(target * weeksSpan));
    const pct = Math.min(100, Math.round((completed / expected) * 100));
    return { completed, expected, pct };
  }

  const pct =
    scheduledActiveDays > 0 ? Math.min(100, Math.round((completed / scheduledActiveDays) * 100)) : 0;
  return { completed, expected: scheduledActiveDays, pct };
}

export interface MonthlyHabitSummary {
  overallPct: number;
  prevMonthPct: number;
  deltaPct: number;
  mostConsistent: { title: string; pct: number } | null;
  leastConsistent: { title: string; pct: number } | null;
  bestStreak: number;
  totalCheckins: number;
}

export function calculateMonthlyHabitSummary(
  habits: Habit[],
  monthDate: Date,
  todayStr: string
): MonthlyHabitSummary {
  const monthDays = eachDayOfInterval({
    start: startOfMonth(monthDate),
    end: endOfMonth(monthDate),
  }).map((d) => format(d, 'yyyy-MM-dd'));

  const prevMonthDate = subMonths(monthDate, 1);
  const prevMonthDays = eachDayOfInterval({
    start: startOfMonth(prevMonthDate),
    end: endOfMonth(prevMonthDate),
  }).map((d) => format(d, 'yyyy-MM-dd'));

  const eligibleHabits = habits.filter((h) => {
    if (!h.archived) return true;
    // Include archived habits only if they have recorded logs in this month
    return monthDays.some((d) => Boolean(h.logs?.[d] || h.completions?.[d]));
  });

  if (eligibleHabits.length === 0) {
    return {
      overallPct: 0,
      prevMonthPct: 0,
      deltaPct: 0,
      mostConsistent: null,
      leastConsistent: null,
      bestStreak: 0,
      totalCheckins: 0,
    };
  }

  let totalCheckins = 0;
  let bestStreak = 0;
  const rates: Array<{ title: string; pct: number }> = [];
  const prevRates: number[] = [];

  for (const h of eligibleHabits) {
    const cur = calculateHabitPeriodRate(h, monthDays, todayStr);
    totalCheckins += cur.completed;
    if (cur.expected > 0 || cur.completed > 0) {
      rates.push({ title: h.title, pct: cur.pct });
    }
    const prev = calculateHabitPeriodRate(h, prevMonthDays, todayStr);
    if (prev.expected > 0 || prev.completed > 0) {
      prevRates.push(prev.pct);
    }
    const st = calculateScheduledHabitStreak(h, parseISO(todayStr));
    if (st.currentStreak > bestStreak) bestStreak = st.currentStreak;
  }

  const overallPct =
    rates.length > 0 ? Math.round(rates.reduce((s, r) => s + r.pct, 0) / rates.length) : 0;
  const prevMonthPct =
    prevRates.length > 0 ? Math.round(prevRates.reduce((s, r) => s + r, 0) / prevRates.length) : 0;
  const sorted = [...rates].sort((a, b) => b.pct - a.pct);

  return {
    overallPct,
    prevMonthPct,
    deltaPct: overallPct - prevMonthPct,
    mostConsistent: sorted[0] ?? null,
    leastConsistent: sorted.length > 1 ? sorted[sorted.length - 1] : null,
    bestStreak,
    totalCheckins,
  };
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatHabitScheduleLabel(habit: Habit): string {
  const st = getEffectiveScheduleType(habit);
  switch (st) {
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays';
    case 'selected_days': {
      const days = (habit.scheduledDays ?? []).slice().sort((a, b) => a - b);
      return days.length > 0 ? days.map((d) => SHORT_DAYS[d]).join(', ') : 'Custom days';
    }
    case 'times_per_week':
      return `${habit.targetPerWeek || 1}x / week`;
    case 'custom_interval':
      return `Every ${habit.customIntervalDays ?? 2}d`;
    default:
      return 'Every day';
  }
}
