import { createSyncMeta, db } from '../db/database';
import { pushHistory, type HistoryMutation } from '../services/historyManager';
import { computeNextRecurrenceDate } from '../services/productivity';
import type {
  CalendarEvent,
  CategoryNote,
  FileReference,
  FinanceTransaction,
  FocusSession,
  Goal,
  Habit,
  HabitDayLog,
  HabitScheduleType,
  HabitType,
  JournalEntry,
  LifeEdge,
  LifeNode,
  LifeNodeShape,
  TaskItem,
  TaskPriority,
  TaskStatus,
  TreeSpecies,
} from '../types/models';

function touch<T extends { version: number; updatedAt: string; syncStatus: string }>(record: T): T {
  return {
    ...record,
    version: (record.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
    syncStatus: 'pending',
  };
}

// --- Life Map Node & Edge Actions ---
export async function createSubcategoryNode(params: {
  parentId: string;
  title: string;
  description?: string;
  icon?: string;
  color: string;
  shape?: LifeNodeShape;
  position: { x: number; y: number };
}): Promise<LifeNode> {
  const node: LifeNode = {
    ...createSyncMeta(),
    parentId: params.parentId,
    kind: 'subcategory',
    title: params.title,
    description: params.description ?? '',
    icon: params.icon ?? 'Folder',
    color: params.color,
    shape: params.shape ?? 'pill',
    position: params.position,
    isExpanded: true,
    order: Date.now(),
  };

  const edge: LifeEdge = {
    ...createSyncMeta(),
    sourceId: params.parentId,
    targetId: node.id,
    isHierarchical: true,
  };

  await db.transaction('rw', [db.lifeNodes, db.lifeEdges], async () => {
    await db.lifeNodes.add(node);
    await db.lifeEdges.add(edge);
  });

  return node;
}

export async function createCategoryNode(params: {
  title: string;
  icon?: string;
  color?: string;
}): Promise<LifeNode> {
  const existingCats = await db.lifeNodes
    .where('kind')
    .equals('category')
    .filter((n) => !n.deletedAt)
    .toArray();
  const root = await db.lifeNodes.get('node-shivam-root');
  const rootPos = root?.position ?? { x: 0, y: 0 };
  const idx = existingCats.length;
  const angle = (idx / Math.max(1, idx + 1)) * Math.PI * 2 - Math.PI / 2;
  const radius = 340;

  const node: LifeNode = {
    ...createSyncMeta(),
    parentId: 'node-shivam-root',
    kind: 'category',
    slug: params.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
    title: params.title.trim(),
    description: '',
    icon: params.icon ?? 'Folder',
    color: params.color ?? '#43647D',
    shape: 'rounded',
    position: {
      x: Math.round(rootPos.x + Math.cos(angle) * radius),
      y: Math.round(rootPos.y + Math.sin(angle) * radius),
    },
    isExpanded: true,
    order: idx,
  };

  const edge: LifeEdge = {
    ...createSyncMeta(),
    sourceId: 'node-shivam-root',
    targetId: node.id,
    isHierarchical: true,
  };

  await db.transaction('rw', [db.lifeNodes, db.lifeEdges], async () => {
    await db.lifeNodes.add(node);
    await db.lifeEdges.add(edge);
  });

  pushHistory({
    label: `Add category "${node.title}"`,
    mutations: [
      { table: 'lifeNodes', id: node.id, before: null, after: node },
      { table: 'lifeEdges', id: edge.id, before: null, after: edge },
    ],
  });

  return node;
}

export async function updateLifeNode(
  nodeId: string,
  updates: Partial<Pick<LifeNode, 'title' | 'description' | 'icon' | 'color' | 'shape' | 'position' | 'isExpanded'>>
): Promise<void> {
  const existing = await db.lifeNodes.get(nodeId);
  if (!existing) return;
  const next = touch({ ...existing, ...updates });
  await db.lifeNodes.put(next);
  pushHistory({
    label: `Update "${existing.title}"`,
    mutations: [{ table: 'lifeNodes', id: nodeId, before: existing, after: next }],
  });
}

export async function bulkUpdateLifeNodePositions(
  updates: Array<{ id: string; position: { x: number; y: number } }>
): Promise<void> {
  const mutations: HistoryMutation[] = [];
  await db.transaction('rw', db.lifeNodes, async () => {
    for (const u of updates) {
      const existing = await db.lifeNodes.get(u.id);
      if (existing) {
        const next = touch({ ...existing, position: u.position });
        await db.lifeNodes.put(next);
        mutations.push({ table: 'lifeNodes', id: u.id, before: existing, after: next });
      }
    }
  });
  pushHistory({ label: 'Tidy Life Map layout', mutations });
}

export async function deleteLifeNodeCascade(nodeId: string): Promise<void> {
  const allNodes = await db.lifeNodes.toArray();
  const toDelete = new Set<string>([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of allNodes) {
      if (n.parentId && toDelete.has(n.parentId) && !toDelete.has(n.id)) {
        toDelete.add(n.id);
        changed = true;
      }
    }
  }

  const now = new Date().toISOString();
  const mutations: HistoryMutation[] = [];
  let rootTitle = 'node';

  await db.transaction('rw', [db.lifeNodes, db.lifeEdges], async () => {
    for (const id of toDelete) {
      const node = await db.lifeNodes.get(id);
      if (node && node.kind !== 'root' && !node.deletedAt) {
        if (id === nodeId) rootTitle = node.title;
        const next = touch({ ...node, deletedAt: now });
        await db.lifeNodes.put(next);
        mutations.push({ table: 'lifeNodes', id, before: node, after: next });
      }
    }
    const edges = await db.lifeEdges.toArray();
    for (const e of edges) {
      if (!e.deletedAt && (toDelete.has(e.sourceId) || toDelete.has(e.targetId))) {
        const next = touch({ ...e, deletedAt: now });
        await db.lifeEdges.put(next);
        mutations.push({ table: 'lifeEdges', id: e.id, before: e, after: next });
      }
    }
  });

  if (mutations.length > 0) {
    pushHistory({
      label: `Delete "${rootTitle}"`,
      mutations,
    });
  }
}

export async function createCustomEdge(
  sourceId: string,
  targetId: string,
  label?: string,
  sourceHandle?: LifeEdge['sourceHandle'],
  targetHandle?: LifeEdge['targetHandle']
): Promise<LifeEdge> {
  const edge: LifeEdge = {
    ...createSyncMeta(),
    sourceId,
    targetId,
    sourceHandle: sourceHandle ?? 'auto',
    targetHandle: targetHandle ?? 'auto',
    label: label ?? 'Related',
    dashed: true,
    isHierarchical: false,
  };
  await db.lifeEdges.add(edge);
  return edge;
}

export async function updateLifeEdge(
  edgeId: string,
  updates: Partial<Pick<LifeEdge, 'label' | 'sourceHandle' | 'targetHandle' | 'dashed' | 'color'>>
): Promise<void> {
  const existing = await db.lifeEdges.get(edgeId);
  if (!existing) return;
  await db.lifeEdges.put(touch({ ...existing, ...updates }));
}

export async function updateEdgeLabel(edgeId: string, label: string): Promise<void> {
  await updateLifeEdge(edgeId, { label });
}

export async function deleteLifeEdge(edgeId: string): Promise<void> {
  const existing = await db.lifeEdges.get(edgeId);
  if (!existing) return;
  await db.lifeEdges.put(touch({ ...existing, deletedAt: new Date().toISOString() }));
}

// --- Task Actions ---
export async function createTask(params: {
  title: string;
  description?: string;
  categoryId: string;
  nodeId?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  startDate?: string | null;
  dueDate?: string | null;
  startTime?: string | null;
  durationMinutes?: number;
  isMyDay?: boolean;
  recurrence?: TaskItem['recurrence'];
  tags?: string[];
}): Promise<TaskItem> {
  const task: TaskItem = {
    ...createSyncMeta(),
    title: params.title,
    description: params.description ?? '',
    categoryId: params.categoryId,
    nodeId: params.nodeId ?? params.categoryId,
    status: params.status ?? 'todo',
    priority: params.priority ?? 'medium',
    startDate: params.startDate ?? null,
    dueDate: params.dueDate ?? null,
    startTime: params.startTime ?? null,
    durationMinutes: params.durationMinutes ?? 30,
    subtasks: [],
    dependencies: [],
    recurrence: params.recurrence ?? 'none',
    notes: '',
    attachments: [],
    comments: [],
    timeEntries: [],
    totalTimeSeconds: 0,
    isMyDay: params.isMyDay ?? false,
    tags: params.tags ?? [],
    completedAt: null,
  };
  await db.tasks.add(task);
  pushHistory({
    label: `Create "${task.title}"`,
    mutations: [{ table: 'tasks', id: task.id, before: null, after: task }],
  });
  return task;
}

export async function updateTask(taskId: string, updates: Partial<TaskItem>): Promise<void> {
  const existing = await db.tasks.get(taskId);
  if (!existing) return;

  const isCompleting = updates.status === 'done' && existing.status !== 'done';
  const nextTask = touch({
    ...existing,
    ...updates,
    completedAt: isCompleting
      ? new Date().toISOString()
      : updates.status && updates.status !== 'done'
        ? null
        : existing.completedAt,
  });

  await db.tasks.put(nextTask);
  const mutations: HistoryMutation[] = [{ table: 'tasks', id: taskId, before: existing, after: nextTask }];

  // Spawn next recurrence instance if completing a recurring task
  if (isCompleting && existing.recurrence !== 'none') {
    const nextDue = computeNextRecurrenceDate(existing.dueDate, existing.recurrence);
    const recurringClone: TaskItem = {
      ...createSyncMeta(),
      title: existing.title,
      description: existing.description,
      categoryId: existing.categoryId,
      nodeId: existing.nodeId,
      status: 'todo',
      priority: existing.priority,
      startDate: nextDue,
      dueDate: nextDue,
      subtasks: existing.subtasks.map((s) => ({ ...s, id: crypto.randomUUID(), completed: false })),
      dependencies: [],
      recurrence: existing.recurrence,
      notes: existing.notes,
      attachments: [],
      comments: [],
      timeEntries: [],
      totalTimeSeconds: 0,
      isMyDay: existing.recurrence === 'daily',
      tags: existing.tags,
      completedAt: null,
    };
    await db.tasks.add(recurringClone);
    mutations.push({ table: 'tasks', id: recurringClone.id, before: null, after: recurringClone });
  }

  if (updates.status !== undefined && updates.status !== existing.status) {
    await syncGoalsForLinkedTask(taskId, db, mutations);
  }

  pushHistory({ label: `Update "${existing.title}"`, mutations });
}

export async function deleteTask(taskId: string): Promise<void> {
  const existing = await db.tasks.get(taskId);
  if (!existing) return;
  const next = touch({ ...existing, deletedAt: new Date().toISOString() });
  await db.tasks.put(next);
  const mutations: HistoryMutation[] = [{ table: 'tasks', id: taskId, before: existing, after: next }];
  await syncGoalsForLinkedTask(taskId, db, mutations);
  pushHistory({
    label: `Delete "${existing.title}"`,
    mutations,
  });
}

/**
 * Recomputes completion and progress for any goal whose milestones link to `taskId`.
 */
export async function syncGoalsForLinkedTask(
  taskId: string,
  database = db,
  mutations?: HistoryMutation[]
): Promise<void> {
  const goals = await database.goals.filter((g) => !g.deletedAt).toArray();
  const affected = goals.filter((g) =>
    g.milestones.some((m) => m.linkedTaskIds?.includes(taskId))
  );
  if (affected.length === 0) return;

  const allTaskIds = Array.from(
    new Set(
      affected.flatMap((g) => g.milestones.flatMap((m) => m.linkedTaskIds ?? []))
    )
  );
  const linkedTasks = await database.tasks.bulkGet(allTaskIds);
  const taskMap = new Map(
    linkedTasks.filter((t): t is TaskItem => Boolean(t && !t.deletedAt)).map((t) => [t.id, t])
  );

  for (const goal of affected) {
    let changed = false;
    const nextMilestones = goal.milestones.map((m) => {
      if (!m.linkedTaskIds?.includes(taskId)) return m;
      const activeIds = m.linkedTaskIds.filter((id) => taskMap.has(id));
      if (activeIds.length === 0) return m;
      const allDone = activeIds.every((id) => taskMap.get(id)?.status === 'done');
      if (allDone !== m.completed) changed = true;
      return { ...m, completed: allDone };
    });

    if (!changed) continue;
    let nextProgress = goal.progress;
    let nextStatus = goal.status;
    if (goal.autoProgress && nextMilestones.length > 0) {
      const doneCount = nextMilestones.filter((m) => m.completed).length;
      nextProgress = Math.round((doneCount / nextMilestones.length) * 100);
      if (nextProgress === 100) nextStatus = 'completed';
      else if (nextStatus === 'completed') nextStatus = 'active';
    }
    const updatedGoal = touch({
      ...goal,
      milestones: nextMilestones,
      progress: nextProgress,
      status: nextStatus,
    });
    await database.goals.put(updatedGoal);
    mutations?.push({ table: 'goals', id: goal.id, before: goal, after: updatedGoal });
  }
}

export async function logTaskTime(taskId: string, durationSeconds: number, startedAtMs: number): Promise<void> {
  const existing = await db.tasks.get(taskId);
  if (!existing || durationSeconds <= 0) return;

  const entry = {
    id: crypto.randomUUID(),
    startedAt: new Date(startedAtMs).toISOString(),
    endedAt: new Date().toISOString(),
    durationSeconds,
  };

  await db.tasks.put(
    touch({
      ...existing,
      timeEntries: [...existing.timeEntries, entry],
      totalTimeSeconds: (existing.totalTimeSeconds ?? 0) + durationSeconds,
    })
  );
}

// --- Goal Actions ---
export async function createGoal(params: {
  categoryId: string;
  nodeId?: string;
  title: string;
  description?: string;
  targetDate?: string | null;
  visionMotto?: string;
  visionImage?: string;
  horizon?: Goal['horizon'];
}): Promise<Goal> {
  const goal: Goal = {
    ...createSyncMeta(),
    categoryId: params.categoryId,
    nodeId: params.nodeId ?? params.categoryId,
    title: params.title,
    description: params.description ?? '',
    targetDate: params.targetDate ?? null,
    progress: 0,
    autoProgress: true,
    milestones: [],
    status: 'active',
    visionMotto: params.visionMotto,
    visionImage: params.visionImage,
    horizon: params.horizon ?? 'quarter',
  };
  await db.goals.add(goal);
  pushHistory({
    label: `Create goal "${goal.title}"`,
    mutations: [{ table: 'goals', id: goal.id, before: null, after: goal }],
  });
  return goal;
}

export async function updateGoal(goalId: string, updates: Partial<Goal>): Promise<void> {
  const existing = await db.goals.get(goalId);
  if (!existing) return;
  const merged = { ...existing, ...updates };
  if (merged.autoProgress && merged.milestones.length > 0) {
    const completedCount = merged.milestones.filter((m) => m.completed).length;
    merged.progress = Math.round((completedCount / merged.milestones.length) * 100);
    if (merged.progress === 100) merged.status = 'completed';
    else if (merged.status === 'completed') merged.status = 'active';
  }
  const next = touch(merged);
  await db.goals.put(next);
  pushHistory({
    label: `Update goal "${existing.title}"`,
    mutations: [{ table: 'goals', id: goalId, before: existing, after: next }],
  });
}

export async function deleteGoal(goalId: string): Promise<void> {
  const existing = await db.goals.get(goalId);
  if (!existing) return;
  const next = touch({ ...existing, deletedAt: new Date().toISOString() });
  await db.goals.put(next);
  pushHistory({
    label: `Delete goal "${existing.title}"`,
    mutations: [{ table: 'goals', id: goalId, before: existing, after: next }],
  });
}

// --- Habit Actions ---
export async function createHabit(params: {
  categoryId: string;
  title: string;
  frequency?: 'daily' | 'weekly';
  targetPerWeek?: number;
  color?: string;
  habitType?: HabitType;
  targetValue?: number;
  unit?: string;
  scheduleType?: HabitScheduleType;
  scheduledDays?: number[];
  customIntervalDays?: number;
  startDate?: string;
}): Promise<Habit> {
  const scheduleType =
    params.scheduleType ??
    (params.frequency === 'weekly' || (params.targetPerWeek && params.targetPerWeek < 7)
      ? 'times_per_week'
      : 'daily');

  const habit: Habit = {
    ...createSyncMeta(),
    categoryId: params.categoryId,
    title: params.title,
    frequency: scheduleType === 'daily' ? 'daily' : 'weekly',
    targetPerWeek: params.targetPerWeek ?? (scheduleType === 'weekdays' ? 5 : 7),
    color: params.color ?? '#4A7856',
    completions: {},
    habitType: params.habitType ?? 'yes_no',
    targetValue: params.targetValue,
    unit: params.unit,
    scheduleType,
    scheduledDays: params.scheduledDays,
    customIntervalDays: params.customIntervalDays,
    startDate: params.startDate ?? new Date().toISOString().slice(0, 10),
    paused: false,
    archived: false,
    logs: {},
  };
  await db.habits.add(habit);
  pushHistory({
    label: `Create habit "${habit.title}"`,
    mutations: [{ table: 'habits', id: habit.id, before: null, after: habit }],
  });
  return habit;
}

export async function updateHabit(
  habitId: string,
  updates: Partial<
    Pick<
      Habit,
      | 'title'
      | 'categoryId'
      | 'frequency'
      | 'targetPerWeek'
      | 'color'
      | 'habitType'
      | 'targetValue'
      | 'unit'
      | 'scheduleType'
      | 'scheduledDays'
      | 'customIntervalDays'
      | 'startDate'
      | 'paused'
      | 'archived'
    >
  >
): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const next = touch({ ...existing, ...updates });
  await db.habits.put(next);
  pushHistory({
    label: `Update habit "${existing.title}"`,
    mutations: [{ table: 'habits', id: habitId, before: existing, after: next }],
  });
}

