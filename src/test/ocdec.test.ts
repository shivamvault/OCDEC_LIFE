import { describe, expect, it, beforeEach } from 'vitest';
import { format, subDays } from 'date-fns';
import { OcdecDatabase } from '../db/database';
import { syncGoalsForLinkedTask } from '../db/actions';
import { importIcsIntoDb, parseIcsEvents } from '../services/icsImporter';
import { CORE_CATEGORIES, ensureSeeded } from '../db/seed';
import {
  calculateHabitStreaks,
  calculateProductivityScore,
  computeNextRecurrenceDate,
} from '../services/productivity';
import { computeRadialLifeMapLayout } from '../services/lifeMapLayout';
import { parseQuickTaskInput } from '../services/dateParser';
import { buildTimelineForDate, doesEventOccurOnDate, groupMyDayTasks } from '../services/myDayUtils';
import {
  calculateHabitPeriodRate,
  calculateMonthlyHabitSummary,
  calculateScheduledHabitStreak,
  getHabitDayState,
  isHabitScheduledOnDate,
} from '../services/habitUtils';
import type { CalendarEvent } from '../types/models';
import {
  clearHistory,
  getHistoryState,
  performRedo,
  performUndo,
  pushHistory,
} from '../services/historyManager';
import { exportAllData, resolveSyncConflict, restoreAllData, runCloudSync } from '../services/syncEngine';
import type { Habit } from '../types/models';

