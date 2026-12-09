import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { useMemo } from 'react';
import { db } from '../../db/database';
import { MyDayTimeline } from '../myday/MyDayTimeline';

export function CalendarView() {
  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const events = useLiveQuery(() => db.calendarEvents.filter((e) => !e.deletedAt).toArray(), []) ?? [];
  const categories =
    useLiveQuery(
      () => db.lifeNodes.where('kind').equals('category').filter((n) => !n.deletedAt).sortBy('order'),
      []
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  return (
    <div className="h-full flex flex-col bg-[#FAF8F5] px-5 sm:px-7 py-4 overflow-hidden">
      <div className="shrink-0 mb-3 flex items-baseline gap-3">
        <h1 className="font-serif-display text-2xl sm:text-[28px] text-[#1C1917] leading-none tracking-tight">
          Calendar
        </h1>
        <p className="text-[11px] uppercase tracking-widest text-[#8A8279] font-medium">
          Schedule, time-blocking &amp; events
        </p>
      </div>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <MyDayTimeline tasks={tasks} events={events} catMap={catMap} todayStr={todayStr} />
      </div>
    </div>
  );
}
