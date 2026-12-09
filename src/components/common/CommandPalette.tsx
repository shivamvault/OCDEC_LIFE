import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Compass,
  Flame,
  PenTool,
  Plus,
  Search,
  Sun,
  Target,
  Timer,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';
import { IconRenderer } from './IconRenderer';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  action: () => void;
}

export function CommandPalette() {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    navigate,
    openTaskDetail,
    setQuickAddOpen,
    setFocusModalOpen,
  } = useAppStore();
  const [query, setQuery] = useState('');

  const nodes = useLiveQuery(() => db.lifeNodes.filter((n) => !n.deletedAt).toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const goals = useLiveQuery(() => db.goals.filter((g) => !g.deletedAt).toArray(), []) ?? [];

  const items = useMemo<CommandItem[]>(() => {
    const closeAndRun = (fn: () => void) => () => {
      setCommandPaletteOpen(false);
      setQuery('');
      fn();
    };

    const actions: CommandItem[] = [
      {
        id: 'act-quick-add',
        group: 'Actions',
        label: 'Quick Add Task',
        sublabel: 'Create a new task anywhere',
        icon: <Plus className="w-4 h-4 text-[#B85D38]" />,
        action: closeAndRun(() => setQuickAddOpen(true)),
      },
      {
        id: 'act-focus',
        group: 'Actions',
        label: 'Open Focus & Pomodoro Timer',
        sublabel: 'Start a 25m deep-work session',
        icon: <Timer className="w-4 h-4 text-[#4A7856]" />,
        action: closeAndRun(() => setFocusModalOpen(true)),
      },
      {
        id: 'act-map',
        group: 'Views',
        label: 'Interactive Life Map',
        icon: <Compass className="w-4 h-4 text-[#1C1917]" />,
        action: closeAndRun(() => navigate('life-map')),
      },
      {
        id: 'act-temp-board',
        group: 'Views',
        label: 'Temporary Brainstorm Board',
        icon: <PenTool className="w-4 h-4 text-[#B85D38]" />,
        action: closeAndRun(() => navigate('scratch-board')),
      },
      {
        id: 'act-myday',
        group: 'Views',
        label: 'My Day (Personal Dashboard)',
        icon: <Sun className="w-4 h-4 text-[#B58333]" />,
        action: closeAndRun(() => navigate('my-day')),
      },
      {
        id: 'act-goals',
        group: 'Views',
        label: 'Vision Board',
        icon: <Target className="w-4 h-4 text-[#B58333]" />,
        action: closeAndRun(() => navigate('goals')),
      },
      {
        id: 'act-habits',
        group: 'Views',
        label: 'Habit Tracker',
        icon: <Flame className="w-4 h-4 text-[#B85D38]" />,
        action: closeAndRun(() => navigate('habits')),
      },
    ];

    const nodeItems: CommandItem[] = nodes
      .filter((n) => n.kind !== 'root')
      .map((n) => ({
        id: `node-${n.id}`,
        group: n.kind === 'category' ? 'Life Categories' : 'Subcategories',
        label: n.title,
        sublabel: n.description || 'Open dashboard',
        icon: <IconRenderer name={n.icon} className="w-4 h-4" style={{ color: n.color }} />,
        action: closeAndRun(() => navigate('category', n.id)),
      }));

    const taskItems: CommandItem[] = tasks.map((t) => ({
      id: `task-${t.id}`,
      group: 'Tasks',
      label: t.title,
      sublabel: `${t.status.replace('_', ' ')} · ${t.priority}`,
      icon: <CheckCircle2 className="w-4 h-4 text-[#4A7856]" />,
      action: closeAndRun(() => openTaskDetail(t.id)),
    }));

    const goalItems: CommandItem[] = goals.map((g) => ({
      id: `goal-${g.id}`,
      group: 'Goals',
      label: g.title,
      sublabel: `${g.progress}% complete`,
      icon: <Target className="w-4 h-4 text-[#B58333]" />,
      action: closeAndRun(() => navigate('goals')),
    }));

    return [...actions, ...nodeItems, ...taskItems, ...goalItems];
  }, [nodes, tasks, goals, navigate, openTaskDetail, setCommandPaletteOpen, setFocusModalOpen, setQuickAddOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          (i.sublabel && i.sublabel.toLowerCase().includes(q)) ||
          i.group.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [items, query]);

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-start justify-center pt-20 p-4"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-xl bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center px-4 py-3 border-b border-[#E6E0D6]">
          <Search className="w-4 h-4 text-[#8A8279] mr-3" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].action();
              }
            }}
            placeholder="Jump to category, task, goal, or run a command..."
            className="flex-1 text-sm bg-transparent outline-none text-[#1C1917] placeholder:text-[#A8A29E]"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[#F3EFE9] text-[#8A8279] font-mono-num">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[#F5F2EC]">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#8A8279]">No matching items.</div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                onClick={item.action}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[#FAF8F5] text-left transition-colors"
              >
                <span className="shrink-0">{item.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#1C1917] truncate">{item.label}</div>
                  {item.sublabel && (
                    <div className="text-[11px] text-[#8A8279] truncate">{item.sublabel}</div>
                  )}
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F3EFE9] text-[#57534E] shrink-0">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