export async function deleteHabit(habitId: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const next = touch({ ...existing, deletedAt: new Date().toISOString() });
  await db.habits.put(next);
  pushHistory({
    label: `Delete habit "${existing.title}"`,
    mutations: [{ table: 'habits', id: habitId, before: existing, after: next }],
  });
}

export async function toggleHabitCompletion(habitId: string, dateStr: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const completions = { ...(existing.completions ?? {}) };
  const logs = { ...(existing.logs ?? {}) };
  if (completions[dateStr]) {
    delete completions[dateStr];
    delete logs[dateStr];
  } else {
    completions[dateStr] = true;
    logs[dateStr] = {
      status: 'completed',
      value: existing.targetValue,
      scheduledSnapshot: logs[dateStr]?.scheduledSnapshot,
    };
  }
  await db.habits.put(touch({ ...existing, completions, logs }));
}

export async function setHabitDayLog(
  habitId: string,
  dateStr: string,
  log: HabitDayLog | null
): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const completions = { ...(existing.completions ?? {}) };
  const logs = { ...(existing.logs ?? {}) };

  if (!log) {
    delete completions[dateStr];
    delete logs[dateStr];
  } else {
    logs[dateStr] = log;
    if (log.status === 'completed') {
      completions[dateStr] = true;
    } else {
      delete completions[dateStr];
    }
  }
  await db.habits.put(touch({ ...existing, completions, logs }));
}

