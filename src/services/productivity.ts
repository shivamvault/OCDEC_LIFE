import { addDays, addMonths, addWeeks, format, parseISO, subDays } from 'date-fns';
import type { Goal, Habit, RecurrenceRule, TaskItem } from '../types/models';
import {
  calculateHabitPeriodRate,
  calculateScheduledHabitStreak,
  getEffectiveScheduleType,
} from './habitUtils';

export function computeNextRecurrenceDate(currentDateStr: string | null, rule: RecurrenceRule): string | null {
  if (rule === 'none') return null;
  const base = currentDateStr ? parseISO(currentDateStr) : new Date();
  switch (rule) {
    case 'daily':
      return format(addDays(base, 1), 'yyyy-MM-dd');
    case 'weekly':
      return format(addWeeks(base, 1), 'yyyy-MM-dd');
    case 'monthly':
      return format(addMonths(base, 1), 'yyyy-MM-dd');
    default:
      return null;
  }
}

export function calculateHabitStreaks(habit: Habit, referenceDate = new Date()): {
  currentStreak: number;
  longestStreak: number;
  completionRate30d: number;
} {
  const completions = habit.completions ?? {};
  const todayStr = format(referenceDate, 'yyyy-MM-dd');
  const scheduleType = getEffectiveScheduleType(habit);

  const currentStreak =
    scheduleType !== 'daily' || Boolean(habit.logs && Object.keys(habit.logs).length > 0)
      ? calculateScheduledHabitStreak(habit, referenceDate).currentStreak
      : (() => {
          const yesterdayStr = format(subDays(referenceDate, 1), 'yyyy-MM-dd');
          let count = 0;
          let cursor = completions[todayStr]
            ? referenceDate
            : completions[yesterdayStr]
              ? subDays(referenceDate, 1)
              : null;
          if (cursor) {
            while (completions[format(cursor, 'yyyy-MM-dd')]) {
              count++;
              cursor = subDays(cursor, 1);
            }
          }
          return count;
        })();

  // Calculate longest streak across all recorded dates
  const sortedDates = Object.keys(completions)
    .filter((d) => completions[d])
    .sort();

  let longestStreak = 0;
  let run = 0;
  let prevDate: Date | null = null;

  for (const dStr of sortedDates) {
    const d = parseISO(dStr);
    if (prevDate && format(addDays(prevDate, 1), 'yyyy-MM-dd') === dStr) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = d;
  }
  if (currentStreak > longestStreak) longestStreak = currentStreak;

  // 30-day completion rate (schedule & skip aware when custom schedule/logs exist)
  const last30Dates = Array.from({ length: 30 }, (_, i) =>
    format(subDays(referenceDate, 29 - i), 'yyyy-MM-dd')
  );
  const completionRate30d =
    scheduleType !== 'daily' || Boolean(habit.logs && Object.keys(habit.logs).length > 0)
      ? calculateHabitPeriodRate(habit, last30Dates, todayStr).pct
      : Math.round((last30Dates.filter((d) => completions[d]).length / 30) * 100);

  return { currentStreak, longestStreak, completionRate30d };
}

export function calculateProductivityScore(
  tasks: TaskItem[],
  habits: Habit[],
  goals: Goal[],
  categoryId?: string
): {
  score: number;
  taskCompletionRate: number;
  habitConsistency: number;
  goalProgressAvg: number;
  totalMinutesTracked: number;
} {
  const filteredTasks = categoryId
    ? tasks.filter((t) => !t.deletedAt && t.categoryId === categoryId)
    : tasks.filter((t) => !t.deletedAt);

  const filteredHabits = categoryId
    ? habits.filter((h) => !h.deletedAt && !h.archived && h.categoryId === categoryId)
    : habits.filter((h) => !h.deletedAt && !h.archived);

  const filteredGoals = categoryId
    ? goals.filter((g) => !g.deletedAt && g.categoryId === categoryId)
    : goals.filter((g) => !g.deletedAt);

  const doneTasks = filteredTasks.filter((t) => t.status === 'done').length;
  const taskCompletionRate = filteredTasks.length > 0 ? Math.round((doneTasks / filteredTasks.length) * 100) : 100;

  const habitConsistency =
    filteredHabits.length > 0
      ? Math.round(
          filteredHabits.reduce((acc, h) => acc + calculateHabitStreaks(h).completionRate30d, 0) /
            filteredHabits.length
        )
      : 100;

  const goalProgressAvg =
    filteredGoals.length > 0
      ? Math.round(filteredGoals.reduce((acc, g) => acc + g.progress, 0) / filteredGoals.length)
      : 100;

  const totalMinutesTracked = Math.round(
    filteredTasks.reduce((acc, t) => acc + (t.totalTimeSeconds || 0), 0) / 60
  );

  // Weighted composite score
  const weights = {
    tasks: filteredTasks.length > 0 ? 0.45 : 0,
    habits: filteredHabits.length > 0 ? 0.3 : 0,
    goals: filteredGoals.length > 0 ? 0.25 : 0,
  };
  const totalWeight = weights.tasks + weights.habits + weights.goals;

  const score =
    totalWeight === 0
      ? 0
      : Math.round(
          (taskCompletionRate * weights.tasks +
            habitConsistency * weights.habits +
            goalProgressAvg * weights.goals) /
            totalWeight
        );

  return {
    score,
    taskCompletionRate,
    habitConsistency,
    goalProgressAvg,
    totalMinutesTracked,
  };
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}
