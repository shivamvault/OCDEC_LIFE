import { useLiveQuery } from 'dexie-react-hooks';
import { format, subDays } from 'date-fns';
import { BarChart3, Clock, Sparkles, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { db } from '../../db/database';
import { calculateProductivityScore, formatDuration } from '../../services/productivity';

type Timeframe = 'daily' | 'weekly' | 'monthly';

export function AnalyticsView() {
  const [timeframe, setTimeframe] = useState<Timeframe>('weekly');

  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const goals = useLiveQuery(() => db.goals.filter((g) => !g.deletedAt).toArray(), []) ?? [];
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const overall = calculateProductivityScore(tasks, habits, goals);

  const daysWindow = timeframe === 'daily' ? 7 : timeframe === 'weekly' ? 14 : 30;
  const activitySeries = Array.from({ length: daysWindow }, (_, idx) => {
    const d = subDays(new Date(), daysWindow - 1 - idx);
    const dStr = format(d, 'yyyy-MM-dd');
    const habitHits = habits.filter((h) => h.completions?.[dStr]).length;
    const tasksDone = tasks.filter((t) => t.completedAt?.startsWith(dStr)).length;
    return {
      label: format(d, 'dd'),
      total: habitHits + tasksDone,
    };
  });

  const maxActivity = Math.max(1, ...activitySeries.map((x) => x.total));

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl text-[#1C1917]">Productivity Analytics</h1>
          <p className="text-xs text-[#8A8279] mt-0.5">
            Category scores, habit consistency, and time-tracking reports
          </p>
        </div>

        <div className="flex bg-[#F3EFE9] p-1 rounded-xl border border-[#E6E0D6]">
          {(['daily', 'weekly', 'monthly'] as Timeframe[]).map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                timeframe === tf ? 'bg-white text-[#1C1917] shadow-2xs' : 'text-[#57534E]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8A8279]">
            <span>Overall Productivity</span>
            <Sparkles className="w-4 h-4 text-[#B85D38]" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-[#1C1917] mt-2">
            {overall.score}
            <span className="text-sm text-[#8A8279] font-normal">/100</span>
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8A8279]">
            <span>Task Completion</span>
            <TrendingUp className="w-4 h-4 text-[#4A7856]" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-[#1C1917] mt-2">
            {overall.taskCompletionRate}%
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8A8279]">
            <span>30d Habit Consistency</span>
            <BarChart3 className="w-4 h-4 text-[#B58333]" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-[#1C1917] mt-2">
            {overall.habitConsistency}%
          </div>
        </div>

        <div className="bg-white border border-[#E6E0D6] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8A8279]">
            <span>Focus Time Logged</span>
            <Clock className="w-4 h-4 text-[#43647D]" />
          </div>
          <div className="font-mono-num text-3xl font-semibold text-[#1C1917] mt-2">
            {formatDuration(overall.totalMinutesTracked * 60)}
          </div>
        </div>
      </div>

      {/* Activity Bar Chart */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#1C1917]">
          Daily Completions (Tasks + Habits, last {daysWindow} days)
        </h2>
        <div className="h-44 flex items-end gap-1.5 pt-4">
          {activitySeries.map((pt, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div
                className="w-full rounded-t-md bg-[#B85D38]/80 hover:bg-[#B85D38] transition-all min-h-[4px]"
                style={{ height: `${Math.round((pt.total / maxActivity) * 100)}%` }}
                title={`${pt.total} completions`}
              />
              <span className="text-[9px] font-mono-num text-[#8A8279]">{pt.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Category-wise Breakdown */}
      <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#1C1917]">Category-Wise Productivity &amp; Time Report</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6E0D6] text-[#8A8279]">
                <th className="py-2 font-medium">Category</th>
                <th className="py-2 font-medium">Score</th>
                <th className="py-2 font-medium">Tasks Done</th>
                <th className="py-2 font-medium">Goal Avg</th>
                <th className="py-2 font-medium text-right">Time Tracked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3EFE9]">
              {categories.map((cat) => {
                const m = calculateProductivityScore(tasks, habits, goals, cat.id);
                const catTasks = tasks.filter((t) => t.categoryId === cat.id);
                const done = catTasks.filter((t) => t.status === 'done').length;
                return (
                  <tr key={cat.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2.5 font-medium text-[#1C1917] flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
                      {cat.title}
                    </td>
                    <td className="py-2.5 font-mono-num">{m.score}%</td>
                    <td className="py-2.5 font-mono-num">
                      {done}/{catTasks.length}
                    </td>
                    <td className="py-2.5 font-mono-num">{m.goalProgressAvg}%</td>
                    <td className="py-2.5 font-mono-num text-right">
                      {formatDuration(m.totalMinutesTracked * 60)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
