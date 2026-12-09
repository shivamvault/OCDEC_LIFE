import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import {
  Award,
  Calendar,
  CheckCircle2,
  Circle,
  Flame,
  Plus,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createGoal,
  createHabit,
  deleteGoal,
  deleteHabit,
  toggleHabitCompletion,
  updateGoal,
} from '../../db/actions';
import { db } from '../../db/database';
import { calculateHabitStreaks } from '../../services/productivity';
import { useAppStore } from '../../store/useAppStore';
import type { Goal } from '../../types/models';

const HABIT_COLORS = ['#4A7856', '#B85D38', '#43647D', '#B58333', '#A94D4D', '#6B5B7B'];

export function GoalsHabitsView() {
  const { showToast } = useAppStore();

  const [activeTab, setActiveTab] = useState<'all' | 'goals' | 'habits'>('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [goalStatusFilter, setGoalStatusFilter] = useState<'all' | Goal['status']>('all');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalCat, setGoalCat] = useState('cat-goals');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});

  const [habitTitle, setHabitTitle] = useState('');
  const [habitCat, setHabitCat] = useState('cat-health');
  const [habitColor, setHabitColor] = useState('#4A7856');
  const [habitTargetPerWeek, setHabitTargetPerWeek] = useState(7);

  const goals = useLiveQuery(() => db.goals.filter((g) => !g.deletedAt).toArray(), []) ?? [];
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const today = useMemo(() => new Date(), []);
  const todayStr = format(today, 'yyyy-MM-dd');

  // Last 7 days for quick rolling check-in strip
  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = subDays(today, 6 - i);
      return {
        dateStr: format(d, 'yyyy-MM-dd'),
        dayLabel: format(d, 'EEEEE'),
        fullLabel: format(d, 'EEE, MMM d'),
      };
    });
  }, [today]);

  // Build 12-week (84 days) heatmap dates
  const heatmapDays = useMemo(() => {
    const list: string[] = [];
    for (let i = 83; i >= 0; i--) {
      list.push(format(subDays(today, i), 'yyyy-MM-dd'));
    }
    return list;
  }, [today]);

  // Overview KPIs
  const kpis = useMemo(() => {
    const activeGoals = goals.filter((g) => g.status === 'active');
    const avgGoalProgress =
      goals.length > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;

    const habitsDoneToday = habits.filter((h) => Boolean(h.completions?.[todayStr])).length;
    const streaks = habits.map((h) => calculateHabitStreaks(h));
    const bestCurrentStreak = streaks.reduce((m, s) => Math.max(m, s.currentStreak), 0);
    const avgConsistency30d =
      streaks.length > 0
        ? Math.round(streaks.reduce((s, x) => s + x.completionRate30d, 0) / streaks.length)
        : 0;

    return {
      activeGoalsCount: activeGoals.length,
      avgGoalProgress,
      habitsDoneToday,
      totalHabits: habits.length,
      bestCurrentStreak,
      avgConsistency30d,
    };
  }, [goals, habits, todayStr]);

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (filterCategory !== 'all' && g.categoryId !== filterCategory) return false;
      if (goalStatusFilter !== 'all' && g.status !== goalStatusFilter) return false;
      return true;
    });
  }, [goals, filterCategory, goalStatusFilter]);

  const filteredHabits = useMemo(() => {
    return habits.filter((h) => filterCategory === 'all' || h.categoryId === filterCategory);
  }, [habits, filterCategory]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await createGoal({
      title: goalTitle.trim(),
      categoryId: goalCat,
      targetDate: goalTargetDate || null,
    });
    setGoalTitle('');
    setGoalTargetDate('');
    showToast('Goal created');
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

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitTitle.trim()) return;
    await createHabit({
      title: habitTitle.trim(),
      categoryId: habitCat,
      color: habitColor,
      targetPerWeek: habitTargetPerWeek,
    });
    setHabitTitle('');
    showToast('Habit added');
  };

  const ringRadius = 20;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (kpis.avgGoalProgress / 100) * ringCirc;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header & View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl text-[#1C1917]">Goals &amp; Habits</h1>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Hierarchical milestones, 7-day check-in strips, streaks, and 12-week consistency heatmaps
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-[#F3EFE9] p-1 rounded-xl border border-[#E6E0D6]">
            {(['all', 'goals', 'habits'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  activeTab === t ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#57534E]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Avg Goal Progress</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.avgGoalProgress}%
            </div>
            <div className="text-[11px] text-[#57534E] mt-0.5">
              {kpis.activeGoalsCount} active goals
            </div>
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
            <div className="text-[11px] text-[#8A8279]">Today&apos;s Habits</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.habitsDoneToday}
              <span className="text-sm text-[#8A8279] font-normal">/{kpis.totalHabits}</span>
            </div>
            <div className="text-[11px] text-[#4A7856] mt-0.5">
              {kpis.totalHabits > 0
                ? `${Math.round((kpis.habitsDoneToday / kpis.totalHabits) * 100)}% complete today`
                : 'No habits yet'}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#4A7856]/12 text-[#4A7856] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">Best Active Streak</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.bestCurrentStreak}d
            </div>
            <div className="text-[11px] text-[#57534E] mt-0.5">Consecutive days</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#B85D38]/12 text-[#B85D38] flex items-center justify-center">
            <Flame className="w-5 h-5" />
          </div>
        </div>

        <div className="card-surface rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#8A8279]">30-Day Consistency</div>
            <div className="font-mono-num text-2xl font-semibold text-[#1C1917] mt-1">
              {kpis.avgConsistency30d}%
            </div>
            <div className="text-[11px] text-[#57534E] mt-0.5">Across all habits</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#B58333]/12 text-[#B58333] flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* GOALS SECTION */}
      {(activeTab === 'all' || activeTab === 'goals') && (
        <section className="card-surface rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
                <Target className="w-4 h-4 text-[#B58333]" />
                Goals &amp; Milestones ({filteredGoals.length})
              </h2>
              <div className="flex gap-1">
                {(['all', 'active', 'completed', 'paused'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setGoalStatusFilter(st)}
                    className={`px-2 py-0.5 rounded-lg text-[11px] capitalize transition-colors ${
                      goalStatusFilter === st
                        ? 'bg-[#1C1917] text-white'
                        : 'bg-[#FAF8F5] text-[#57534E] hover:bg-[#F3EFE9]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreateGoal} className="flex flex-wrap gap-2">
              <input
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="New goal title..."
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
              />
              <select
                value={goalCat}
                onChange={(e) => setGoalCat(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={goalTargetDate}
                onChange={(e) => setGoalTargetDate(e.target.value)}
                title="Target date (optional)"
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Goal
              </button>
            </form>
          </div>

          {filteredGoals.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#8A8279]">
              No goals match your current filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredGoals.map((g) => {
                const cat = catMap.get(g.categoryId);
                const daysLeft = g.targetDate
                  ? differenceInCalendarDays(parseISO(g.targetDate), today)
                  : null;

                return (
                  <div
                    key={g.id}
                    className="card-interactive p-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] space-y-3 flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-1">
                          {cat && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#57534E] bg-white px-2 py-0.5 rounded-full border border-[#E6E0D6]">
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: cat.color }}
                              />
                              {cat.title}
                            </span>
                          )}
                          <select
                            value={g.status}
                            onChange={(e) =>
                              updateGoal(g.id, { status: e.target.value as Goal['status'] })
                            }
                            className={`text-[10px] px-1.5 py-0.5 rounded-full border capitalize outline-none ${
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
                        </div>

                        <h3 className="text-xs font-semibold text-[#1C1917] leading-snug">{g.title}</h3>
                        {g.targetDate && (
                          <p className="text-[10px] font-mono-num text-[#8A8279] mt-1 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {g.targetDate}
                            {daysLeft !== null && (
                              <span
                                className={
                                  daysLeft < 0 ? 'text-[#A94D4D]' : 'text-[#57534E]'
                                }
                              >
                                ({daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`})
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-mono-num font-semibold text-[#4A7856]">
                          {g.progress}%
                        </span>
                        <button
                          onClick={async () => {
                            await deleteGoal(g.id);
                            showToast('Goal deleted');
                          }}
                          title="Delete goal"
                          className="p-1 rounded-lg text-[#8A8279] hover:text-[#A94D4D] hover:bg-white"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="h-1.5 rounded-full bg-[#EAE4DC] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${g.progress}%`,
                          backgroundColor: cat?.color ?? '#4A7856',
                        }}
                      />
                    </div>

                    {g.milestones.length === 0 && (
                      <div className="flex items-center gap-2">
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
                          className="w-full accent-[#4A7856]"
                        />
                      </div>
                    )}

                    <div className="space-y-1 flex-1">
                      {g.milestones.map((m) => (
                        <div
                          key={m.id}
                          className="group/ms flex items-center justify-between gap-2 text-xs py-1"
                        >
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
                          <button
                            onClick={() => handleDeleteMilestone(g.id, m.id)}
                            title="Remove milestone"
                            className="opacity-0 group-hover/ms:opacity-100 text-[#8A8279] hover:text-[#A94D4D] transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-1.5 pt-1">
                      <input
                        value={milestoneInputs[g.id] ?? ''}
                        onChange={(e) =>
                          setMilestoneInputs((p) => ({ ...p, [g.id]: e.target.value }))
                        }
                        onKeyDown={(e) => e.key === 'Enter' && handleAddMilestone(g.id)}
                        placeholder="Add milestone..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-[11px] outline-none focus:border-[#B85D38]"
                      />
                      <button
                        onClick={() => handleAddMilestone(g.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E0D6] text-[11px] font-medium hover:bg-[#F3EFE9]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* HABITS & HEATMAP SECTION */}
      {(activeTab === 'all' || activeTab === 'habits') && (
        <section className="card-surface rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#1C1917] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#B85D38]" />
              Habit Tracker &amp; 12-Week Heatmaps ({filteredHabits.length})
            </h2>

            <form onSubmit={handleCreateHabit} className="flex flex-wrap items-center gap-2">
              <input
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                placeholder="New daily habit..."
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
              />
              <select
                value={habitCat}
                onChange={(e) => setHabitCat(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <select
                value={habitTargetPerWeek}
                onChange={(e) => setHabitTargetPerWeek(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
              >
                {[7, 6, 5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n}x/wk
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1 px-1.5">
                {HABIT_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setHabitColor(c)}
                    className={`w-4 h-4 rounded-full border-2 transition-transform ${
                      habitColor === c ? 'border-[#1C1917] scale-115' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Habit
              </button>
            </form>
          </div>

          {filteredHabits.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#8A8279]">
              No habits in this category yet.
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredHabits.map((h) => {
                const { currentStreak, longestStreak, completionRate30d } = calculateHabitStreaks(h);
                const doneToday = Boolean(h.completions?.[todayStr]);
                const cat = catMap.get(h.categoryId);

                return (
                  <div
                    key={h.id}
                    className="card-interactive p-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E0D6] flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-[230px] flex-1">
                      <div className="flex items-center gap-2.5">
                        <button
                          onClick={() => toggleHabitCompletion(h.id, todayStr)}
                          title="Toggle today"
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-semibold transition-all ${
                            doneToday
                              ? 'text-white border-transparent shadow-xs'
                              : 'bg-white border-[#D2C9BC] hover:border-[#4A7856]'
                          }`}
                          style={{ backgroundColor: doneToday ? h.color : undefined }}
                        >
                          {doneToday ? '✓' : ''}
                        </button>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#1C1917]">{h.title}</span>
                            {cat && (
                              <span className="text-[10px] text-[#8A8279]">· {cat.title}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-[#57534E] mt-0.5">
                            <span className="inline-flex items-center gap-1 text-[#B85D38]">
                              <Flame className="w-3 h-3" />
                              {currentStreak}d
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Award className="w-3 h-3 text-[#B58333]" />
                              Best {longestStreak}d
                            </span>
                            <span>30d: {completionRate30d}%</span>
                            <span>Goal: {h.targetPerWeek}x/wk</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 7-Day Rolling Strip */}
                    <div className="flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-xl border border-[#E6E0D6]">
                      {last7Days.map((d) => {
                        const hit = Boolean(h.completions?.[d.dateStr]);
                        return (
                          <button
                            key={d.dateStr}
                            onClick={() => toggleHabitCompletion(h.id, d.dateStr)}
                            title={d.fullLabel}
                            className="flex flex-col items-center gap-0.5 px-1"
                          >
                            <span className="text-[9px] text-[#8A8279]">{d.dayLabel}</span>
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center text-[10px] font-semibold transition-colors ${
                                hit
                                  ? 'text-white border-transparent'
                                  : 'bg-[#FAF8F5] border-[#E6E0D6] text-transparent hover:border-[#D2C9BC]'
                              }`}
                              style={{ backgroundColor: hit ? h.color : undefined }}
                            >
                              ✓
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 12-week (12 cols x 7 rows) heatmap */}
                    <div className="flex items-center gap-3">
                      <div className="grid grid-flow-col grid-rows-7 gap-1">
                        {heatmapDays.map((dStr) => {
                          const hit = Boolean(h.completions?.[dStr]);
                          return (
                            <button
                              key={dStr}
                              onClick={() => toggleHabitCompletion(h.id, dStr)}
                              title={`${dStr}: ${hit ? 'Completed' : 'Missed'}`}
                              className="w-3 h-3 rounded-[3px] transition-transform hover:scale-125"
                              style={{
                                backgroundColor: hit ? h.color : '#EAE4DC',
                                opacity: hit ? 0.92 : 0.75,
                              }}
                            />
                          );
                        })}
                      </div>

                      <button
                        onClick={async () => {
                          await deleteHabit(h.id);
                          showToast('Habit deleted');
                        }}
                        title="Delete habit"
                        className="p-1.5 rounded-lg text-[#8A8279] hover:text-[#A94D4D] hover:bg-white transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
