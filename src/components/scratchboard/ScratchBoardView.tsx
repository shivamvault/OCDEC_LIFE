import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookmarkCheck,
  CheckSquare,
  Download,
  FolderOpen,
  LayoutGrid,
  Link as LinkIcon,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Share2,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSyncMeta, db } from '../../db/database';
import {
  computeTidyScratchBoardLayout,
  getScratchNodeDepths,
  getScratchSubtreeIds,
} from '../../services/lifeMapLayout';
import { renderScratchBoardToPng } from '../../services/boardImageExport';
import { ShareBoardImageModal } from '../common/ShareBoardImageModal';
import { useAppStore } from '../../store/useAppStore';
import type {
  EdgeSide,
  ScratchBoardEdge,
  ScratchBoardNode,
  ScratchBoardRecord,
} from '../../types/models';
import { ScratchBoardNodeComponent } from './ScratchBoardNode';

const NODE_TYPES = { scratchNode: ScratchBoardNodeComponent };
const ACTIVE_BOARD_ID = 'active-scratchpad';
const BOARD_COLORS = ['#1C1917', '#B85D38', '#4A7856', '#43647D', '#B58333', '#A94D4D'];

function createDefaultCenterNode(): ScratchBoardNode {
  return {
    id: 'scratch-center',
    kind: 'center',
    title: 'Central Idea',
    color: '#1C1917',
    position: { x: -110, y: -40 },
  };
}

function autoHandles(
  src: ScratchBoardNode | undefined,
  tgt: ScratchBoardNode | undefined
): { s: 't' | 'r' | 'b' | 'l'; t: 't' | 'r' | 'b' | 'l' } {
  if (!src || !tgt) return { s: 'r', t: 'l' };
  const dx = tgt.position.x - src.position.x;
  const dy = tgt.position.y - src.position.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? { s: 'r', t: 'l' } : { s: 'l', t: 'r' };
  }
  return dy >= 0 ? { s: 'b', t: 't' } : { s: 't', t: 'b' };
}

