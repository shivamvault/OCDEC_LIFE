import { Redo2, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getHistoryState,
  performRedo,
  performUndo,
  subscribeHistory,
} from '../../services/historyManager';
import { useAppStore } from '../../store/useAppStore';

export function UndoRedoButtons({ compact = false }: { compact?: boolean }) {
  const { showToast } = useAppStore();
  const [history, setHistory] = useState(getHistoryState);

  useEffect(() => {
    const unsubscribe = subscribeHistory(setHistory);
    return unsubscribe;
  }, []);

  const handleUndo = async () => {
    const label = await performUndo();
    if (label) showToast(`Undid: ${label}`);
  };

  const handleRedo = async () => {
    const label = await performRedo();
    if (label) showToast(`Redid: ${label}`);
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={handleUndo}
        disabled={!history.canUndo}
        title={history.undoLabel ? `Undo: ${history.undoLabel} (Ctrl+Z)` : 'Nothing to undo (Ctrl+Z)'}
        className={`inline-flex items-center gap-1 rounded-lg border border-[#E6E0D6] bg-white text-[11px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
          compact
            ? 'p-1.5 text-[#57534E] hover:bg-[#F5F2EC] hover:text-[#1C1917]'
            : 'flex-1 justify-center px-2 py-1.5 text-[#57534E] hover:text-[#1C1917]'
        }`}
      >
        <Undo2 className="w-3.5 h-3.5" />
        {!compact && (
          <>
            <span>Undo</span>
            <kbd className="ml-auto text-[9px] text-[#A8A29E] font-mono-num">⌃Z</kbd>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleRedo}
        disabled={!history.canRedo}
        title={history.redoLabel ? `Redo: ${history.redoLabel} (Ctrl+Y)` : 'Nothing to redo (Ctrl+Y)'}
        className={`inline-flex items-center gap-1 rounded-lg border border-[#E6E0D6] bg-white text-[11px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
          compact
            ? 'p-1.5 text-[#57534E] hover:bg-[#F5F2EC] hover:text-[#1C1917]'
            : 'flex-1 justify-center px-2 py-1.5 text-[#57534E] hover:text-[#1C1917]'
        }`}
      >
        <Redo2 className="w-3.5 h-3.5" />
        {!compact && (
          <>
            <span>Redo</span>
            <kbd className="ml-auto text-[9px] text-[#A8A29E] font-mono-num">⌃Y</kbd>
          </>
        )}
      </button>
    </div>
  );
}
