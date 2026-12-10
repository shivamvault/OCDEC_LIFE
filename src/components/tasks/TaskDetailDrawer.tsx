import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckSquare,
  Clock,
  Play,
  Plus,
  Settings,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteTask, logTaskTime, updateTask } from '../../db/actions';
import { db } from '../../db/database';
import { formatDuration } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { RecurrenceRule, TaskPriority, TaskStatus } from '../../types/models';
import { UndoRedoButtons } from '../common/UndoRedoButtons';

export function TaskDetailDrawer() {
  const {
    selectedTaskId,
    openTaskDetail,
    activeTimerTaskId,
    timerStartedAt,
    startTimer,
    stopTimerState,
    showToast,
  } = useAppStore();

  const [newSubtask, setNewSubtask] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const task = useLiveQuery(
    () => (selectedTaskId ? db.tasks.get(selectedTaskId) : undefined),
    [selectedTaskId]
  );

  const [titleDraft, setTitleDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const focusedFieldRef = useRef<'title' | 'description' | 'notes' | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!task) return;
    if (focusedFieldRef.current !== 'title') setTitleDraft(task.title);
    if (focusedFieldRef.current !== 'description') setDescDraft(task.description);
    if (focusedFieldRef.current !== 'notes') setNotesDraft(task.notes);
  }, [task]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [selectedTaskId]);

  const scheduleFieldSave = useCallback(
    (taskId: string, patch: { title?: string; description?: string; notes?: string }) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        updateTask(taskId, patch);
      }, 220);
    },
    []
  );

  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const handleDelete = useCallback(async () => {
    if (!selectedTaskId) return;
    await deleteTask(selectedTaskId);
    openTaskDetail(null);
    showToast('Task deleted');
  }, [selectedTaskId, openTaskDetail, showToast]);

  // Press keyboard Delete key (when not typing in a field) to delete the task
  useEffect(() => {
    if (!selectedTaskId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete') return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      e.preventDefault();
      handleDelete();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTaskId, handleDelete]);

  // Reset settings popover when switching tasks
  useEffect(() => {
    setSettingsOpen(false);
  }, [selectedTaskId]);

  if (!selectedTaskId || !task) return null;

  const isTimingThis = activeTimerTaskId === task.id;

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    await updateTask(task.id, {
      subtasks: [...task.subtasks, { id: crypto.randomUUID(), title: newSubtask.trim(), completed: false }],
    });
    setNewSubtask('');
  };

  const handleToggleSubtask = async (subId: string) => {
    await updateTask(task.id, {
      subtasks: task.subtasks.map((s) => (s.id === subId ? { ...s, completed: !s.completed } : s)),
    });
  };

  const handleStopTimer = async () => {
    if (!timerStartedAt) return;
    const secs = Math.max(1, Math.floor((Date.now() - timerStartedAt) / 1000));
    await logTaskTime(task.id, secs, timerStartedAt);
    stopTimerState();
    showToast(`Logged ${formatDuration(secs)}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[2px] flex justify-end"
      onClick={() => openTaskDetail(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-drawer-in relative w-full max-w-xl bg-white h-full border-l border-[#E6E0D6] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E6E0D6] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <select
              value={task.status}
              onChange={(e) => updateTask(task.id, { status: e.target.value as TaskStatus })}
              className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-medium bg-[#FAF8F5] outline-none"
            >
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="review">Review</option>
              <option value="done">Done</option>
            </select>

            <button
              onClick={() => updateTask(task.id, { isMyDay: !task.isMyDay })}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                task.isMyDay
                  ? 'bg-[#B58333]/15 border-[#B58333]/40 text-[#8B621F]'
                  : 'border-[#E6E0D6] text-[#57534E] hover:bg-[#FAF8F5]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              My Day
            </button>
          </div>

          {/* Upper Right: Undo/Redo + Separate Timer Start/Stop + Settings Gear + Close */}
          <div className="flex items-center gap-2">
            <UndoRedoButtons compact />
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]">
              <span className="text-[11px] font-mono-num text-[#57534E] inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#8A8279]" />
                {formatDuration(task.totalTimeSeconds)}
              </span>
              {isTimingThis ? (
                <button
                  onClick={handleStopTimer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B85D38] text-white text-[11px] font-medium hover:bg-[#9C4C2B] transition-colors"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  onClick={() => startTimer(task.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C1917] text-white text-[11px] font-medium hover:bg-[#322E2A] transition-colors"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  Start
                </button>
              )}
            </div>

            <button
              onClick={() => setSettingsOpen((o) => !o)}
              title="Task settings (Category, Priority, Dates, Recurrence)"
              className={`p-1.5 rounded-lg border transition-colors ${
                settingsOpen
                  ? 'bg-[#1C1917] text-white border-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:bg-[#F5F2EC]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={() => openTaskDetail(null)}
              title="Close"
              className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#F5F2EC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Settings Popover Panel */}
        {settingsOpen && (
          <div className="animate-modal-pop mx-6 mt-4 p-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] shadow-md space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                Task Settings
              </span>
              <button
                onClick={() => setSettingsOpen(false)}
                className="text-[11px] text-[#8A8279] hover:text-[#1C1917]"
              >
                Done
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Category
                </label>
                <select
                  value={task.categoryId}
                  onChange={(e) => updateTask(task.id, { categoryId: e.target.value, nodeId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                >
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
                  value={task.priority}
                  onChange={(e) => updateTask(task.id, { priority: e.target.value as TaskPriority })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={task.startDate ?? ''}
                  onChange={(e) => updateTask(task.id, { startDate: e.target.value || null })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={task.dueDate ?? ''}
                  onChange={(e) => updateTask(task.id, { dueDate: e.target.value || null })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={task.startTime ?? ''}
                  onChange={(e) => updateTask(task.id, { startTime: e.target.value || null })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Duration
                </label>
                <select
                  value={task.durationMinutes ?? 30}
                  onChange={(e) => updateTask(task.id, { durationMinutes: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                >
                  {[15, 30, 45, 60, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-[#8A8279] mb-1">
                  Recurrence
                </label>
                <select
                  value={task.recurrence}
                  onChange={(e) => updateTask(task.id, { recurrence: e.target.value as RecurrenceRule })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs"
                >
                  <option value="none">None</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-2">
            <input
              value={titleDraft}
              onFocus={() => {
                focusedFieldRef.current = 'title';
              }}
              onChange={(e) => {
                const v = e.target.value;
                setTitleDraft(v);
                scheduleFieldSave(task.id, { title: v });
              }}
              onBlur={() => {
                focusedFieldRef.current = null;
                if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
                if (titleDraft !== task.title) updateTask(task.id, { title: titleDraft });
              }}
              className="w-full text-lg font-semibold text-[#1C1917] outline-none border-b border-transparent focus:border-[#E6E0D6] pb-1"
            />
            <textarea
              rows={2}
              value={descDraft}
              onFocus={() => {
                focusedFieldRef.current = 'description';
              }}
              onChange={(e) => {
                const v = e.target.value;
                setDescDraft(v);
                scheduleFieldSave(task.id, { description: v });
              }}
              onBlur={() => {
                focusedFieldRef.current = null;
                if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
                if (descDraft !== task.description) updateTask(task.id, { description: descDraft });
              }}
              placeholder="Add description..."
              className="w-full text-xs text-[#57534E] outline-none resize-none"
            />
          </div>

          {/* Subtasks */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-[#1C1917] flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5 text-[#4A7856]" />
              Subtasks ({task.subtasks.filter((s) => s.completed).length}/{task.subtasks.length})
            </h4>
            <div className="space-y-1">
              {task.subtasks.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-2 p-2 rounded-lg hover:bg-[#FAF8F5] cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={s.completed}
                    onChange={() => handleToggleSubtask(s.id)}
                    className="accent-[#4A7856]"
                  />
                  <span className={s.completed ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'}>
                    {s.title}
                  </span>
                </label>
              ))}
            </div>
            <form onSubmit={handleAddSubtask} className="flex gap-2">
              <input
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                placeholder="Add subtask..."
                className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#F3EFE9] text-[#1C1917] text-xs font-medium hover:bg-[#EAE4DC]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-[#1C1917]">Notes</h4>
            <textarea
              rows={4}
              value={notesDraft}
              onFocus={() => {
                focusedFieldRef.current = 'notes';
              }}
              onChange={(e) => {
                const v = e.target.value;
                setNotesDraft(v);
                scheduleFieldSave(task.id, { notes: v });
              }}
              onBlur={() => {
                focusedFieldRef.current = null;
                if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
                if (notesDraft !== task.notes) updateTask(task.id, { notes: notesDraft });
              }}
              placeholder="Write task notes, links, or markdown..."
              className="w-full p-3 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
          </div>
        </div>

        {/* Footer Shortcut Hint */}
        <div className="px-6 py-2.5 border-t border-[#F3EFE9] bg-[#FAF8F5]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8A8279]">
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E6E0D6] font-mono-num text-[10px] text-[#57534E]">Delete</kbd> delete ·{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E6E0D6] font-mono-num text-[10px] text-[#57534E]">Ctrl+Z</kbd> undo ·{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E6E0D6] font-mono-num text-[10px] text-[#57534E]">Ctrl+Y</kbd> redo
          </span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-[#E6E0D6] font-mono-num text-[10px] text-[#57534E]">Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