export async function toggleHabitPause(habitId: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const next = touch({ ...existing, paused: !existing.paused });
  await db.habits.put(next);
  pushHistory({
    label: `${next.paused ? 'Pause' : 'Resume'} habit "${existing.title}"`,
    mutations: [{ table: 'habits', id: habitId, before: existing, after: next }],
  });
}

export async function toggleHabitArchive(habitId: string): Promise<void> {
  const existing = await db.habits.get(habitId);
  if (!existing) return;
  const next = touch({ ...existing, archived: !existing.archived });
  await db.habits.put(next);
  pushHistory({
    label: `${next.archived ? 'Archive' : 'Restore'} habit "${existing.title}"`,
    mutations: [{ table: 'habits', id: habitId, before: existing, after: next }],
  });
}

// --- Note & File & Calendar Actions ---
export async function saveNote(params: {
  id?: string;
  categoryId: string;
  nodeId: string;
  title: string;
  content: string;
  pinned?: boolean;
}): Promise<void> {
  if (params.id) {
    const existing = await db.notes.get(params.id);
    if (existing) {
      await db.notes.put(
        touch({
          ...existing,
          title: params.title,
          content: params.content,
          pinned: params.pinned ?? existing.pinned,
        })
      );
      return;
    }
  }
  const note: CategoryNote = {
    ...createSyncMeta(),
    categoryId: params.categoryId,
    nodeId: params.nodeId,
    title: params.title,
    content: params.content,
    pinned: params.pinned ?? false,
  };
  await db.notes.add(note);
}