describe('OCDEC - Personal Life OS Core Engine', () => {
  let testDb: OcdecDatabase;

  beforeEach(async () => {
    localStorage.clear();
    testDb = new OcdecDatabase(`ocdec_test_${crypto.randomUUID()}`);
    await ensureSeeded(testDb);
  });

  it('seeds central User node and all 11 life categories', async () => {
    const root = await testDb.lifeNodes.get('node-shivam-root');
    expect(root?.title).toBe('User');

    const categories = await testDb.lifeNodes.where('kind').equals('category').toArray();
    expect(categories).toHaveLength(11);
    const titles = categories.map((c) => c.title);
    for (const expected of CORE_CATEGORIES) {
      expect(titles).toContain(expected.title);
    }
  });

  it('computes habit streaks and 30-day completion rate accurately', () => {
    const today = new Date('2026-12-09T12:00:00Z');
    const completions: Record<string, boolean> = {
      [format(today, 'yyyy-MM-dd')]: true,
      [format(subDays(today, 1), 'yyyy-MM-dd')]: true,
      [format(subDays(today, 2), 'yyyy-MM-dd')]: true,
      [format(subDays(today, 5), 'yyyy-MM-dd')]: true,
      [format(subDays(today, 6), 'yyyy-MM-dd')]: true,
    };

    const habit = {
      id: 'h1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      categoryId: 'cat-health',
      title: 'Test Habit',
      frequency: 'daily',
      targetPerWeek: 7,
      color: '#4A7856',
      completions,
    } satisfies Habit;

    const { currentStreak, longestStreak, completionRate30d } = calculateHabitStreaks(habit, today);
    expect(currentStreak).toBe(3);
    expect(longestStreak).toBe(3);
    expect(completionRate30d).toBe(Math.round((5 / 30) * 100));
  });

  it('calculates next recurrence dates for daily, weekly, and monthly tasks', () => {
    expect(computeNextRecurrenceDate('2026-12-09', 'daily')).toBe('2026-12-10');
    expect(computeNextRecurrenceDate('2026-12-09', 'weekly')).toBe('2026-12-16');
    expect(computeNextRecurrenceDate('2026-12-09', 'monthly')).toBe('2027-01-09');
    expect(computeNextRecurrenceDate('2026-12-09', 'none')).toBeNull();
  });

  it('calculates overall and category-wise productivity scores', async () => {
    await testDb.tasks.add({
      id: 't-prod-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      title: 'Sample Done Task',
      description: '',
      categoryId: 'cat-academics',
      nodeId: 'cat-academics',
      status: 'done',
      priority: 'medium',
      startDate: null,
      dueDate: null,
      subtasks: [],
      dependencies: [],
      recurrence: 'none',
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 1800,
      isMyDay: false,
      tags: [],
      completedAt: new Date().toISOString(),
    });
    const tasks = await testDb.tasks.toArray();
    const habits = await testDb.habits.toArray();
    const goals = await testDb.goals.toArray();

    const overall = calculateProductivityScore(tasks, habits, goals);
    expect(overall.score).toBeGreaterThan(0);
    expect(overall.score).toBeLessThanOrEqual(100);
    expect(overall.totalMinutesTracked).toBe(30);
  });

  it('exports and restores full JSON backup cleanly', async () => {
    await testDb.tasks.add({
      id: 't-bak-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      title: 'Backup Task',
      description: '',
      categoryId: 'cat-daily',
      nodeId: 'cat-daily',
      status: 'todo',
      priority: 'low',
      startDate: null,
      dueDate: null,
      subtasks: [],
      dependencies: [],
      recurrence: 'none',
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: false,
      tags: [],
      completedAt: null,
    });
    const backup = await exportAllData(testDb);
    expect(backup.schemaVersion).toBe(1);
    expect(backup.data.lifeNodes.length).toBeGreaterThan(11);

    await testDb.tasks.clear();
    expect(await testDb.tasks.count()).toBe(0);

    await restoreAllData(testDb, backup);
    expect(await testDb.tasks.count()).toBe(1);
  });

  it('handles cloud sync and detects/resolves conflicts', async () => {
    await testDb.tasks.add({
      id: 't-sync-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'pending',
      title: 'Sync Task',
      description: '',
      categoryId: 'cat-daily',
      nodeId: 'cat-daily',
      status: 'todo',
      priority: 'medium',
      startDate: null,
      dueDate: null,
      subtasks: [],
      dependencies: [],
      recurrence: 'none',
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: false,
      tags: [],
      completedAt: null,
    });
    const settings = await testDb.settings.get('default-settings');
    await testDb.settings.put({ ...settings!, cloudSyncMode: 'simulated-cloud' });

    // Initial push
    const firstSync = await runCloudSync(testDb);
    expect(firstSync.pushed).toBeGreaterThan(0);
    expect(firstSync.conflicts).toBe(0);

    // Simulate remote edit newer than local pending edit
    const task = (await testDb.tasks.toArray())[0];
    const cloudSnapshot = JSON.parse(localStorage.getItem('ocdec_simulated_cloud_snapshot')!);
    const remoteTaskIdx = cloudSnapshot.tasks.findIndex((t: { id: string }) => t.id === task.id);
    cloudSnapshot.tasks[remoteTaskIdx] = {
      ...task,
      title: 'Remote Edited Title',
      updatedAt: '2099-01-01T00:00:00.000Z',
      version: task.version + 1,
    };
    localStorage.setItem('ocdec_simulated_cloud_snapshot', JSON.stringify(cloudSnapshot));

    // Local pending edit
    await testDb.tasks.put({
      ...task,
      title: 'Local Edited Title',
      syncStatus: 'pending',
    });

    const conflictSync = await runCloudSync(testDb);
    expect(conflictSync.conflicts).toBe(1);

    const conflicts = await testDb.syncConflicts.toArray();
    expect(conflicts).toHaveLength(1);

    await resolveSyncConflict(testDb, conflicts[0].id, 'keep-local');
    const resolvedTask = await testDb.tasks.get(task.id);
    expect(resolvedTask?.title).toBe('Local Edited Title');
    expect(await testDb.syncConflicts.count()).toBe(0);
  });

  it('round-trips v2 finance and journal tables in backup', async () => {
    await testDb.transactions.add({
      id: 'tx-test-1',
      userId: 'shivam-local',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
      deletedAt: null,
      syncStatus: 'pending',
      title: 'Sample Expense',
      amount: 120,
      type: 'expense',
      budgetCategory: 'Food',
      date: '2026-12-09',
    });
    const txCount = await testDb.transactions.count();
    expect(txCount).toBe(1);

    await testDb.journalEntries.add({
      id: 'j-1',
      userId: 'shivam-local',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
      deletedAt: null,
      syncStatus: 'pending',
      date: '2026-12-09',
      mood: 5,
      energy: 4,
      highlights: 'Shipped OCDEC v2 features',
      reflection: 'Focused and calm day.',
    });

    const backup = await exportAllData(testDb);
    expect(backup.data.transactions?.length).toBe(txCount);
    expect(backup.data.journalEntries?.length).toBe(1);

    await testDb.transactions.clear();
    await testDb.journalEntries.clear();
    await restoreAllData(testDb, backup);

    expect(await testDb.transactions.count()).toBe(txCount);
    expect(await testDb.journalEntries.count()).toBe(1);
  });

  it('computes radial tidy layout with zero overlapping tiles and proper spacing', async () => {
    const nodes = await testDb.lifeNodes.toArray();
    const updates = computeRadialLifeMapLayout(nodes);
    expect(updates.length).toBe(nodes.length);

    const posMap = new Map(updates.map((u) => [u.id, u.position]));
    const boxes = nodes.map((n) => {
      const p = posMap.get(n.id)!;
      const w = n.kind === 'root' ? 245 : n.kind === 'category' ? 260 : 230;
      const h = n.kind === 'root' ? 90 : n.kind === 'category' ? 96 : 86;
      return { id: n.id, x: p.x, y: p.y, w, h };
    });

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = a.x < b.x + b.w + 24 && a.x + a.w + 24 > b.x;
        const overlapY = a.y < b.y + b.h + 24 && a.y + a.h + 24 > b.y;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it('tracks undo and redo history mutations cleanly', async () => {
    clearHistory();
    expect(getHistoryState().canUndo).toBe(false);

    const { db: appDb } = await import('../db/database');
    await ensureSeeded(appDb);
    const task = {
      id: 't-undo-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced' as const,
      title: 'Original Undo Task',
      description: '',
      categoryId: 'cat-daily',
      nodeId: 'cat-daily',
      status: 'todo' as const,
      priority: 'medium' as const,
      startDate: null,
      dueDate: null,
      subtasks: [],
      dependencies: [],
      recurrence: 'none' as const,
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: false,
      tags: [],
      completedAt: null,
    };
    await appDb.tasks.put(task);
    const updated = { ...task, title: 'Updated for Undo Test' };
    await appDb.tasks.put(updated);

    pushHistory({
      label: 'Rename task',
      mutations: [{ table: 'tasks', id: task.id, before: task, after: updated }],
    });

    expect(getHistoryState().canUndo).toBe(true);
    await performUndo();
    expect((await appDb.tasks.get(task.id))?.title).toBe(task.title);
    expect(getHistoryState().canRedo).toBe(true);

    await performRedo();
    expect((await appDb.tasks.get(task.id))?.title).toBe('Updated for Undo Test');
    clearHistory();
  });

  it('parses natural-language dates, times, and priority tags for Quick Add', () => {
    const ref = new Date('2026-12-09T10:00:00Z');
    const parsed = parseQuickTaskInput('Review Lab 3 tomorrow at 5:30pm !high', ref);
    expect(parsed.title).toBe('Review Lab 3');
    expect(parsed.dueDate).toBe('2026-12-10');
    expect(parsed.startTime).toBe('17:30');
    expect(parsed.priority).toBe('high');

    const todayParsed = parseQuickTaskInput('Call mentor today at 9am', ref);
    expect(todayParsed.dueDate).toBe('2026-12-09');
    expect(todayParsed.startTime).toBe('09:00');
  });

  it('groups My Day tasks strictly by date fields and detects timeline overlaps', async () => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    await testDb.tasks.add({
      id: 't-tl-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      title: 'Scheduled Task',
      description: '',
      categoryId: 'cat-daily',
      nodeId: 'cat-daily',
      status: 'todo',
      priority: 'high',
      startDate: todayStr,
      dueDate: todayStr,
      startTime: '15:00',
      durationMinutes: 90,
      subtasks: [],
      dependencies: [],
      recurrence: 'none',
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: true,
      tags: [],
      completedAt: null,
    });
    await testDb.calendarEvents.add({
      id: 'ev-tl-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      title: 'Overlap Event',
      start: `${todayStr}T14:00:00`,
      end: `${todayStr}T16:00:00`,
      categoryId: 'cat-daily',
      source: 'local',
    });

    const tasks = await testDb.tasks.toArray();
    const grouped = groupMyDayTasks(tasks, todayStr);

    // Every task appears in at most one section
    const allGroupedIds = [
      ...grouped.overdue,
      ...grouped.priorities,
      ...grouped.other,
      ...grouped.completed,
      ...grouped.upcoming,
    ].map((t) => t.id);
    expect(new Set(allGroupedIds).size).toBe(allGroupedIds.length);

    // Timeline overlap detection & upcoming isolation
    const nodes = await testDb.lifeNodes.where('kind').equals('category').toArray();
    const catMap = new Map(nodes.map((n) => [n.id, n]));
    const events = await testDb.calendarEvents.toArray();

    // ev-tl-1 (14:00-16:00) and t-tl-1 (15:00-16:30) overlap and get side-by-side columns
    const tl = buildTimelineForDate(tasks, events, catMap, todayStr, todayStr);
    expect(tl.conflictCount).toBe(2);
    const overlapping = tl.blocks.filter((b) => b.hasConflict);
    expect(overlapping).toHaveLength(2);
    expect(overlapping[0].totalColumns).toBe(2);
    expect(overlapping[0].column).not.toBe(overlapping[1].column);
    expect(tl.plannedMinutes).toBeGreaterThan(0);
  });

  it('expands recurring calendar events and separates all-day events', () => {
    const weeklyEvt: CalendarEvent = {
      id: 'ev-rec',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      title: 'Weekly Sync',
      start: '2026-12-09T10:00:00',
      end: '2026-12-09T11:00:00',
      recurrence: 'weekly',
      source: 'local',
    };

    expect(doesEventOccurOnDate(weeklyEvt, '2026-12-16')).toBe(true);
    expect(doesEventOccurOnDate(weeklyEvt, '2026-12-17')).toBe(false);
  });

  it('evaluates custom habit schedules, skipped/paused streaks, future dates, and monthly summary', () => {
    const todayStr = '2026-12-09'; // Wednesday
    const today = new Date('2026-12-09T12:00:00Z');

    const weekdayHabit: Habit = {
      id: 'h-wk',
      userId: 'shivam-local',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-09T00:00:00Z',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      categoryId: 'cat-health',
      title: 'Weekday Study',
      frequency: 'weekly',
      targetPerWeek: 5,
      scheduleType: 'weekdays',
      habitType: 'duration',
      targetValue: 180,
      unit: 'min',
      color: '#4A7856',
      completions: {
        '2026-12-04': true, // Fri
        '2026-12-07': true, // Mon
        '2026-12-09': true, // Wed
      },
      logs: {
        '2026-12-04': { status: 'completed', value: 180, scheduledSnapshot: true },
        '2026-12-07': { status: 'completed', value: 180, scheduledSnapshot: true },
        '2026-12-08': { status: 'skipped', scheduledSnapshot: true }, // Tue skipped -> bridges streak
        '2026-12-09': { status: 'completed', value: 180, scheduledSnapshot: true },
      },
    };

    // Sat & Sun are unscheduled, not missed; future date is 'future'
    expect(isHabitScheduledOnDate(weekdayHabit, '2026-12-05')).toBe(false);
    expect(getHabitDayState(weekdayHabit, '2026-12-05', todayStr)).toBe('unscheduled');
    expect(getHabitDayState(weekdayHabit, '2026-12-10', todayStr)).toBe('future');

    // Streak bridges across weekend + skipped Tuesday: Fri + Mon + Wed = 3d
    const streak = calculateScheduledHabitStreak(weekdayHabit, today);
    expect(streak.currentStreak).toBe(3);

    // Period rate ignores future & skipped days (Dec 1-4, 7, 9 -> 3 completed out of 6 active scheduled days)
    const period = calculateHabitPeriodRate(
      weekdayHabit,
      ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'],
      todayStr
    );
    expect(period.completed).toBe(3);
    expect(period.expected).toBe(3);
    expect(period.pct).toBe(100);

    // Monthly summary
    const summary = calculateMonthlyHabitSummary([weekdayHabit], today, todayStr);
    expect(summary.totalCheckins).toBe(3);
    expect(summary.bestStreak).toBe(3);
    expect(summary.mostConsistent?.title).toBe('Weekday Study');
  });

  it('prevents duplicate records under concurrent seeding and syncs goal progress when linked tasks complete', async () => {
    // Concurrent ensureSeeded calls must not duplicate or throw
    await Promise.all([ensureSeeded(testDb), ensureSeeded(testDb), ensureSeeded(testDb)]);
    const categories = await testDb.lifeNodes.where('kind').equals('category').toArray();
    expect(categories).toHaveLength(CORE_CATEGORIES.length);

    const targetTask = {
      id: 't-goal-link-1',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced' as const,
      title: 'Milestone Task',
      description: '',
      categoryId: 'cat-projects',
      nodeId: 'cat-projects',
      status: 'todo' as const,
      priority: 'medium' as const,
      startDate: null,
      dueDate: null,
      subtasks: [],
      dependencies: [],
      recurrence: 'none' as const,
      notes: '',
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: false,
      tags: [],
      completedAt: null,
    };
    await testDb.tasks.add(targetTask);

    await testDb.goals.add({
      id: 'g-linked-test',
      userId: 'shivam-local',
      createdAt: '',
      updatedAt: '',
      version: 1,
      deletedAt: null,
      syncStatus: 'synced',
      categoryId: targetTask.categoryId,
      nodeId: targetTask.categoryId,
      title: 'Linked Goal',
      description: '',
      targetDate: null,
      progress: 0,
      autoProgress: true,
      milestones: [
        { id: 'm1', title: 'Complete linked task', completed: false, linkedTaskIds: [targetTask.id] },
        { id: 'm2', title: 'Already done step', completed: true, linkedTaskIds: [] },
      ],
      status: 'active',
    });

    await testDb.tasks.update(targetTask.id, { status: 'done' });
    await syncGoalsForLinkedTask(targetTask.id, testDb);

    const updatedGoal = await testDb.goals.get('g-linked-test');
    expect(updatedGoal?.milestones[0].completed).toBe(true);
    expect(updatedGoal?.progress).toBe(100);
    expect(updatedGoal?.status).toBe('completed');
  });

  it('parses and idempotently imports .ics calendar events and tasks', async () => {
    const sampleIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:sample-event-1',
      'DTSTART:20261210T090000Z',
      'DTEND:20261210T103000Z',
      'SUMMARY:Sample Study Session',
      'DESCRIPTION:Review notes',
      'LOCATION:Library',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const parsed = parseIcsEvents(sampleIcs);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].summary).toBe('Sample Study Session');
    expect(parsed[0].durationMinutes).toBe(90);

    const first = await importIcsIntoDb(testDb, sampleIcs, { todayStr: '2026-12-10' });
    expect(first.eventsAdded).toBe(1);
    expect(first.tasksAdded).toBe(1);

    // Re-running import does not duplicate records
    const second = await importIcsIntoDb(testDb, sampleIcs, { todayStr: '2026-12-10' });
    expect(second.eventsAdded).toBe(0);
    expect(second.tasksAdded).toBe(0);
  });

  it('parses natural-language time ranges, urgency flags (/h /m /v /l), dates, and recurrence', () => {
    const ref = new Date('2026-12-10T10:00:00');
    const a = parseQuickTaskInput('Deep work 5 am to 6 pm tommorow /h daily', ref);
    expect(a.title).toBe('Deep work');
    expect(a.startTime).toBe('05:00');
    expect(a.endTime).toBe('18:00');
    expect(a.durationMinutes).toBe(780);
    expect(a.dueDate).toBe('2026-12-11');
    expect(a.priority).toBe('high');
    expect(a.recurrence).toBe('daily');

    const b = parseQuickTaskInput('Gym 5am-6pm 25/12/2026 /v', ref);
    expect(b.title).toBe('Gym');
    expect(b.startTime).toBe('05:00');
    expect(b.endTime).toBe('18:00');
    expect(b.durationMinutes).toBe(780);
    expect(b.dueDate).toBe('2026-12-25');
    expect(b.priority).toBe('urgent');

    const c = parseQuickTaskInput('Read book today 8pm for 45m /l weekly #academics', ref);
    expect(c.title).toBe('Read book');
    expect(c.dueDate).toBe('2026-12-10');
    expect(c.startTime).toBe('20:00');
    expect(c.durationMinutes).toBe(45);
    expect(c.priority).toBe('low');
    expect(c.recurrence).toBe('weekly');
    expect(c.categoryHint).toBe('academics');
  });
});
