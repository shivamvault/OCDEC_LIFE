import { db } from '../db/database';

export interface HistoryMutation {
  table:
    | 'lifeNodes'
    | 'lifeEdges'
    | 'tasks'
    | 'goals'
    | 'habits'
    | 'notes'
    | 'files'
    | 'calendarEvents'
    | 'transactions';
  id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  before: any | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  after: any | null;
}

export interface HistoryEntry {
  label: string;
  mutations: HistoryMutation[];
}

const MAX_HISTORY = 40;
const undoStack: HistoryEntry[] = [];
const redoStack: HistoryEntry[] = [];

type Listener = (state: {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}) => void;

const listeners = new Set<Listener>();

function notify() {
  const state = getHistoryState();
  listeners.forEach((fn) => fn(state));
}

export function getHistoryState() {
  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoLabel: undoStack.length > 0 ? undoStack[undoStack.length - 1].label : null,
    redoLabel: redoStack.length > 0 ? redoStack[redoStack.length - 1].label : null,
  };
}

export function subscribeHistory(fn: Listener): () => void {
  listeners.add(fn);
  fn(getHistoryState());
  return () => listeners.delete(fn);
}

export function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  notify();
}

export function pushHistory(entry: HistoryEntry) {
  if (entry.mutations.length === 0) return;
  undoStack.push(entry);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
  notify();
}

async function applyMutations(mutations: HistoryMutation[], direction: 'undo' | 'redo') {
  const tables = Array.from(new Set(mutations.map((m) => db[m.table])));
  await db.transaction('rw', tables, async () => {
    for (const m of mutations) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const table = db[m.table] as any;
      const target = direction === 'undo' ? m.before : m.after;
      if (target) {
        await table.put(target);
      } else {
        await table.delete(m.id);
      }
    }
  });
}

export async function performUndo(): Promise<string | null> {
  const entry = undoStack.pop();
  if (!entry) return null;
  await applyMutations(entry.mutations, 'undo');
  redoStack.push(entry);
  notify();
  return entry.label;
}

export async function performRedo(): Promise<string | null> {
  const entry = redoStack.pop();
  if (!entry) return null;
  await applyMutations(entry.mutations, 'redo');
  undoStack.push(entry);
  notify();
  return entry.label;
}