export async function addFileReference(params: {
  categoryId: string;
  nodeId: string;
  name: string;
  mimeType: string;
  size: number;
  source: 'local' | 'gdrive';
  urlOrData: string;
  folderPath?: string;
}): Promise<void> {
  const file: FileReference = {
    ...createSyncMeta(),
    ...params,
  };
  await db.files.add(file);
}

export async function createCalendarEvent(params: {
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  recurrence?: CalendarEvent['recurrence'];
  timeZone?: string;
  categoryId?: string;
  description?: string;
  location?: string;
  source?: 'local' | 'google';
}): Promise<CalendarEvent> {
  const evt: CalendarEvent = {
    ...createSyncMeta(),
    title: params.title,
    start: params.start,
    end: params.end,
    allDay: params.allDay ?? false,
    recurrence: params.recurrence ?? 'none',
    timeZone: params.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    categoryId: params.categoryId,
    description: params.description,
    location: params.location,
    source: params.source ?? 'local',
  };
  await db.calendarEvents.add(evt);
  return evt;
}

export async function updateCalendarEvent(
  eventId: string,
  updates: Partial<CalendarEvent>
): Promise<void> {
  const existing = await db.calendarEvents.get(eventId);
  if (!existing) return;
  await db.calendarEvents.put(touch({ ...existing, ...updates }));
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const existing = await db.calendarEvents.get(eventId);
  if (!existing) return;
  await db.calendarEvents.put(touch({ ...existing, deletedAt: new Date().toISOString() }));
}

