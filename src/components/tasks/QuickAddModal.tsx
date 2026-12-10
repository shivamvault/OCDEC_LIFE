import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { createTask } from '../../db/actions';
import { db } from '../../db/database';
import { parseQuickTaskInput } from '../../services/dateParser';
import { useAppStore } from '../../store/useAppStore';
import type { RecurrenceRule, TaskPriority } from '../../types/models';

export function QuickAddModal() {
  const { quickAddOpen, setQuickAddOpen, showToast } = useAppStore();
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('cat-daily');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [startTime, setStartTime] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [isMyDay, setIsMyDay] = useState(true);

  if (!quickAddOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const parsed = parseQuickTaskInput(title);
    const matchedCategory = parsed.categoryHint
      ? categories.find((c) => c.title.toLowerCase().includes(parsed.categoryHint!))
      : undefined;
    const finalDue = parsed.dueDate ?? (dueDate || null);

    await createTask({
      title: parsed.title,
      description: description.trim(),
      categoryId: matchedCategory?.id ?? categoryId,
      nodeId: matchedCategory?.id ?? categoryId,
      priority: parsed.priority ?? priority,
      startDate: finalDue ?? format(new Date(), 'yyyy-MM-dd'),
      dueDate: finalDue,
      startTime: parsed.startTime ?? (startTime || null),
      durationMinutes: parsed.durationMinutes ?? durationMinutes,
      recurrence: parsed.recurrence ?? recurrence,
      isMyDay,
    });
    setTitle('');
    setDescription('');
    setQuickAddOpen(false);
    showToast('Task added to OCDEC');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-start justify-center pt-20 p-4"
      onClick={() => setQuickAddOpen(false)}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#1C1917]">Quick Add Task</h3>
          <button
            type="button"
            onClick={() => setQuickAddOpen(false)}
            className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          autoFocus
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What needs to be done?"
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E0D6] text-sm font-medium outline-none focus:border-[#B85D38]"
        />

        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional details or context..."
          className="w-full px-3.5 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
        />

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Life Category</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white outline-none"
            >
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Due Date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Start Time (optional)</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Duration</label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white outline-none"
            >
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#57534E] mb-1">Recurrence</label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white outline-none"
            >
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <label className="flex items-center gap-2 text-xs text-[#57534E] cursor-pointer">
            <input
              type="checkbox"
              checked={isMyDay}
              onChange={(e) => setIsMyDay(e.target.checked)}
              className="accent-[#B85D38]"
            />
            Add to My Day
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Task
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
