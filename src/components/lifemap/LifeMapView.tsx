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
  CheckCircle2,
  Circle,
  Expand,
  ExternalLink,
  Focus,
  LayoutGrid,
  Link2,
  ListPlus,
  Minimize2,
  Palette,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bulkUpdateLifeNodePositions,
  createCustomEdge,
  createSubcategoryNode,
  createTask,
  deleteLifeEdge,
  deleteLifeNodeCascade,
  updateLifeEdge,
  updateLifeNode,
  updateTask,
} from '../../db/actions';
import { db } from '../../db/database';
import { computeRadialLifeMapLayout } from '../../services/lifeMapLayout';
import { renderLifeMapToPng } from '../../services/boardImageExport';
import { ShareBoardImageModal } from '../common/ShareBoardImageModal';
import { useAppStore } from '../../store/useAppStore';
import type { EdgeSide, LifeEdge, LifeNode, LifeNodeShape, TaskPriority } from '../../types/models';
import { AVAILABLE_ICON_NAMES, IconRenderer } from '../common/IconRenderer';
import { LifeMapNodeComponent } from './LifeMapNode';

const NODE_TYPES = { lifeNode: LifeMapNodeComponent };

const PALETTE_COLORS = [
  '#43647D',
  '#8C5A3C',
  '#B85D38',
  '#6B5B7B',
  '#57534E',
  '#4A7856',
  '#A94D4D',
  '#B58333',
  '#4E7A7A',
  '#5B7658',
  '#9C624A',
];