export async function deleteNote(noteId: string): Promise<void> {
  const existing = await db.notes.get(noteId);
  if (!existing) return;
  await db.notes.put(touch({ ...existing, deletedAt: new Date().toISOString() }));
}

export async function toggleNotePin(noteId: string): Promise<void> {
  const existing = await db.notes.get(noteId);
  if (!existing) return;
  await db.notes.put(touch({ ...existing, pinned: !existing.pinned }));
}

export async function deleteFileReference(fileId: string): Promise<void> {
  const existing = await db.files.get(fileId);
  if (!existing) return;
  await db.files.put(touch({ ...existing, deletedAt: new Date().toISOString() }));
}

export async function createTransaction(params: {
  title: string;
  amount: number;
  type: 'income' | 'expense';
  budgetCategory: string;
  date: string;
  note?: string;
}): Promise<FinanceTransaction> {
  const tx: FinanceTransaction = {
    ...createSyncMeta(),
    ...params,
  };
  await db.transactions.add(tx);
  return tx;
}

export async function deleteTransaction(txId: string): Promise<void> {
  const existing = await db.transactions.get(txId);
  if (!existing) return;
  await db.transactions.put(touch({ ...existing, deletedAt: new Date().toISOString() }));
}

export async function saveJournalEntry(params: {
  date: string;
  mood: 1 | 2 | 3 | 4 | 5;
  energy: 1 | 2 | 3 | 4 | 5;
  highlights: string;
  reflection: string;
}): Promise<void> {
  const existing = await db.journalEntries
    .where('date')
    .equals(params.date)
    .filter((j) => !j.deletedAt)
    .first();

  if (existing) {
    await db.journalEntries.put(touch({ ...existing, ...params }));
    return;
  }

  const entry: JournalEntry = {
    ...createSyncMeta(),
    ...params,
  };
  await db.journalEntries.add(entry);
}

export async function recordFocusSession(params: {
  taskId?: string;
  taskTitle?: string;
  species: TreeSpecies;
  durationMinutes: number;
  completed: boolean;
  dateStr: string;
  startedAtMs: number;
}): Promise<FocusSession> {
  const session: FocusSession = {
    ...createSyncMeta(),
    taskId: params.taskId,
    taskTitle: params.taskTitle,
    species: params.species,
    durationMinutes: params.durationMinutes,
    completed: params.completed,
    dateStr: params.dateStr,
    startedAt: new Date(params.startedAtMs).toISOString(),
    endedAt: new Date().toISOString(),
  };
  await db.focusSessions.add(session);
  return session;
}