function ScratchBoardCanvas() {
  const { showToast } = useAppStore();
  const { fitView } = useReactFlow();

  const [nodes, setNodes] = useState<ScratchBoardNode[]>([createDefaultCenterNode()]);
  const [edges, setEdges] = useState<ScratchBoardEdge[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [undoStack, setUndoStack] = useState<Array<{ nodes: ScratchBoardNode[]; edges: ScratchBoardEdge[] }>>([]);
  const [redoStack, setRedoStack] = useState<Array<{ nodes: ScratchBoardNode[]; edges: ScratchBoardEdge[] }>>([]);

  const [editingNode, setEditingNode] = useState<ScratchBoardNode | null>(null);
  const [editingEdge, setEditingEdge] = useState<ScratchBoardEdge | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shareBlob, setShareBlob] = useState<Blob | null>(null);
  const [textMenuOpen, setTextMenuOpen] = useState(false);
  const [applyTextToSubparts, setApplyTextToSubparts] = useState(false);

  const savedBoards =
    useLiveQuery(
      () =>
        db.scratchBoards
          .filter((b) => !b.deletedAt && !b.isActive && b.id !== ACTIVE_BOARD_ID)
          .reverse()
          .sortBy('updatedAt'),
      []
    ) ?? [];

  // Load active temporary board
  useEffect(() => {
    db.scratchBoards
      .get(ACTIVE_BOARD_ID)
      .then((rec) => {
        if (rec && !rec.deletedAt && rec.nodes?.length > 0) {
          setNodes(rec.nodes);
          setEdges(rec.edges ?? []);
        }
      })
      .catch(() => {
        showToast('Could not load saved temporary board');
      })
      .finally(() => {
        setLoaded(true);
      });
  }, [showToast]);

  const latestBoardRef = useRef({ nodes, edges, loaded });
  latestBoardRef.current = { nodes, edges, loaded };

  const persistActiveBoard = useCallback(
    async (boardNodes: ScratchBoardNode[], boardEdges: ScratchBoardEdge[]) => {
      try {
        const existing = await db.scratchBoards.get(ACTIVE_BOARD_ID);
        const now = new Date().toISOString();
        const record: ScratchBoardRecord = existing
          ? {
            ...existing,
            nodes: boardNodes,
            edges: boardEdges,
            updatedAt: now,
            version: (existing.version ?? 1) + 1,
            syncStatus: 'pending',
          }
          : {
            ...createSyncMeta(),
            id: ACTIVE_BOARD_ID,
            title: 'Temporary Mind Map',
            isActive: true,
            nodes: boardNodes,
            edges: boardEdges,
          };
        await db.scratchBoards.put(record);
      } catch {
        // Ignore transient IndexedDB errors on rapid edits
      }
    },
    []
  );

  // Auto-save active temporary board (debounced) + flush on unmount
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      persistActiveBoard(nodes, edges);
    }, 220);
    return () => clearTimeout(timer);
  }, [nodes, edges, loaded, persistActiveBoard]);

  useEffect(() => {
    return () => {
      const snap = latestBoardRef.current;
      if (snap.loaded) {
        persistActiveBoard(snap.nodes, snap.edges);
      }
    };
  }, [persistActiveBoard]);

  const commit = useCallback(
    (nextNodes: ScratchBoardNode[], nextEdges: ScratchBoardEdge[]) => {
      setUndoStack((u) => [...u.slice(-39), { nodes, edges }]);
      setRedoStack([]);
      setNodes(nextNodes);
      setEdges(nextEdges);
    },
    [nodes, edges]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { nodes, edges }]);
    setUndoStack((u) => u.slice(0, -1));
    setNodes(prev.nodes);
    setEdges(prev.edges);
  }, [undoStack, nodes, edges]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { nodes, edges }]);
    setRedoStack((r) => r.slice(0, -1));
    setNodes(next.nodes);
    setEdges(next.edges);
  }, [redoStack, nodes, edges]);

  const handleUpdateNode = useCallback((id: string, updates: Partial<ScratchBoardNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...updates } : n)));
  }, []);

  const handleDeleteNode = useCallback(
    (id: string) => {
      const target = nodes.find((n) => n.id === id);
      if (!target || target.kind === 'center') return;
      commit(
        nodes.filter((n) => n.id !== id),
        edges.filter((e) => e.sourceId !== id && e.targetId !== id)
      );
    },
    [nodes, edges, commit]
  );

  const handleSpawnConnected = useCallback(
    (fromNode: ScratchBoardNode, kind: ScratchBoardNode['kind']) => {
      const siblingCount = edges.filter((e) => e.sourceId === fromNode.id).length;
      const angle = (siblingCount * 0.72) - 0.5;
      const dist = 270;
      const newNode: ScratchBoardNode = {
        id: crypto.randomUUID(),
        kind,
        title:
          kind === 'sticky'
            ? 'Sticky Note'
            : kind === 'checklist'
              ? 'Checklist'
              : kind === 'link'
                ? 'Resource Link'
                : 'New Idea',
        content: kind === 'sticky' ? '' : undefined,
        color: fromNode.kind === 'center' ? BOARD_COLORS[(siblingCount + 1) % BOARD_COLORS.length] : fromNode.color,
        position: {
          x: Math.round(fromNode.position.x + Math.cos(angle) * dist),
          y: Math.round(fromNode.position.y + Math.sin(angle) * dist),
        },
        checklistItems: kind === 'checklist' ? [{ id: crypto.randomUUID(), text: 'First item', done: false }] : undefined,
      };
      const newEdge: ScratchBoardEdge = {
        id: crypto.randomUUID(),
        sourceId: fromNode.id,
        targetId: newNode.id,
        sourceHandle: 'auto',
        targetHandle: 'auto',
        color: newNode.color,
      };
      commit([...nodes, newNode], [...edges, newEdge]);
    },
    [nodes, edges, commit]
  );

  const handleAddFreeItem = (kind: ScratchBoardNode['kind']) => {
    const center = nodes.find((n) => n.kind === 'center') ?? nodes[0];
    const count = nodes.length;
    const newNode: ScratchBoardNode = {
      id: crypto.randomUUID(),
      kind,
      title:
        kind === 'sticky'
          ? 'Sticky Note'
          : kind === 'checklist'
            ? 'Checklist'
            : kind === 'link'
              ? 'Resource Link'
              : 'New Tile',
      color: BOARD_COLORS[count % BOARD_COLORS.length],
      position: {
        x: Math.round((center?.position.x ?? 0) + ((count % 4) - 1.5) * 210),
        y: Math.round((center?.position.y ?? 0) + 180 + Math.floor(count / 4) * 130),
      },
      checklistItems: kind === 'checklist' ? [{ id: crypto.randomUUID(), text: 'First item', done: false }] : undefined,
    };
    commit([...nodes, newNode], edges);
  };

  const flowNodesInput: Node[] = useMemo(() => {
    return nodes.map((item) => ({
      id: item.id,
      type: 'scratchNode',
      position: item.position,
      data: {
        item,
        onSpawnConnected: handleSpawnConnected,
        onUpdateNode: handleUpdateNode,
        onDeleteNode: handleDeleteNode,
        onCustomizeNode: (target: ScratchBoardNode) => setEditingNode({ ...target }),
      },
    }));
  }, [nodes, handleSpawnConnected, handleUpdateNode, handleDeleteNode]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);
  const initialFitDoneRef = useRef(false);
  useEffect(() => {
    setRfNodes((prev) => {
      const prevMap = new Map(prev.map((p) => [p.id, p]));
      return flowNodesInput.map((n) => {
        const old = prevMap.get(n.id);
        return old ? { ...n, selected: old.selected, dragging: old.dragging } : n;
      });
    });
  }, [flowNodesInput, setRfNodes]);

  // Always fit Temp Board to window after loading saved nodes from IndexedDB
  useEffect(() => {
    if (!loaded || initialFitDoneRef.current || rfNodes.length === 0) return;
    initialFitDoneRef.current = true;
    requestAnimationFrame(() => {
      setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 250 }), 60);
    });
  }, [loaded, rfNodes.length, fitView]);

  const flowEdges: Edge[] = useMemo(() => {
    const map = new Map(nodes.map((n) => [n.id, n]));
    return edges.map((e) => {
      const best = autoHandles(map.get(e.sourceId), map.get(e.targetId));
      return {
        id: e.id,
        source: e.sourceId,
        target: e.targetId,
        sourceHandle: e.sourceHandle && e.sourceHandle !== 'auto' ? e.sourceHandle : best.s,
        targetHandle: e.targetHandle && e.targetHandle !== 'auto' ? e.targetHandle : best.t,
        label: e.label,
        type: 'default',
        style: {
          stroke: e.color ?? '#CFC7BA',
          strokeWidth: 1.8,
          strokeDasharray: e.dashed ? '5 4' : undefined,
          cursor: 'pointer',
        },
        labelStyle: { fill: '#8A8279', fontSize: 11, fontWeight: 500 },
      };
    });
  }, [edges, nodes]);

  const dragSubtreeRef = useRef<{
    rootId: string;
    startPos: Map<string, { x: number; y: number }>;
  } | null>(null);

  const onNodeDragStart = useCallback(
    (_: unknown, node: Node) => {
      const subtreeIds = getScratchSubtreeIds(node.id, nodes, edges);
      const startPos = new Map<string, { x: number; y: number }>();
      for (const n of nodes) {
        if (subtreeIds.has(n.id)) {
          startPos.set(n.id, { ...n.position });
        }
      }
      dragSubtreeRef.current = { rootId: node.id, startPos };
    },
    [nodes, edges]
  );

  const onNodeDrag = useCallback(
    (_: unknown, node: Node) => {
      const drag = dragSubtreeRef.current;
      if (!drag || drag.rootId !== node.id || drag.startPos.size <= 1) return;
      const rootStart = drag.startPos.get(node.id);
      if (!rootStart) return;
      const dx = node.position.x - rootStart.x;
      const dy = node.position.y - rootStart.y;
      setRfNodes((curr) =>
        curr.map((rf) => {
          if (rf.id === node.id) return rf;
          const orig = drag.startPos.get(rf.id);
          if (!orig) return rf;
          return {
            ...rf,
            position: { x: orig.x + dx, y: orig.y + dy },
          };
        })
      );
    },
    [setRfNodes]
  );

  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      const drag = dragSubtreeRef.current;
      dragSubtreeRef.current = null;
      const nextPos = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
      if (drag && drag.rootId === node.id && drag.startPos.size > 1) {
        const rootStart = drag.startPos.get(node.id);
        if (rootStart) {
          const dx = Math.round(node.position.x - rootStart.x);
          const dy = Math.round(node.position.y - rootStart.y);
          commit(
            nodes.map((n) => {
              if (n.id === node.id) return { ...n, position: nextPos };
              const orig = drag.startPos.get(n.id);
              if (!orig) return n;
              return { ...n, position: { x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) } };
            }),
            edges
          );
          return;
        }
      }
      commit(
        nodes.map((n) => (n.id === node.id ? { ...n, position: nextPos } : n)),
        edges
      );
    },
    [nodes, edges, commit]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      const newEdge: ScratchBoardEdge = {
        id: crypto.randomUUID(),
        sourceId: connection.source,
        targetId: connection.target,
        sourceHandle: (connection.sourceHandle as EdgeSide | undefined) ?? 'auto',
        targetHandle: (connection.targetHandle as EdgeSide | undefined) ?? 'auto',
      };
      commit(nodes, [...edges, newEdge]);
    },
    [nodes, edges, commit]
  );

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveTitle.trim()) return;
    const snap: ScratchBoardRecord = {
      ...createSyncMeta(),
      title: saveTitle.trim(),
      isActive: false,
      nodes,
      edges,
    };
    await db.scratchBoards.add(snap);
    setSaveTitle('');
    setSaveModalOpen(false);
    showToast(`Saved board "${snap.title}"`);
  };

  const handleLoadSnapshot = (snap: ScratchBoardRecord) => {
    commit(snap.nodes?.length ? snap.nodes : [createDefaultCenterNode()], snap.edges ?? []);
    setLibraryOpen(false);
    setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 350 }), 80);
    showToast(`Loaded "${snap.title}"`);
  };

  const handleTidyBoard = () => {
    const tidied = computeTidyScratchBoardLayout(nodes, edges);
    commit(tidied, edges);
    showToast('Temp Board layout tidied');
    requestAnimationFrame(() => {
      setTimeout(() => fitView({ padding: 0.22, maxZoom: 1, duration: 350 }), 60);
    });
  };

  const handleApplyHierarchyTextSize = () => {
    const depths = getScratchNodeDepths(nodes, edges);
    const updated = nodes.map((n) => {
      const d = depths.get(n.id) ?? 2;
      const textSize: ScratchBoardNode['textSize'] =
        d === 0 ? 'xl' : d === 1 ? 'lg' : d === 2 ? 'md' : 'sm';
      return { ...n, textSize };
    });
    commit(updated, edges);
    setTextMenuOpen(false);
    showToast('Scaled text by hierarchy (Center XL → Parts L → Subparts M/S)');
  };

  const handleStepAllTextSize = (delta: 1 | -1) => {
    const order: Array<NonNullable<ScratchBoardNode['textSize']>> = ['sm', 'md', 'lg', 'xl'];
    const updated = nodes.map((n) => {
      const curr = n.textSize ?? 'md';
      const idx = Math.max(0, Math.min(order.length - 1, order.indexOf(curr) + delta));
      return { ...n, textSize: order[idx] };
    });
    commit(updated, edges);
    showToast(delta > 0 ? 'Increased text size for all tiles' : 'Decreased text size for all tiles');
  };

  const handleSetAllTextSize = (size: NonNullable<ScratchBoardNode['textSize']>) => {
    commit(nodes.map((n) => ({ ...n, textSize: size })), edges);
    setTextMenuOpen(false);
    showToast(`Set all tiles text size to ${size.toUpperCase()}`);
  };

  const handleShareImage = async () => {
    try {
      const isDark = document.documentElement.classList.contains('dark');
      const blob = await renderScratchBoardToPng(nodes, edges, isDark);
      setShareBlob(blob);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not render board image');
    }
  };

  const handleResetBoard = async () => {
    if (nodes.length > 1 || edges.length > 0) {
      await db.scratchBoards.add({
        ...createSyncMeta(),
        title: `Auto-backup (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        isActive: false,
        nodes,
        edges,
      });
    }
    commit([createDefaultCenterNode()], []);
    setTimeout(() => fitView({ padding: 0.35, maxZoom: 1, duration: 350 }), 80);
    showToast('Board reset to center tile (backup saved)');
  };

  const handleExportBackup = () => {
    const payload = {
      type: 'ocdec-scratchboard-backup',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      nodes,
      edges,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ocdec-temp-map-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Temporary map exported');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ''));
        if (!Array.isArray(parsed.nodes)) throw new Error('Invalid backup');
        commit(parsed.nodes, Array.isArray(parsed.edges) ? parsed.edges : []);
        setTimeout(() => fitView({ padding: 0.18, duration: 350 }), 80);
        showToast('Temporary map restored');
      } catch {
        showToast('Invalid board backup file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="relative w-full h-screen bg-[#FAF8F5]">
      {/* Floating Top Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto bg-white/88 backdrop-blur-md border border-[#E6E0D6] rounded-2xl px-4 py-2 shadow-sm">
          <div className="text-xs font-semibold text-[#1C1917]">Temporary Brainstorm Map</div>
        </div>

        {/* Add Elements & Undo/Redo */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-white/90 backdrop-blur-md border border-[#E6E0D6] rounded-2xl p-1.5 shadow-sm">
          <button
            onClick={() => handleAddFreeItem('tile')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#F5F2EC]"
          >
            <Plus className="w-3.5 h-3.5 text-[#B85D38]" />
            Tile
          </button>
          <button
            onClick={() => handleAddFreeItem('sticky')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#F5F2EC]"
          >
            <StickyNote className="w-3.5 h-3.5 text-[#B58333]" />
            Sticky
          </button>
          <button
            onClick={() => handleAddFreeItem('checklist')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#F5F2EC]"
          >
            <CheckSquare className="w-3.5 h-3.5 text-[#4A7856]" />
            Checklist
          </button>
          <button
            onClick={() => handleAddFreeItem('link')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#F5F2EC]"
          >
            <LinkIcon className="w-3.5 h-3.5 text-[#43647D]" />
            Link
          </button>

          <div className="w-px h-5 bg-[#E6E0D6] mx-1" />

          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            className="p-1.5 rounded-xl text-[#57534E] hover:bg-[#F5F2EC] disabled:opacity-35"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            className="p-1.5 rounded-xl text-[#57534E] hover:bg-[#F5F2EC] disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Save / Saved / Backup / Fit / Reset */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-white/90 backdrop-blur-md border border-[#E6E0D6] rounded-2xl p-1.5 shadow-sm">
          <button
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            onClick={() => setLibraryOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Saved ({savedBoards.length})
          </button>
          <button
            onClick={handleExportBackup}
            title="Export JSON"
            className="p-1.5 rounded-xl text-[#57534E] hover:bg-[#F5F2EC]"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <label title="Import JSON" className="cursor-pointer p-1.5 rounded-xl text-[#57534E] hover:bg-[#F5F2EC]">
            <Upload className="w-3.5 h-3.5" />
            <input type="file" accept=".json" className="hidden" onChange={handleImportBackup} />
          </label>
          <button
            onClick={handleTidyBoard}
            title="Auto-arrange tiles without overlaps"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Tidy Map
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setTextMenuOpen((v) => !v)}
              title="Scale text size by parts & subparts"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                textMenuOpen ? 'bg-[#1C1917] text-white' : 'text-[#57534E] hover:bg-[#F5F2EC]'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              Text
            </button>
            {textMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="animate-modal-pop absolute right-0 top-full mt-2 z-30 w-64 rounded-2xl bg-white border border-[#E6E0D6] shadow-2xl p-3 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1C1917]">Text Size (Parts &amp; Subparts)</span>
                  <button
                    type="button"
                    onClick={() => setTextMenuOpen(false)}
                    className="p-0.5 rounded text-[#8A8279] hover:text-[#1C1917]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleApplyHierarchyTextSize}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-[#B85D38]/10 border border-[#B85D38]/30 text-[#B85D38] font-medium hover:bg-[#B85D38]/15 text-left"
                >
                  Auto by Hierarchy (XL → L → M → S)
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStepAllTextSize(-1)}
                    className="py-1.5 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-[#1C1917] font-medium hover:border-[#B85D38]"
                  >
                    A- Decrease All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepAllTextSize(1)}
                    className="py-1.5 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-[#1C1917] font-medium hover:border-[#B85D38]"
                  >
                    A+ Increase All
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleSetAllTextSize(sz)}
                      className="py-1 rounded-lg border border-[#E6E0D6] text-[11px] font-medium uppercase text-[#57534E] hover:border-[#B85D38] hover:text-[#1C1917]"
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={handleShareImage}
            title="Share board as PNG image"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          <button
            onClick={() => fitView({ padding: 0.25, maxZoom: 1, duration: 350 })}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
          >
            Fit
          </button>
          <button
            onClick={handleResetBoard}
            title="Reset to center tile (auto-saves backup)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#A94D4D] hover:bg-[#A94D4D]/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      <ReactFlow
        nodes={rfNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        connectionMode={ConnectionMode.Loose}
        onNodesChange={onNodesChange}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onPaneClick={() => {
          setLibraryOpen(false);
          setTextMenuOpen(false);
        }}
        onEdgeClick={(_, edge) => {
          const found = edges.find((e) => e.id === edge.id);
          if (found) setEditingEdge({ ...found });
        }}
        fitView
        fitViewOptions={{ padding: 0.35, maxZoom: 1 }}
        minZoom={0.25}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#D8D1C7" />
        <Controls position="bottom-left" showZoom showFitView showInteractive={false} />
        <MiniMap
          nodeColor={(n) => ((n.data as { item?: ScratchBoardNode })?.item?.color ?? '#8A8279')}
          maskColor="rgba(250, 248, 245, 0.72)"
        />
      </ReactFlow>

      {/* Helpful Initial Empty State (top-center below toolbar to avoid MiniMap/Controls overlap) */}
      {loaded && nodes.length === 1 && edges.length === 0 && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-10">
          <div className="pointer-events-auto bg-white/95 backdrop-blur-xs border border-[#E6E0D6] rounded-2xl shadow-lg px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
            <span>Start from the center tile or add ideas:</span>
            <button
              onClick={() => handleAddFreeItem('sticky')}
              className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] hover:border-[#B85D38] text-[#1C1917] font-medium transition-colors"
            >
              + Sticky Note
            </button>
            <button
              onClick={() => handleAddFreeItem('tile')}
              className="px-2.5 py-1 rounded-lg bg-[#1C1917] text-white font-medium hover:bg-[#322E2A] transition-colors"
            >
              + Connected Tile
            </button>
          </div>
        </div>
      )}

      {/* Customize Node Modal */}
      {editingNode && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingNode(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">Customize Tile</h3>
              <button onClick={() => setEditingNode(null)} className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#57534E] mb-1.5">Color</label>
              <div className="flex gap-2">
                {BOARD_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setEditingNode({ ...editingNode, color: c })}
                    className={`w-6 h-6 rounded-full border-2 ${editingNode.color === c ? 'border-[#1C1917] scale-110' : 'border-transparent'
                      }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#57534E] mb-1.5">Text Size</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'sm', label: 'Small' },
                    { id: 'md', label: 'Normal' },
                    { id: 'lg', label: 'Large' },
                    { id: 'xl', label: 'XL' },
                  ] as const
                ).map((t) => {
                  const active = (editingNode.textSize ?? 'md') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setEditingNode({ ...editingNode, textSize: t.id })}
                      className={`px-2 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#B85D38] bg-[#B85D38]/10 text-[#B85D38]'
                          : 'border-[#E6E0D6] bg-[#FAF8F5] text-[#1C1917] hover:border-[#B85D38]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <label className="mt-2 flex items-center gap-2 text-[11px] text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyTextToSubparts}
                  onChange={(e) => setApplyTextToSubparts(e.target.checked)}
                  className="accent-[#B85D38]"
                />
                <span>Also apply text size to all subparts of this tile</span>
              </label>
            </div>

            <div className="space-y-2.5">
              <label className="block text-[11px] font-medium text-[#57534E]">Tile Size</label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setEditingNode({ ...editingNode, width: undefined, height: undefined })
                  }
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${!editingNode.width && !editingNode.height
                      ? 'border-[#B85D38] bg-[#B85D38]/10 text-[#B85D38]'
                      : 'border-[#E6E0D6] bg-[#FAF8F5] text-[#1C1917] hover:border-[#B85D38]'
                    }`}
                >
                  Auto-fit
                </button>
                {(
                  [
                    { label: 'Compact', w: 140, h: 42 },
                    { label: 'Medium', w: 210, h: 100 },
                    { label: 'Large', w: 300, h: 175 },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setEditingNode({ ...editingNode, width: preset.w, height: preset.h })
                    }
                    className="px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] text-xs font-medium text-[#1C1917] hover:border-[#B85D38]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <span className="text-[#8A8279] block mb-1">
                    Width: <span className="font-mono-num text-[#1C1917]">{editingNode.width ? `${editingNode.width}px` : 'Auto'}</span>
                  </span>
                  <input
                    type="range"
                    min={90}
                    max={440}
                    value={editingNode.width ?? 160}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, width: Number(e.target.value) })
                    }
                    className="w-full accent-[#B85D38]"
                  />
                </div>
                <div>
                  <span className="text-[#8A8279] block mb-1">
                    Height: <span className="font-mono-num text-[#1C1917]">{editingNode.height ? `${editingNode.height}px` : 'Auto'}</span>
                  </span>
                  <input
                    type="range"
                    min={36}
                    max={360}
                    value={editingNode.height ?? 44}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, height: Number(e.target.value) })
                    }
                    className="w-full accent-[#B85D38]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEditingNode(null)}
                className="px-3 py-1.5 rounded-xl text-xs text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const subIds = applyTextToSubparts
                    ? getScratchSubtreeIds(editingNode.id, nodes, edges)
                    : null;
                  commit(
                    nodes.map((n) => {
                      if (n.id === editingNode.id) return editingNode;
                      if (subIds && subIds.has(n.id)) {
                        return { ...n, textSize: editingNode.textSize ?? 'md' };
                      }
                      return n;
                    }),
                    edges
                  );
                  setApplyTextToSubparts(false);
                  setEditingNode(null);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customize Edge Modal */}
      {editingEdge && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingEdge(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">Edit Link</h3>
              <button onClick={() => setEditingEdge(null)} className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={editingEdge.label ?? ''}
              onChange={(e) => setEditingEdge({ ...editingEdge, label: e.target.value })}
              placeholder="Link label..."
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none"
            />
            <div className="flex items-center justify-between">
              <div className="flex gap-1.5">
                <button
                  onClick={() => setEditingEdge({ ...editingEdge, dashed: false })}
                  className={`px-2.5 py-1 rounded-lg text-xs border ${!editingEdge.dashed ? 'bg-[#1C1917] text-white' : 'bg-[#FAF8F5]'}`}
                >
                  Solid
                </button>
                <button
                  onClick={() => setEditingEdge({ ...editingEdge, dashed: true })}
                  className={`px-2.5 py-1 rounded-lg text-xs border ${editingEdge.dashed ? 'bg-[#1C1917] text-white' : 'bg-[#FAF8F5]'}`}
                >
                  Dashed
                </button>
              </div>
              <div className="flex gap-1">
                {BOARD_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setEditingEdge({ ...editingEdge, color: c })}
                    className={`w-4 h-4 rounded-full border-2 ${editingEdge.color === c ? 'border-[#1C1917]' : 'border-transparent'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-between">
              <button
                onClick={() => {
                  commit(nodes, edges.filter((e) => e.id !== editingEdge.id));
                  setEditingEdge(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs text-[#A94D4D] hover:bg-[#FAEEEE]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
              <button
                onClick={() => {
                  commit(nodes, edges.map((e) => (e.id === editingEdge.id ? editingEdge : e)));
                  setEditingEdge(null);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Boards Drawer */}
      {libraryOpen && (
        <div className="animate-drawer-in absolute top-20 right-4 z-30 w-80 bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#1C1917] flex items-center gap-1.5">
              <BookmarkCheck className="w-4 h-4 text-[#4A7856]" />
              Saved Boards ({savedBoards.length})
            </h3>
            <button onClick={() => setLibraryOpen(false)} className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {savedBoards.length === 0 ? (
              <p className="text-xs text-[#8A8279] py-4 text-center">No saved snapshots yet.</p>
            ) : (
              savedBoards.map((b) => (
                <div key={b.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6]">
                  <button onClick={() => handleLoadSnapshot(b)} className="text-left min-w-0 flex-1 pr-2">
                    <div className="text-xs font-medium text-[#1C1917] truncate">{b.title}</div>
                    <div className="text-[10px] text-[#8A8279] font-mono-num">
                      {b.nodes?.length ?? 0} nodes · {b.updatedAt.slice(0, 10)}
                    </div>
                  </button>
                  <button
                    onClick={async () => {
                      await db.scratchBoards.delete(b.id);
                      showToast('Saved board deleted');
                    }}
                    className="p-1 rounded text-[#8A8279] hover:text-[#A94D4D]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Save Snapshot Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSaveModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSnapshot}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">Save Temporary Map Snapshot</h3>
              <button type="button" onClick={() => setSaveModalOpen(false)} className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              autoFocus
              required
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder="e.g. Exam Mindmap, Startup Brainstorm..."
              className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSaveModalOpen(false)} className="px-3 py-1.5 rounded-xl text-xs text-[#57534E] hover:bg-[#F5F2EC]">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium">
                Save Snapshot
              </button>
            </div>
          </form>
        </div>
      )}
      <ShareBoardImageModal
        blob={shareBlob}
        filename={`ocdec-temp-board-${new Date().toISOString().slice(0, 10)}.png`}
        title="Temp Board"
        onClose={() => setShareBlob(null)}
      />
    </div>
  );
}

export function ScratchBoardView() {
  return (
    <ReactFlowProvider>
      <ScratchBoardCanvas />
    </ReactFlowProvider>
  );
}
