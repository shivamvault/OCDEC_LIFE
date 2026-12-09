import { Handle, Position, useStore, type NodeProps } from '@xyflow/react';
import {
  ChevronDown,
  ChevronRight,
  Focus,
  ListPlus,
  Palette,
  Plus,
} from 'lucide-react';
import type { LifeNode } from '../../types/models';
import { IconRenderer } from '../common/IconRenderer';

export interface LifeMapNodeData extends Record<string, unknown> {
  node: LifeNode;
  childCount: number;
  openTaskCount: number;
  doneTaskCount: number;
  isFocusedBranch: boolean;
  onToggleExpand: (nodeId: string) => void;
  onAddChild: (node: LifeNode) => void;
  onAddTask: (node: LifeNode) => void;
  onFocusBranch: (node: LifeNode) => void;
  onCustomize: (node: LifeNode) => void;
}

export function LifeMapNodeComponent({ data, selected }: NodeProps) {
  const {
    node,
    childCount,
    openTaskCount,
    doneTaskCount,
    isFocusedBranch,
    onToggleExpand,
    onAddChild,
    onAddTask,
    onFocusBranch,
    onCustomize,
  } = data as LifeMapNodeData;

  const zoom = useStore((s) => s.transform[2]);
  const isZoomedOut = zoom < 0.72;
  const labelFontSize = isZoomedOut
    ? Math.min(20, Math.round(13 * (0.72 / Math.max(0.28, zoom))))
    : 13;

  const isRoot = node.kind === 'root';
  const totalTasks = openTaskCount + doneTaskCount;
  const progressPct = totalTasks > 0 ? Math.round((doneTaskCount / totalTasks) * 100) : 0;

  const shapeClass =
    node.shape === 'pill'
      ? 'rounded-full px-4 py-2.5'
      : node.shape === 'rounded'
        ? 'rounded-2xl px-4 py-3'
        : 'rounded-xl px-4 py-3';

  if (isRoot) {
    return (
      <div
        title="Click to Fit Map · Double-click for Personal Dashboard"
        className={`relative bg-[#1C1917] text-[#FAF8F5] rounded-2xl px-6 py-4 shadow-[0_14px_36px_-8px_rgba(28,25,23,0.4)] border transition-all duration-200 min-w-[228px] cursor-pointer hover:scale-[1.02] ${
          selected ? 'border-[#B85D38] ring-4 ring-[#B85D38]/20' : 'border-[#3A3530]'
        }`}
      >
        <Handle type="source" position={Position.Top} id="t" className="!bg-[#B85D38] !w-2.5 !h-2.5 !border-2 !border-[#1C1917]" />
        <Handle type="source" position={Position.Right} id="r" className="!bg-[#B85D38] !w-2.5 !h-2.5 !border-2 !border-[#1C1917]" />
        <Handle type="source" position={Position.Bottom} id="b" className="!bg-[#B85D38] !w-2.5 !h-2.5 !border-2 !border-[#1C1917]" />
        <Handle type="source" position={Position.Left} id="l" className="!bg-[#B85D38] !w-2.5 !h-2.5 !border-2 !border-[#1C1917]" />

        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#B85D38] flex items-center justify-center text-white shadow-inner ring-1 ring-white/15">
            <IconRenderer name={node.icon} className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2
                style={
                  isZoomedOut
                    ? { fontSize: `${Math.min(30, Math.round(24 * (0.72 / Math.max(0.32, zoom))))}px` }
                    : undefined
                }
                className="font-serif-display text-2xl leading-none tracking-tight"
              >
                {node.title}
              </h2>
              <span className="text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded-full bg-white/10 text-[#E6E0D6]">
                OS
              </span>
            </div>
            <p className="text-[11px] text-[#C7BFB4] mt-1">Click: Fit Map · Double-click: Dashboard</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group relative bg-white/95 backdrop-blur-xs border transition-all duration-200 shadow-[0_2px_10px_-2px_rgba(28,25,23,0.06)] hover:shadow-[0_12px_26px_-6px_rgba(28,25,23,0.13)] hover:-translate-y-0.5 ${shapeClass} ${
        node.kind === 'category' ? 'min-w-[224px] max-w-[260px]' : 'min-w-[176px] max-w-[230px]'
      } ${
        selected || isFocusedBranch
          ? 'ring-2 ring-[#B85D38]/75 border-[#B85D38]'
          : 'border-[#E6E0D6]'
      }`}
      style={{
        borderLeftWidth: node.shape !== 'pill' ? '3.5px' : undefined,
        borderLeftColor: node.shape !== 'pill' ? node.color : undefined,
      }}
    >
      <Handle
        type="source"
        position={Position.Top}
        id="t"
        className="!w-2.5 !h-2.5 !bg-[#D2C9BC] hover:!bg-[#B85D38] !border-2 !border-white transition-colors"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="r"
        className="!w-2.5 !h-2.5 !bg-[#D2C9BC] hover:!bg-[#B85D38] !border-2 !border-white transition-colors"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b"
        className="!w-2.5 !h-2.5 !bg-[#D2C9BC] hover:!bg-[#B85D38] !border-2 !border-white transition-colors"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l"
        className="!w-2.5 !h-2.5 !bg-[#D2C9BC] hover:!bg-[#B85D38] !border-2 !border-white transition-colors"
      />

      <div className="flex items-start gap-2.5">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-transform duration-200 group-hover:scale-105"
          style={{ backgroundColor: `${node.color}16`, color: node.color }}
        >
          <IconRenderer name={node.icon} className="w-4 h-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 w-full">
            <span
              style={{ fontSize: `${labelFontSize}px` }}
              className={`font-semibold text-[#1C1917] leading-snug group-hover:text-[#B85D38] transition-colors ${
                isZoomedOut ? 'line-clamp-2' : 'truncate'
              }`}
            >
              {node.title}
            </span>
          </div>

          {/* Mini Progress Bar when node has tasks */}
          {totalTasks > 0 && (
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex-1 h-1 rounded-full bg-[#F3EFE9] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%`, backgroundColor: node.color }}
                />
              </div>
              <span className="text-[9px] font-mono-num text-[#8A8279]">{progressPct}%</span>
            </div>
          )}

          <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-[#8A8279]">
            {openTaskCount > 0 && (
              <span className="font-mono-num px-1.5 py-0.5 rounded-md bg-[#F5F2EC] text-[#57534E]">
                {openTaskCount} open
              </span>
            )}
            {childCount > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand(node.id);
                }}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md hover:bg-[#F5F2EC] text-[#57534E] transition-colors"
                title={node.isExpanded ? 'Collapse branches' : 'Expand branches'}
              >
                {node.isExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span className="font-mono-num">{childCount}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Hover Quick Actions */}
      <div className="absolute -top-3.5 right-2 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150 flex items-center gap-0.5 bg-white border border-[#E6E0D6] rounded-lg px-1 py-0.5 shadow-md">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAddChild(node);
          }}
          title="Add nested subcategory"
          className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#1C1917] transition-colors"
        >
          <Plus className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAddTask(node);
          }}
          title="Quick add task to this node"
          className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#4A7856] transition-colors"
        >
          <ListPlus className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFocusBranch(node);
          }}
          title="Focus / Isolate branch"
          className={`p-1 rounded-md hover:bg-[#F5F2EC] transition-colors ${
            isFocusedBranch ? 'text-[#B85D38]' : 'text-[#57534E] hover:text-[#1C1917]'
          }`}
        >
          <Focus className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onCustomize(node);
          }}
          title="Customize node"
          className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#1C1917] transition-colors"
        >
          <Palette className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