function LifeMapCanvas() {
  const { navigate, openTaskDetail, showToast } = useAppStore();
  const { fitView, setCenter } = useReactFlow();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showCrossLinks, setShowCrossLinks] = useState(true);
  const [focusedBranchId, setFocusedBranchId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [branchPanelOpen, setBranchPanelOpen] = useState(false);
  const [shareBlob, setShareBlob] = useState<Blob | null>(null);
  const paneTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });

  const [editingNode, setEditingNode] = useState<LifeNode | null>(null);
  const [editingEdge, setEditingEdge] = useState<LifeEdge | null>(null);
  const [addingParent, setAddingParent] = useState<LifeNode | null>(null);
  const [addingTaskNode, setAddingTaskNode] = useState<LifeNode | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');

  const allNodes = useLiveQuery(() => db.lifeNodes.filter((n) => !n.deletedAt).toArray(), []);
  const allEdges = useLiveQuery(() => db.lifeEdges.filter((e) => !e.deletedAt).toArray(), []);
  const allTasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []);

  // Determine visible node IDs based on ancestor expansion state
  const visibleNodeIds = useMemo(() => {
    if (!allNodes) return new Set<string>();
    const map = new Map(allNodes.map((n) => [n.id, n]));
    const visible = new Set<string>();

    const isAncestryExpanded = (node: LifeNode): boolean => {
      if (!node.parentId) return true;
      const parent = map.get(node.parentId);
      if (!parent) return false;
      if (!parent.isExpanded) return false;
      return isAncestryExpanded(parent);
    };

    for (const n of allNodes) {
      if (isAncestryExpanded(n)) visible.add(n.id);
    }
    return visible;
  }, [allNodes]);

  // Compute focused branch set: focused card + its subcards + directly connected cards
  const focusedSet = useMemo(() => {
    if (!focusedBranchId || !allNodes) return null;
    const set = new Set<string>([focusedBranchId]);

    // Walk down subcards (descendants)
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of allNodes) {
        if (n.parentId && set.has(n.parentId) && !set.has(n.id)) {
          set.add(n.id);
          changed = true;
        }
      }
    }

    // Include cards connected via custom links to the focused card or its subcards
    if (allEdges) {
      const branchIds = new Set(set);
      for (const e of allEdges) {
        if (!e.isHierarchical) {
          if (branchIds.has(e.sourceId)) set.add(e.targetId);
          if (branchIds.has(e.targetId)) set.add(e.sourceId);
        }
      }
    }

    return set;
  }, [focusedBranchId, allNodes, allEdges]);

  const childCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    allNodes?.forEach((n) => {
      if (n.parentId) {
        counts.set(n.parentId, (counts.get(n.parentId) ?? 0) + 1);
      }
    });
    return counts;
  }, [allNodes]);

  const taskStatsMap = useMemo(() => {
    const stats = new Map<string, { open: number; done: number }>();
    const bump = (id: string, isDone: boolean) => {
      const cur = stats.get(id) ?? { open: 0, done: 0 };
      if (isDone) cur.done += 1;
      else cur.open += 1;
      stats.set(id, cur);
    };
    allTasks?.forEach((t) => {
      const isDone = t.status === 'done';
      bump(t.nodeId, isDone);
      if (t.categoryId !== t.nodeId) bump(t.categoryId, isDone);
    });
    return stats;
  }, [allTasks]);

  const handleToggleExpand = useCallback(async (nodeId: string) => {
    const node = await db.lifeNodes.get(nodeId);
    if (!node) return;
    await updateLifeNode(nodeId, { isExpanded: !node.isExpanded });
  }, []);

  const handleOpenDashboard = useCallback(
    (node: LifeNode) => {
      if (node.kind === 'root') {
        navigate('my-day');
      } else {
        navigate('category', node.id);
      }
    },
    [navigate]
  );

  const handleFocusBranch = useCallback(
    (node: LifeNode) => {
      setFocusedBranchId((prev) => (prev === node.id ? null : node.id));
      setCenter(node.position.x + 110, node.position.y + 40, { zoom: 1.05, duration: 350 });
    },
    [setCenter]
  );

  const computedFlowNodes: Node[] = useMemo(() => {
    if (!allNodes) return [];
    const q = searchQuery.trim().toLowerCase();
    return allNodes
      .filter((n) => visibleNodeIds.has(n.id))
      .map((n) => {
        const matchesSearch = q ? n.title.toLowerCase().includes(q) : true;
        const inFocus = focusedSet ? focusedSet.has(n.id) : true;
        const stats = taskStatsMap.get(n.id) ?? { open: 0, done: 0 };

        return {
          id: n.id,
          type: 'lifeNode',
          position: n.position,
          selected: selectedNodeId === n.id,
          style: { opacity: matchesSearch && inFocus ? 1 : 0.22 },
          data: {
            node: n,
            childCount: childCountMap.get(n.id) ?? 0,
            openTaskCount: stats.open,
            doneTaskCount: stats.done,
            isFocusedBranch: focusedBranchId === n.id,
            onToggleExpand: handleToggleExpand,
            onAddChild: (parent: LifeNode) => {
              setAddingParent(parent);
              setNewTitle('');
              setNewDesc('');
            },
            onAddTask: (target: LifeNode) => {
              setAddingTaskNode(target);
              setNewTaskTitle('');
              setNewTaskPriority('medium');
            },
            onFocusBranch: handleFocusBranch,
            onCustomize: (target: LifeNode) => setEditingNode({ ...target }),
            onOpenDashboard: handleOpenDashboard,
          },
        };
      });
  }, [
    allNodes,
    visibleNodeIds,
    searchQuery,
    focusedSet,
    focusedBranchId,
    selectedNodeId,
    childCountMap,
    taskStatsMap,
    handleToggleExpand,
    handleFocusBranch,
    handleOpenDashboard,
  ]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);

  useEffect(() => {
    setRfNodes(computedFlowNodes);
  }, [computedFlowNodes, setRfNodes]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!allEdges || !allNodes) return [];
    const nodeMap = new Map(allNodes.map((n) => [n.id, n]));

    const autoHandles = (src: LifeNode | undefined, tgt: LifeNode | undefined): { s: 't' | 'r' | 'b' | 'l'; t: 't' | 'r' | 'b' | 'l' } => {
      if (!src || !tgt) return { s: 'b', t: 't' };
      const dx = tgt.position.x - src.position.x;
      const dy = tgt.position.y - src.position.y;
      if (Math.abs(dx) > Math.abs(dy)) {
        return dx >= 0 ? { s: 'r', t: 'l' } : { s: 'l', t: 'r' };
      }
      return dy >= 0 ? { s: 'b', t: 't' } : { s: 't', t: 'b' };
    };

    return allEdges
      .filter((e) => visibleNodeIds.has(e.sourceId) && visibleNodeIds.has(e.targetId))
      .filter((e) => showCrossLinks || e.isHierarchical)
      .map((e) => {
        const inFocus = focusedSet ? focusedSet.has(e.sourceId) && focusedSet.has(e.targetId) : true;
        const srcNode = nodeMap.get(e.sourceId);
        const tgtNode = nodeMap.get(e.targetId);
        const best = autoHandles(srcNode, tgtNode);
        const sourceHandle = e.sourceHandle && e.sourceHandle !== 'auto' ? e.sourceHandle : best.s;
        const targetHandle = e.targetHandle && e.targetHandle !== 'auto' ? e.targetHandle : best.t;
        const strokeColor = e.color || (e.isHierarchical ? '#CFC7BA' : '#B85D38');

        return {
          id: e.id,
          source: e.sourceId,
          target: e.targetId,
          sourceHandle,
          targetHandle,
          label: e.label,
          type: 'default',
          animated: !e.isHierarchical && inFocus,
          style: {
            stroke: strokeColor,
            strokeWidth: e.isHierarchical ? 1.6 : 1.9,
            strokeDasharray: e.dashed ? '5 4' : undefined,
            opacity: inFocus ? 1 : 0.15,
            cursor: 'pointer',
          },
          labelStyle: { fill: '#8A8279', fontSize: 11, fontWeight: 500 },
        };
      });
  }, [allEdges, allNodes, visibleNodeIds, showCrossLinks, focusedSet]);

  const onNodeDragStop = useCallback(async (_: unknown, node: Node) => {
    await updateLifeNode(node.id, {
      position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
    });
  }, []);

  const onConnect = useCallback(
    async (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      await createCustomEdge(
        connection.source,
        connection.target,
        'Linked',
        (connection.sourceHandle as EdgeSide | undefined) ?? 'auto',
        (connection.targetHandle as EdgeSide | undefined) ?? 'auto'
      );
      showToast('Connected nodes on Life Map');
    },
    [showToast]
  );

  const handleExpandAll = async (expanded: boolean) => {
    if (!allNodes) return;
    await Promise.all(
      allNodes.filter((n) => n.kind !== 'root').map((n) => updateLifeNode(n.id, { isExpanded: expanded }))
    );
    setTimeout(() => fitView({ padding: 0.18, duration: 350 }), 120);
  };

  const handleTidyLayout = async () => {
    if (!allNodes) return;
    const updates = computeRadialLifeMapLayout(allNodes);
    const posMap = new Map(updates.map((u) => [u.id, u.position]));

    setRfNodes((prev) =>
      prev.map((n) => {
        const nextPos = posMap.get(n.id);
        return nextPos ? { ...n, position: nextPos } : n;
      })
    );

    await bulkUpdateLifeNodePositions(updates);
    showToast('Life Map layout tidied');
    requestAnimationFrame(() => {
      setTimeout(() => fitView({ padding: 0.16, duration: 350 }), 60);
    });
  };

  const handleCreateChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingParent || !newTitle.trim()) return;
    const siblingCount = childCountMap.get(addingParent.id) ?? 0;
    const offsetAngle = (siblingCount % 6) * 0.45 - 0.6;
    const newPos = {
      x: Math.round(addingParent.position.x + Math.cos(offsetAngle) * 240),
      y: Math.round(addingParent.position.y + 150 + (siblingCount % 3) * 65),
    };

    if (!addingParent.isExpanded) {
      await updateLifeNode(addingParent.id, { isExpanded: true });
    }

    const created = await createSubcategoryNode({
      parentId: addingParent.id,
      title: newTitle.trim(),
      description: newDesc.trim(),
      color: addingParent.color,
      icon: 'Folder',
      shape: 'pill',
      position: newPos,
    });

    setAddingParent(null);
    showToast(`Added "${created.title}"`);
  };

  const resolveCategoryId = (node: LifeNode): string => {
    if (!allNodes) return node.id;
    if (node.kind === 'category' || !node.parentId || node.parentId === 'node-shivam-root') return node.id;
    const parent = allNodes.find((x) => x.id === node.parentId);
    return parent ? resolveCategoryId(parent) : node.id;
  };

  const handleCreateTaskForNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingTaskNode || !newTaskTitle.trim()) return;
    const categoryId = resolveCategoryId(addingTaskNode);
    await createTask({
      title: newTaskTitle.trim(),
      categoryId,
      nodeId: addingTaskNode.id,
      priority: newTaskPriority,
    });
    setAddingTaskNode(null);
    showToast(`Task added to "${addingTaskNode.title}"`);
  };

  const handleSaveCustomNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode) return;
    await updateLifeNode(editingNode.id, {
      title: editingNode.title,
      description: editingNode.description,
      color: editingNode.color,
      icon: editingNode.icon,
      shape: editingNode.shape,
    });
    setEditingNode(null);
    showToast('Node updated');
  };

  const handleDeleteNode = async () => {
    if (!editingNode || editingNode.kind !== 'subcategory') return;
    await deleteLifeNodeCascade(editingNode.id);
    if (selectedNodeId === editingNode.id) setSelectedNodeId(null);
    setEditingNode(null);
    showToast('Subcategory removed');
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !allNodes) return [];
    return allNodes.filter((n) => n.title.toLowerCase().includes(q)).slice(0, 7);
  }, [searchQuery, allNodes]);

  const jumpToNode = (node: LifeNode) => {
    setSelectedNodeId(node.id);
    setFocusedBranchId(node.id === 'node-shivam-root' ? null : node.id);
    setBranchPanelOpen(false);
    setSearchFocused(false);
    setCenter(node.position.x + 115, node.position.y + 45, { zoom: 1.15, duration: 400 });
  };

  const selectedNode = useMemo(
    () => (selectedNodeId && allNodes ? allNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [selectedNodeId, allNodes]
  );
  const anyBranchCollapsed = useMemo(() => {
    if (!allNodes) return false;
    return allNodes.some(
      (n) => n.kind !== 'root' && (childCountMap.get(n.id) ?? 0) > 0 && !n.isExpanded
    );
  }, [allNodes, childCountMap]);

  const handleToggleExpandAll = async () => {
    await handleExpandAll(anyBranchCollapsed);
  };

  const focusedNode = useMemo(
    () => (focusedBranchId && allNodes ? allNodes.find((n) => n.id === focusedBranchId) ?? null : null),
    [focusedBranchId, allNodes]
  );

  return (
    <div className="relative w-full h-screen bg-[#FAF8F5]">
      {/* Floating Top Bar */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto bg-white/85 backdrop-blur-md border border-[#E6E0D6] rounded-2xl px-4 py-2.5 shadow-[0_4px_16px_-4px_rgba(28,25,23,0.08)] flex items-center gap-3">
          <div>
            <h1 className="text-sm font-semibold text-[#1C1917] tracking-tight">Interactive Life Map</h1>
          </div>
          {focusedNode && (
            <button
              onClick={() => setFocusedBranchId(null)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#B85D38]/15 text-[#8E4725] text-[11px] font-medium hover:bg-[#B85D38]/25 transition-colors"
            >
              <Focus className="w-3 h-3" />
              Focused: {focusedNode.title}
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-white/85 backdrop-blur-md border border-[#E6E0D6] rounded-2xl p-1.5 shadow-[0_4px_16px_-4px_rgba(28,25,23,0.08)]">
          {/* Search with Instant Jump Dropdown */}
          <div className="relative">
            <div className="flex items-center bg-[#FAF8F5] border border-[#E6E0D6] rounded-xl px-2.5 py-1.5">
              <Search className="w-3.5 h-3.5 text-[#8A8279] mr-2" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults[0]) jumpToNode(searchResults[0]);
                }}
                placeholder="Jump to node..."
                className="text-xs bg-transparent outline-none w-32 text-[#1C1917] placeholder:text-[#A8A29E]"
              />
            </div>

            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 top-10 w-60 bg-white border border-[#E6E0D6] rounded-xl shadow-xl py-1 z-30">
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    onMouseDown={() => jumpToNode(res)}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-[#FAF8F5]"
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: res.color }} />
                    <span className="truncate font-medium text-[#1C1917]">{res.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => setShowCrossLinks((v) => !v)}
            title="Toggle custom cross-connections"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              showCrossLinks
                ? 'bg-[#B85D38]/12 text-[#8E4725]'
                : 'text-[#57534E] hover:bg-[#F5F2EC]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Links
          </button>

          <button
            onClick={handleToggleExpandAll}
            title={anyBranchCollapsed ? 'Expand all branches & fit to window' : 'Collapse all branches & fit to window'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC] hover:text-[#1C1917] transition-colors"
          >
            {anyBranchCollapsed ? (
              <>
                <Expand className="w-3.5 h-3.5" />
                Expand All
              </>
            ) : (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                Collapse All
              </>
            )}
          </button>
          <button
            onClick={handleTidyLayout}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC] hover:text-[#1C1917] transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Tidy Map
          </button>
          <button
            onClick={async () => {
              if (!allNodes || !allEdges) return;
              try {
                const isDark = document.documentElement.classList.contains('dark');
                const blob = await renderLifeMapToPng(allNodes, allEdges, isDark);
                setShareBlob(blob);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Could not render Life Map image');
              }
            }}
            title="Share Life Map as PNG image"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC] hover:text-[#1C1917] transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          <button
            onClick={() => fitView({ padding: 0.16, duration: 350 })}
            className="px-3 py-1.5 rounded-xl bg-[#1C1917] text-[#FAF8F5] text-xs font-medium hover:bg-[#322E2A] transition-colors"
          >
            Fit Map
          </button>
        </div>
      </div>

      <ReactFlow
        nodes={rfNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        connectionMode={ConnectionMode.Loose}
        onNodesChange={onNodesChange}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onNodeClick={(_, n) => {
          const lifeNode = (n.data as { node: LifeNode }).node;
          setSelectedNodeId(n.id);
          if (n.id === 'node-shivam-root') {
            setFocusedBranchId(null);
            setBranchPanelOpen(false);
            fitView({ padding: 0.16, duration: 350 });
            return;
          }

          if (focusedBranchId === n.id) {
            // Already focused: one click opens sub-branches (if any) and tasks panel
            if (!lifeNode.isExpanded && (childCountMap.get(n.id) ?? 0) > 0) {
              updateLifeNode(n.id, { isExpanded: true });
            }
            setBranchPanelOpen((open) => !open);
          } else {
            // First click: focus and zoom onto this card
            setFocusedBranchId(n.id);
            setBranchPanelOpen(false);
            setCenter(n.position.x + 115, n.position.y + 45, { zoom: 1.15, duration: 380 });
          }
        }}
        onPaneClick={() => {
          setSelectedNodeId(null);
          setFocusedBranchId(null);
          setBranchPanelOpen(false);
          const now = Date.now();
          if (now - paneTapRef.current.lastAt <= 450) {
            paneTapRef.current.count += 1;
          } else {
            paneTapRef.current.count = 1;
          }
          paneTapRef.current.lastAt = now;
          if (paneTapRef.current.count >= 3) {
            paneTapRef.current.count = 0;
            fitView({ padding: 0.16, duration: 350 });
          }
        }}
        onEdgeClick={(_, edge) => {
          const found = allEdges?.find((e) => e.id === edge.id);
          if (found) setEditingEdge({ ...found });
        }}
        onNodeDoubleClick={(_, n) => {
          const lifeNode = (n.data as { node: LifeNode }).node;
          handleOpenDashboard(lifeNode);
        }}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        minZoom={0.2}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#D8D1C7" />
        <Controls />
        <MiniMap
          nodeColor={(n) => {
            const d = n.data as { node?: LifeNode };
            return d?.node?.color ?? '#8A8279';
          }}
          maskColor="rgba(250, 248, 245, 0.72)"
        />
      </ReactFlow>

      {/* Tasks & Sub-branches Panel (opened on click after focusing) */}
      {selectedNode && branchPanelOpen && selectedNode.kind !== 'root' && (
        <div className="animate-modal-pop absolute bottom-20 left-16 z-20 w-80 bg-white/95 backdrop-blur-md border border-[#E6E0D6] rounded-2xl p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1C1917] truncate">
              {selectedNode.title} · Tasks &amp; Sub-branches
            </div>
            <button
              onClick={() => setBranchPanelOpen(false)}
              className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Sub-branches */}
          {(allNodes?.filter((c) => c.parentId === selectedNode.id) ?? []).length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#8A8279]">Sub-branches</div>
              <div className="flex flex-wrap gap-1.5">
                {allNodes
                  ?.filter((c) => c.parentId === selectedNode.id)
                  .map((sub) => (
                    <button
                      key={sub.id}
                      onClick={() => jumpToNode(sub)}
                      className="px-2 py-1 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] text-[11px] font-medium text-[#1C1917] hover:border-[#B85D38]"
                    >
                      {sub.title}
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Tasks */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-[#8A8279]">Tasks</span>
              <button
                onClick={() => {
                  setAddingTaskNode(selectedNode);
                  setNewTaskTitle('');
                }}
                className="text-[11px] font-medium text-[#B85D38] hover:underline"
              >
                + Add Task
              </button>
            </div>
            <div className="space-y-1 max-h-44 overflow-y-auto">
              {(allTasks?.filter(
                (t) =>
                  t.nodeId === selectedNode.id ||
                  (selectedNode.kind === 'category' && t.categoryId === selectedNode.id)
              ) ?? []
              ).length === 0 ? (
                <p className="text-[11px] text-[#8A8279] py-2">No tasks in this branch yet.</p>
              ) : (
                allTasks
                  ?.filter(
                    (t) =>
                      t.nodeId === selectedNode.id ||
                      (selectedNode.kind === 'category' && t.categoryId === selectedNode.id)
                  )
                  .map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[#FAF8F5] text-xs"
                    >
                      <button
                        onClick={() =>
                          updateTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' })
                        }
                        className="text-[#8A8279] hover:text-[#4A7856]"
                      >
                        {t.status === 'done' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4A7856]" />
                        ) : (
                          <Circle className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => openTaskDetail(t.id)}
                        className={`flex-1 text-left truncate ${
                          t.status === 'done' ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'
                        }`}
                      >
                        {t.title}
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left Quick-Inspect Bar for Selected Node */}
      {selectedNode && (
        <div className="animate-toast-in absolute bottom-5 left-16 z-10 bg-white/95 backdrop-blur-md border border-[#E6E0D6] rounded-2xl px-4 py-3 shadow-xl flex flex-wrap items-center gap-4 max-w-2xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${selectedNode.color}18`, color: selectedNode.color }}
            >
              <IconRenderer name={selectedNode.icon} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#1C1917] truncate">{selectedNode.title}</div>
              <div className="text-[11px] text-[#8A8279] truncate max-w-[220px]">
                {selectedNode.description || 'Life Map node'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => handleOpenDashboard(selectedNode)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1C1917] text-white text-[11px] font-medium hover:bg-[#322E2A]"
            >
              <ExternalLink className="w-3 h-3" />
              Dashboard
            </button>
            {selectedNode.kind !== 'root' && (
              <>
                <button
                  onClick={() => {
                    setAddingParent(selectedNode);
                    setNewTitle('');
                    setNewDesc('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-[11px] font-medium text-[#57534E] hover:bg-[#FAF8F5]"
                >
                  <Plus className="w-3 h-3" />
                  Branch
                </button>
                <button
                  onClick={() => {
                    setAddingTaskNode(selectedNode);
                    setNewTaskTitle('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-[11px] font-medium text-[#57534E] hover:bg-[#FAF8F5]"
                >
                  <ListPlus className="w-3 h-3" />
                  Task
                </button>
                <button
                  onClick={() => handleFocusBranch(selectedNode)}
                  className={`p-1.5 rounded-xl border border-[#E6E0D6] ${
                    focusedBranchId === selectedNode.id
                      ? 'bg-[#B85D38] text-white border-[#B85D38]'
                      : 'text-[#57534E] hover:bg-[#FAF8F5]'
                  }`}
                  title="Focus branch"
                >
                  <Focus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setEditingNode({ ...selectedNode })}
                  className="p-1.5 rounded-xl border border-[#E6E0D6] text-[#57534E] hover:bg-[#FAF8F5]"
                  title="Customize"
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add Subcategory Modal */}
      {addingParent && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setAddingParent(null)}
        >
          <form
            onSubmit={handleCreateChild}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                Add Branch under <span style={{ color: addingParent.color }}>{addingParent.title}</span>
              </h3>
              <button
                type="button"
                onClick={() => setAddingParent(null)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Branch Title</label>
                <input
                  autoFocus
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Semester 6, Machine Learning, Savings..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Description (optional)</label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="What belongs in this branch?"
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddingParent(null)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Branch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Add Task to Node Modal */}
      {addingTaskNode && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setAddingTaskNode(null)}
        >
          <form
            onSubmit={handleCreateTaskForNode}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">
                New Task in <span style={{ color: addingTaskNode.color }}>{addingTaskNode.title}</span>
              </h3>
              <button
                type="button"
                onClick={() => setAddingTaskNode(null)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                autoFocus
                required
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Task title..."
                className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
              />
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Priority</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                >
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingTaskNode(null)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customize Node Modal */}
      {editingNode && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingNode(null)}
        >
          <form
            onSubmit={handleSaveCustomNode}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">Customize Node</h3>
              <button
                type="button"
                onClick={() => setEditingNode(null)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Title</label>
                <input
                  required
                  value={editingNode.title}
                  onChange={(e) => setEditingNode({ ...editingNode, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-sm outline-none focus:border-[#B85D38]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Color</label>
                <div className="flex flex-wrap gap-2">
                  {PALETTE_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setEditingNode({ ...editingNode, color: c })}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        editingNode.color === c ? 'border-[#1C1917] scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Shape</label>
                <div className="flex gap-2">
                  {(['card', 'rounded', 'pill'] as LifeNodeShape[]).map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setEditingNode({ ...editingNode, shape: s })}
                      className={`px-3 py-1.5 rounded-lg text-xs capitalize border ${
                        editingNode.shape === s
                          ? 'bg-[#1C1917] text-white border-[#1C1917]'
                          : 'bg-[#FAF8F5] text-[#57534E] border-[#E6E0D6]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Icon</label>
                <div className="grid grid-cols-8 gap-1.5 max-h-28 overflow-y-auto p-1.5 border border-[#E6E0D6] rounded-xl">
                  {AVAILABLE_ICON_NAMES.map((ic) => (
                    <button
                      type="button"
                      key={ic}
                      onClick={() => setEditingNode({ ...editingNode, icon: ic })}
                      className={`p-1.5 rounded-lg flex items-center justify-center ${
                        editingNode.icon === ic
                          ? 'bg-[#B85D38] text-white'
                          : 'text-[#57534E] hover:bg-[#F5F2EC]'
                      }`}
                    >
                      <IconRenderer name={ic} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              {editingNode.kind === 'subcategory' ? (
                <button
                  type="button"
                  onClick={handleDeleteNode}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium text-[#A94D4D] hover:bg-[#A94D4D]/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Branch
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNode(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#57534E] hover:bg-[#F5F2EC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Customize Connection Modal */}
      {editingEdge && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingEdge(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop bg-white border border-[#E6E0D6] rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1C1917]">Customize Connection</h3>
              <button
                onClick={() => setEditingEdge(null)}
                className="p-1 rounded-lg text-[#8A8279] hover:bg-[#F5F2EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#57534E] mb-1">Label (optional)</label>
                <input
                  value={editingEdge.label ?? ''}
                  onChange={(e) => setEditingEdge({ ...editingEdge, label: e.target.value })}
                  placeholder="Connection label..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Exit Side (Source)</label>
                  <select
                    value={editingEdge.sourceHandle ?? 'auto'}
                    onChange={(e) =>
                      setEditingEdge({ ...editingEdge, sourceHandle: e.target.value as EdgeSide })
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    <option value="auto">Auto (Smart)</option>
                    <option value="t">Top</option>
                    <option value="r">Right</option>
                    <option value="b">Bottom</option>
                    <option value="l">Left</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Entry Side (Target)</label>
                  <select
                    value={editingEdge.targetHandle ?? 'auto'}
                    onChange={(e) =>
                      setEditingEdge({ ...editingEdge, targetHandle: e.target.value as EdgeSide })
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E6E0D6] text-xs bg-white"
                  >
                    <option value="auto">Auto (Smart)</option>
                    <option value="t">Top</option>
                    <option value="r">Right</option>
                    <option value="b">Bottom</option>
                    <option value="l">Left</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Line Style</label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingEdge({ ...editingEdge, dashed: false })}
                      className={`px-3 py-1 rounded-lg text-xs border ${
                        !editingEdge.dashed
                          ? 'bg-[#1C1917] text-white border-[#1C1917]'
                          : 'bg-[#FAF8F5] text-[#57534E] border-[#E6E0D6]'
                      }`}
                    >
                      Solid
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingEdge({ ...editingEdge, dashed: true })}
                      className={`px-3 py-1 rounded-lg text-xs border ${
                        editingEdge.dashed
                          ? 'bg-[#1C1917] text-white border-[#1C1917]'
                          : 'bg-[#FAF8F5] text-[#57534E] border-[#E6E0D6]'
                      }`}
                    >
                      Dashed
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#57534E] mb-1">Color</label>
                  <div className="flex gap-1.5">
                    {['#CFC7BA', '#B85D38', '#4A7856', '#43647D', '#B58333', '#1C1917'].map((c) => (
                      <button
                        type="button"
                        key={c}
                        onClick={() => setEditingEdge({ ...editingEdge, color: c })}
                        className={`w-5 h-5 rounded-full border-2 ${
                          editingEdge.color === c ? 'border-[#1C1917] scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {!editingEdge.isHierarchical ? (
                <button
                  onClick={async () => {
                    await deleteLifeEdge(editingEdge.id);
                    setEditingEdge(null);
                    showToast('Connection removed');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium text-[#A94D4D] hover:bg-[#A94D4D]/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              ) : (
                <span className="text-[11px] text-[#8A8279]">Hierarchy link</span>
              )}
              <button
                onClick={async () => {
                  await updateLifeEdge(editingEdge.id, {
                    label: editingEdge.label ?? '',
                    sourceHandle: editingEdge.sourceHandle ?? 'auto',
                    targetHandle: editingEdge.targetHandle ?? 'auto',
                    dashed: editingEdge.dashed,
                    color: editingEdge.color,
                  });
                  setEditingEdge(null);
                  showToast('Connection updated');
                }}
                className="px-4 py-1.5 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
      <ShareBoardImageModal
        blob={shareBlob}
        filename={`ocdec-life-map-${new Date().toISOString().slice(0, 10)}.png`}
        title="Life Map"
        onClose={() => setShareBlob(null)}
      />
    </div>
  );
}

export function LifeMapView() {
  return (
    <ReactFlowProvider>
      <LifeMapCanvas />
    </ReactFlowProvider>
  );
}
