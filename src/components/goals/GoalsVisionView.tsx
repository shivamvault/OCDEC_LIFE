import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Compass,
  Image as ImageIcon,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createGoal, deleteGoal, updateGoal } from '../../db/actions';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';
import type { Goal, GoalHorizon } from '../../types/models';
import { IconRenderer } from '../common/IconRenderer';

const HORIZON_LABELS: Record<GoalHorizon, string> = {
  'short-term': 'Short-Term',
  quarter: 'This Quarter',
  year: 'This Year',
  'long-term': 'Long-Term Vision',
};

export function GoalsVisionView() {
  const { showToast, openTaskDetail } = useAppStore();

  const [filterCategory, setFilterCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | Goal['status']>('all');
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});
  const [linkingMilestoneId, setLinkingMilestoneId] = useState<string | null>(null);

  // Modal state for creating or editing a Goal / Vision card
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formMotto, setFormMotto] = useState('');
  const [formCategory, setFormCategory] = useState('cat-goals');
  const [formHorizon, setFormHorizon] = useState<GoalHorizon>('quarter');
  const [formTargetDate, setFormTargetDate] = useState('');
  const [formImage, setFormImage] = useState('');

  const goals = useLiveQuery(() => db.goals.filter((g) => !g.deletedAt).toArray(), []) ?? [];
  const allTasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const taskMap = useMemo(() => new Map(allTasks.map((t) => [t.id, t])), [allTasks]);
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const today = useMemo(() => new Date(), []);

  const kpis = useMemo(() => {
    const active = goals.filter((g) => g.status === 'active').length;
    const completed = goals.filter((g) => g.status === 'completed').length;
    const avgProgress =
      goals.length > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;
    const totalMs = goals.reduce((s, g) => s + g.milestones.length, 0);
    const doneMs = goals.reduce(
      (s, g) => s + g.milestones.filter((m) => m.completed).length,
      0
    );
    return { active, completed, avgProgress, totalMs, doneMs };
  }, [goals]);

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (filterCategory !== 'all' && g.categoryId !== filterCategory) return false;
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      return true;
    });
  }, [goals, filterCategory, statusFilter]);

  const openCreateModal = () => {
    setEditingGoalId(null);
    setFormTitle('');
    setFormDesc('');
    setFormMotto('');
    setFormCategory('cat-goals');
    setFormHorizon('quarter');
    setFormTargetDate('');
    setFormImage('');
    setModalOpen(true);
  };

  const openEditModal = (g: Goal) => {
    setEditingGoalId(g.id);
    setFormTitle(g.title);
    setFormDesc(g.description);
    setFormMotto(g.visionMotto ?? '');
    setFormCategory(g.categoryId);
    setFormHorizon(g.horizon ?? 'quarter');
    setFormTargetDate(g.targetDate ?? '');
    setFormImage(g.visionImage ?? '');
    setModalOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setFormImage(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    if (editingGoalId) {
      await updateGoal(editingGoalId, {
        title: formTitle.trim(),
        description: formDesc.trim(),
        visionMotto: formMotto.trim() || undefined,
        categoryId: formCategory,
        nodeId: formCategory,
        horizon: formHorizon,
        targetDate: formTargetDate || null,
        visionImage: formImage.trim() || undefined,
      });
      showToast('Goal & Vision updated');
    } else {
      await createGoal({
        title: formTitle.trim(),
        description: formDesc.trim(),
        visionMotto: formMotto.trim() || undefined,
        categoryId: formCategory,
        horizon: formHorizon,
        targetDate: formTargetDate || null,
        visionImage: formImage.trim() || undefined,
      });
      showToast('Added to Vision Board');
    }
    setModalOpen(false);
  };

  const handleAddMilestone = async (goalId: string) => {
    const text = milestoneInputs[goalId]?.trim();
    if (!text) return;
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    await updateGoal(goalId, {
      autoProgress: true,
      milestones: [
        ...goal.milestones,
        { id: crypto.randomUUID(), title: text, completed: false, linkedTaskIds: [] },
      ],
    });
    setMilestoneInputs((m) => ({ ...m, [goalId]: '' }));
  };

  const handleToggleMilestone = async (goalId: string, milestoneId: string) => {
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    await updateGoal(goalId, {
      autoProgress: true,
      milestones: goal.milestones.map((m) =>
        m.id === milestoneId ? { ...m, completed: !m.completed } : m
      ),
    });
  };

  const handleDeleteMilestone = async (goalId: string, milestoneId: string) => {
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    await updateGoal(goalId, {
      autoProgress: true,
      milestones: goal.milestones.filter((m) => m.id !== milestoneId),
    });
  };

  const ringRadius = 20;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (kpis.avgProgress / 100) * ringCirc;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl text-[#1C1917]">Vision Board</h1>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Your North Star vision cards paired with actionable milestones and progress tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A] shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New Vision / Goal
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Overall Goal Progress</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.avgProgress}%
            </div>
            <div className="text-[11px] text-[#57534E] mt-0.5">Across {goals.length} goals</div>
          </div>
          <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r={ringRadius} fill="none" stroke="#F3EFE9" strokeWidth="5" />
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="#4A7856"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
              className="transition-all duration-700 ease-out"
            />
          </svg>
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Active Pursuits</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.active}
            </div>
            <div className="text-[11px] text-[#B58333] mt-0.5">In progress</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#B58333]/12 text-[#B58333] flex items-center justify-center">
            <Compass className="w-5 h-5" />
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Milestones Achieved</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.doneMs}
              <span className="text-sm text-[#8A8279] font-normal">/{kpis.totalMs}</span>
            </div>
            <div className="text-[11px] text-[#4A7856] mt-0.5">Checkpoints cleared</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#4A7856]/12 text-[#4A7856] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Goals Completed</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.completed}
            </div>
            <div className="text-[11px] text-[#57534E] mt-0.5">Realized visions</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#B85D38]/12 text-[#B85D38] flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E6E0D6] rounded-2xl p-3">
        <div className="flex gap-1">
          {(['all', 'active', 'completed', 'paused'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-[#1C1917] text-white'
                  : 'text-[#57534E] hover:bg-[#FAF8F5]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      {/* VISION BOARD GRID */}
      {filteredGoals.length === 0 ? (
        <div className="card-surface rounded-2xl p-12 text-center space-y-3">
          <Target className="w-8 h-8 text-[#B58333] mx-auto opacity-80" />
          <p className="text-sm font-medium text-[#1C1917]">No goals or vision cards yet</p>
          <p className="text-xs text-[#8A8279]">
            Create a vision card to pin your North Star, target date, and milestones.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredGoals.map((g) => {
            const cat = catMap.get(g.categoryId);
            const accent = cat?.color ?? '#B58333';
            const daysLeft = g.targetDate
              ? differenceInCalendarDays(parseISO(g.targetDate), today)
              : null;

            return (
              <article
                key={g.id}
                className="card-surface card-interactive rounded-2xl overflow-hidden flex flex-col"
              >
                {/* Vision Cover Banner */}
                <div
                  className="relative h-36 w-full flex items-end p-4 overflow-hidden"
                  style={{
                    backgroundColor: `${accent}14`,
                  }}
                >
                  {g.visionImage ? (
                    <>
                      <img
                        src={g.visionImage}
                        alt={g.title}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />
                    </>
                  ) : (
                    <div
                      className="absolute -right-6 -top-6 w-32 h-32 rounded-full opacity-15"
                      style={{ backgroundColor: accent }}
                    />
                  )}

                  <div className="relative z-10 flex items-center justify-between w-full gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium backdrop-blur-xs ${
                        g.visionImage
                          ? 'bg-white/90 text-[#1C1917]'
                          : 'bg-white border border-[#E6E0D6] text-[#1C1917]'
                      }`}
                    >
                      <IconRenderer
                        name={cat?.icon ?? 'Target'}
                        className="w-3 h-3"
                        style={{ color: accent }}
                      />
                      {cat?.title ?? 'Goal'}
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        g.visionImage
                          ? 'bg-black/50 text-white'
                          : 'bg-white/85 text-[#57534E] border border-[#E6E0D6]'
                      }`}
                    >
                      {HORIZON_LABELS[g.horizon ?? 'quarter']}
                    </span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif-display text-xl text-[#1C1917] leading-snug">
                          {g.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditModal(g)}
                          title="Edit goal & vision"
                          className="p-1.5 rounded-lg text-[#8A8279] hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            await deleteGoal(g.id);
                            showToast('Goal deleted');
                          }}
                          title="Delete goal"
                          className="p-1.5 rounded-lg text-[#8A8279] hover:bg-[#FAF8F5] hover:text-[#A94D4D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {g.visionMotto && (
                      <p className="text-xs italic text-[#57534E] border-l-2 pl-2.5 py-0.5" style={{ borderColor: accent }}>
                        &ldquo;{g.visionMotto}&rdquo;
                      </p>
                    )}

                    {g.description && (
                      <p className="text-xs text-[#57534E] line-clamp-2">{g.description}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <select
                        value={g.status}
                        onChange={(e) =>
                          updateGoal(g.id, { status: e.target.value as Goal['status'] })
                        }
                        className={`text-[10px] px-2 py-0.5 rounded-full border capitalize outline-none ${
                          g.status === 'completed'
                            ? 'bg-[#4A7856]/15 border-[#4A7856]/30 text-[#4A7856]'
                            : g.status === 'paused'
                              ? 'bg-[#EAE4DC] border-[#D2C9BC] text-[#57534E]'
                              : 'bg-[#B58333]/12 border-[#B58333]/30 text-[#8B621F]'
                        }`}
                      >
                        <option value="active">active</option>
                        <option value="completed">completed</option>
                        <option value="paused">paused</option>
                      </select>

                      {g.targetDate && (
                        <span className="text-[10px] font-mono-num text-[#8A8279] inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {g.targetDate}
                          {daysLeft !== null && (
                            <span className={daysLeft < 0 ? 'text-[#A94D4D]' : 'text-[#57534E]'}>
                              ({daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`})
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono-num">
                        <span className="text-[#8A8279]">Progress</span>
                        <span className="font-semibold" style={{ color: accent }}>
                          {g.progress}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#F3EFE9] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${g.progress}%`, backgroundColor: accent }}
                        />
                      </div>
                      {g.milestones.length === 0 && (
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={g.progress}
                          onChange={(e) =>
                            updateGoal(g.id, {
                              progress: Number(e.target.value),
                              autoProgress: false,
                            })
                          }
                          className="w-full accent-[#4A7856] pt-1"
                        />
                      )}
                    </div>
                  </div>

                  {/* Milestones */}
                  <div className="space-y-2 pt-2 border-t border-[#F3EFE9]">
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {g.milestones.map((m) => {
                        const linkedTasks = (m.linkedTaskIds ?? [])
                          .map((id) => taskMap.get(id))
                          .filter((t): t is NonNullable<typeof t> => Boolean(t));
                        const isLinking = linkingMilestoneId === m.id;
                        const candidateTasks = allTasks.filter(
                          (t) =>
                            t.categoryId === g.categoryId &&
                            !(m.linkedTaskIds ?? []).includes(t.id)
                        );

                        return (
                          <div key={m.id} className="space-y-1">
                            <div className="group/ms flex items-center justify-between gap-2 text-xs py-0.5">
                              <button
                                onClick={() => handleToggleMilestone(g.id, m.id)}
                                className="flex items-center gap-2 text-left min-w-0 flex-1"
                              >
                                {m.completed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#4A7856] shrink-0" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-[#8A8279] shrink-0" />
                                )}
                                <span
                                  className={`truncate ${
                                    m.completed ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'
                                  }`}
                                >
                                  {m.title}
                                </span>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                {linkedTasks.length > 0 && (
                                  <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[#FAF8F5] border border-[#E6E0D6] text-[#57534E]">
                                    {linkedTasks.filter((t) => t.status === 'done').length}/
                                    {linkedTasks.length}
                                  </span>
                                )}
                                <button
                                  onClick={() =>
                                    setLinkingMilestoneId(isLinking ? null : m.id)
                                  }
                                  title="Link task to milestone"
                                  className="opacity-0 group-hover/ms:opacity-100 px-1.5 py-0.5 rounded text-[10px] text-[#43647D] hover:bg-[#FAF8F5] transition-opacity"
                                >
                                  +Task
                                </button>
                                <button
                                  onClick={() => handleDeleteMilestone(g.id, m.id)}
                                  title="Remove milestone"
                                  className="opacity-0 group-hover/ms:opacity-100 text-[#8A8279] hover:text-[#A94D4D] transition-opacity"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {linkedTasks.length > 0 && (
                              <div className="pl-5 flex flex-wrap gap-1">
                                {linkedTasks.map((lt) => (
                                  <span
                                    key={lt.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FAF8F5] border border-[#EAE4DC] text-[10px] text-[#57534E]"
                                  >
                                    <button
                                      onClick={() => openTaskDetail(lt.id)}
                                      className={`truncate max-w-[130px] hover:underline ${
                                        lt.status === 'done' ? 'line-through text-[#A8A29E]' : ''
                                      }`}
                                    >
                                      {lt.title}
                                    </button>
                                    <button
                                      onClick={async () => {
                                        const nextIds = (m.linkedTaskIds ?? []).filter(
                                          (id) => id !== lt.id
                                        );
                                        const nextDone =
                                          nextIds.length > 0
                                            ? nextIds.every(
                                                (id) => taskMap.get(id)?.status === 'done'
                                              )
                                            : m.completed;
                                        await updateGoal(g.id, {
                                          autoProgress: true,
                                          milestones: g.milestones.map((item) =>
                                            item.id === m.id
                                              ? {
                                                  ...item,
                                                  linkedTaskIds: nextIds,
                                                  completed: nextDone,
                                                }
                                              : item
                                          ),
                                        });
                                      }}
                                      className="text-[#8A8279] hover:text-[#A94D4D]"
                                      title="Unlink task"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}

                            {isLinking && (
                              <div className="pl-5">
                                <select
                                  value=""
                                  onChange={async (e) => {
                                    const tid = e.target.value;
                                    if (!tid) return;
                                    const nextIds = [...(m.linkedTaskIds ?? []), tid];
                                    const allDone = nextIds.every(
                                      (id) => taskMap.get(id)?.status === 'done'
                                    );
                                    await updateGoal(g.id, {
                                      autoProgress: true,
                                      milestones: g.milestones.map((item) =>
                                        item.id === m.id
                                          ? {
                                              ...item,
                                              linkedTaskIds: nextIds,
                                              completed: allDone,
                                            }
                                          : item
                                      ),
                                    });
                                    setLinkingMilestoneId(null);
                                    showToast('Task linked to milestone');
                                  }}
                                  className="w-full px-2 py-1 rounded-lg border border-[#B85D38] bg-white text-[11px] text-[#1C1917] outline-none"
                                >
                                  <option value="">
                                    {candidateTasks.length > 0
                                      ? 'Select category task to link...'
                                      : 'No unlinked tasks in this category'}
                                  </option>
                                  {candidateTasks.map((ct) => (
                                    <option key={ct.id} value={ct.id}>
                                      {ct.title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        value={milestoneInputs[g.id] ?? ''}
                        onChange={(e) =>
                          setMilestoneInputs((p) => ({ ...p, [g.id]: e.target.value }))
                        }
                        onKeyDown={(e) => e.key === 'Enter' && handleAddMilestone(g.id)}
                        placeholder="Add milestone..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] text-[11px] outline-none focus:border-[#B85D38]"
                      />
                      <button
                        onClick={() => handleAddMilestone(g.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] text-[11px] font-medium hover:bg-[#F3EFE9]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal & Vision Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModal}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                {editingGoalId ? 'Edit Goal & Vision Card' : 'New Goal & Vision Card'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Goal Title</label>
                <input
                  autoFocus
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Launch OCDEC v1, Run Half Marathon..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  North Star Motto (Why it matters)
                </label>
                <input
                  value={formMotto}
                  onChange={(e) => setFormMotto(e.target.value)}
                  placeholder="e.g. Consistency compounds into mastery."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs italic outline-none focus:border-[#B85D38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Key outcomes or success criteria..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Horizon</label>
                  <select
                    value={formHorizon}
                    onChange={(e) => setFormHorizon(e.target.value as GoalHorizon)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    <option value="short-term">Short-Term</option>
                    <option value="quarter">This Quarter</option>
                    <option value="year">This Year</option>
                    <option value="long-term">Long-Term Vision</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Target Date</label>
                  <input
                    type="date"
                    value={formTargetDate}
                    onChange={(e) => setFormTargetDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">
                  Vision Cover Image (URL or Upload)
                </label>
                <div className="flex gap-2">
                  <div className="flex-1 flex items-center px-3 py-1.5 rounded-xl border border-[#E6E0D6]">
                    <ImageIcon className="w-3.5 h-3.5 text-[#8A8279] mr-2 shrink-0" />
                    <input
                      value={formImage}
                      onChange={(e) => setFormImage(e.target.value)}
                      placeholder="https://... or upload an image"
                      className="w-full text-xs outline-none bg-transparent"
                    />
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs font-medium text-[#57534E] hover:bg-[#FAF8F5]">
                    <Upload className="w-3.5 h-3.5" />
                    Upload
                    <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                {editingGoalId ? 'Save Changes' : 'Create Vision Card'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
