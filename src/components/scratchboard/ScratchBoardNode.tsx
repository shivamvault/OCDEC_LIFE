import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import {
  Check,
  CheckSquare,
  ExternalLink,
  Link as LinkIcon,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ScratchBoardNode } from '../../types/models';

export interface ScratchNodeData extends Record<string, unknown> {
  item: ScratchBoardNode;
  onSpawnConnected: (fromNode: ScratchBoardNode, kind: ScratchBoardNode['kind']) => void;
  onUpdateNode: (id: string, updates: Partial<ScratchBoardNode>) => void;
  onDeleteNode: (id: string) => void;
  onCustomizeNode: (item: ScratchBoardNode) => void;
}

const STICKY_BG: Record<string, string> = {
  '#1C1917': '#F5F2EC',
  '#B85D38': '#FDF0EA',
  '#4A7856': '#EDF5EF',
  '#43647D': '#EDF3F7',
  '#B58333': '#FBF5E6',
  '#A94D4D': '#FAEEEE',
};

function FourSideHandles({ isCenter = false }: { isCenter?: boolean }) {
  const cls = isCenter
    ? '!bg-[#B85D38] !w-2.5 !h-2.5 !border-2 !border-[#1C1917]'
    : '!w-2.5 !h-2.5 !bg-[#D2C9BC] hover:!bg-[#B85D38] !border-2 !border-white transition-colors';

  return (
    <>
      <Handle type="source" position={Position.Top} id="t" className={cls} />
      <Handle type="source" position={Position.Right} id="r" className={cls} />
      <Handle type="source" position={Position.Bottom} id="b" className={cls} />
      <Handle type="source" position={Position.Left} id="l" className={cls} />
    </>
  );
}

function AutoGrowTextarea({
  value,
  onChange,
  onDone,
  placeholder,
  className,
  style,
}: {
  value: string;
  onChange: (val: string) => void;
  onDone: () => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(44, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={2}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onDone();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      placeholder={placeholder}
      style={style}
      className={className}
    />
  );
}

export function ScratchBoardNodeComponent({ data, selected }: NodeProps) {
  const { item, onSpawnConnected, onUpdateNode, onDeleteNode, onCustomizeNode } =
    data as ScratchNodeData;
  const [newCheck, setNewCheck] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Exit edit mode when node is deselected
  useEffect(() => {
    if (!selected && isEditing) {
      setIsEditing(false);
    }
  }, [selected, isEditing]);

  const resizer = (
    <NodeResizer
      isVisible={Boolean(selected)}
      minWidth={170}
      minHeight={76}
      lineStyle={{ borderColor: '#B85D38', borderWidth: 1.5 }}
      handleStyle={{
        width: 8,
        height: 8,
        borderRadius: 3,
        backgroundColor: '#B85D38',
        border: '1.5px solid #FFFFFF',
      }}
      onResizeEnd={(_, params) => {
        onUpdateNode(item.id, {
          width: Math.round(params.width),
          height: Math.round(params.height),
        });
      }}
    />
  );

  const quickBar = (
    <div
      className={`absolute -top-3.5 right-2 transition-all duration-150 flex items-center gap-0.5 bg-white border border-[#E6E0D6] rounded-lg px-1 py-0.5 shadow-md z-10 ${
        isEditing
          ? 'opacity-100 translate-y-0'
          : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsEditing((v) => !v);
        }}
        title={isEditing ? 'Finish editing' : 'Edit tile content'}
        className={`p-1 rounded-md transition-colors ${
          isEditing
            ? 'bg-[#4A7856] text-white hover:opacity-90'
            : 'hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#B85D38]'
        }`}
      >
        {isEditing ? <Check className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSpawnConnected(item, 'tile');
        }}
        title="Connect new tile"
        className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#1C1917]"
      >
        <Plus className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSpawnConnected(item, 'sticky');
        }}
        title="Connect sticky note"
        className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#B58333]"
      >
        <StickyNote className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCustomizeNode(item);
        }}
        title="Customize"
        className="p-1 rounded-md hover:bg-[#F5F2EC] text-[#57534E] hover:text-[#1C1917]"
      >
        <Palette className="w-3 h-3" />
      </button>
      {item.kind !== 'center' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteNode(item.id);
          }}
          title="Delete"
          className="p-1 rounded-md hover:bg-[#FAEEEE] text-[#8A8279] hover:text-[#A94D4D]"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}
    </div>
  );

  // CENTER NODE
  if (item.kind === 'center') {
    return (
      <div
        style={{
          width: item.width ?? 'auto',
          minWidth: 215,
          maxWidth: item.width ? undefined : 320,
          minHeight: item.height ?? 84,
        }}
        className={`group relative bg-[#1C1917] text-[#FAF8F5] rounded-2xl px-5 py-4 shadow-[0_14px_36px_-8px_rgba(28,25,23,0.4)] border transition-all ${
          selected ? 'border-[#B85D38] ring-4 ring-[#B85D38]/20' : 'border-[#3A3530]'
        }`}
      >
        {resizer}
        <FourSideHandles isCenter />
        {quickBar}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B85D38] flex items-center justify-center text-white shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <input
                autoFocus
                value={item.title}
                onChange={(e) => onUpdateNode(item.id, { title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') setIsEditing(false);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="nodrag bg-white/10 rounded-lg px-2 py-0.5 font-serif-display text-2xl leading-none text-[#FAF8F5] outline-none w-full"
              />
            ) : (
              <div className="font-serif-display text-2xl leading-tight text-[#FAF8F5] break-words">
                {item.title || 'Central Idea'}
              </div>
            )}
            <p className="text-[10px] text-[#C7BFB4] mt-1">Center Hub · Hover for Pen &amp; Branch</p>
          </div>
        </div>
      </div>
    );
  }

  // SMALL STICKY NOTE (Auto-sizes to content; Pen enables editing)
  if (item.kind === 'sticky') {
    return (
      <div
        style={{
          width: item.width ?? 'auto',
          minWidth: 190,
          maxWidth: item.width ? undefined : 300,
          minHeight: item.height ?? 110,
          backgroundColor: STICKY_BG[item.color] ?? '#FBF5E6',
          borderColor: selected ? '#B85D38' : `${item.color}45`,
        }}
        className={`group relative rounded-2xl border-2 p-3.5 shadow-sm transition-all flex flex-col ${
          selected ? 'ring-2 ring-[#B85D38]/25 shadow-md' : ''
        }`}
      >
        {resizer}
        <FourSideHandles />
        {quickBar}
        <div className="flex items-center gap-1.5 mb-1.5">
          <StickyNote className="w-3 h-3 shrink-0" style={{ color: item.color }} />
          {isEditing ? (
            <input
              autoFocus
              value={item.title}
              onChange={(e) => onUpdateNode(item.id, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsEditing(false);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              placeholder="Sticky title..."
              style={{ color: '#1C1917' }}
              className="nodrag bg-black/5 rounded px-1.5 py-0.5 text-[11px] font-semibold !text-[#1C1917] placeholder:!text-[#6B6257] outline-none w-full"
            />
          ) : (
            <div
              style={{ color: '#1C1917' }}
              className="text-[11px] font-semibold !text-[#1C1917] break-words flex-1"
            >
              {item.title || 'Sticky Note'}
            </div>
          )}
        </div>
        {isEditing ? (
          <AutoGrowTextarea
            value={item.content ?? ''}
            onChange={(val) => onUpdateNode(item.id, { content: val })}
            onDone={() => setIsEditing(false)}
            placeholder="Jot a quick thought..."
            style={{ color: '#1C1917' }}
            className="nodrag w-full bg-black/5 rounded-lg p-1.5 text-xs !text-[#1C1917] placeholder:!text-[#6B6257] outline-none resize-none leading-relaxed overflow-hidden"
          />
        ) : (
          <div
            style={{ color: '#1C1917' }}
            className="text-xs !text-[#1C1917] leading-relaxed whitespace-pre-wrap break-words"
          >
            {item.content?.trim() ? (
              item.content
            ) : (
              <span style={{ color: '#6B6257' }} className="italic">
                Click the pen icon to edit...
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  // CHECKLIST CARD (Auto-sizes to all items without cropping)
  if (item.kind === 'checklist') {
    const list = item.checklistItems ?? [];
    return (
      <div
        style={{
          width: item.width ?? 'auto',
          minWidth: 215,
          maxWidth: item.width ? undefined : 320,
          minHeight: item.height ?? 110,
          borderTopWidth: '3.5px',
          borderTopColor: item.color,
        }}
        className={`group relative bg-white rounded-2xl border p-3.5 shadow-sm space-y-2 flex flex-col ${
          selected ? 'ring-2 ring-[#B85D38]/60 border-[#B85D38]' : 'border-[#E6E0D6]'
        }`}
      >
        {resizer}
        <FourSideHandles />
        {quickBar}
        <div className="flex items-center gap-1.5">
          <CheckSquare className="w-3.5 h-3.5 shrink-0" style={{ color: item.color }} />
          {isEditing ? (
            <input
              autoFocus
              value={item.title}
              onChange={(e) => onUpdateNode(item.id, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsEditing(false);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="nodrag bg-[#FAF8F5] rounded px-1.5 py-0.5 text-xs font-semibold text-[#1C1917] outline-none w-full"
            />
          ) : (
            <div className="text-xs font-semibold text-[#1C1917] break-words flex-1">
              {item.title || 'Checklist'}
            </div>
          )}
        </div>

        <div className="space-y-1">
          {list.map((c) => (
            <label
              key={c.id}
              onPointerDown={(e) => e.stopPropagation()}
              className="nodrag flex items-start gap-1.5 text-[11px] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={c.done}
                onChange={() =>
                  onUpdateNode(item.id, {
                    checklistItems: list.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)),
                  })
                }
                className="accent-[#4A7856] mt-0.5 shrink-0"
              />
              <span className={`break-words ${c.done ? 'line-through text-[#A8A29E]' : 'text-[#1C1917]'}`}>
                {c.text}
              </span>
            </label>
          ))}
        </div>

        {isEditing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCheck.trim()) return;
              onUpdateNode(item.id, {
                checklistItems: [...list, { id: crypto.randomUUID(), text: newCheck.trim(), done: false }],
              });
              setNewCheck('');
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="nodrag flex gap-1 pt-0.5"
          >
            <input
              value={newCheck}
              onChange={(e) => setNewCheck(e.target.value)}
              placeholder="Add item..."
              className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[#E6E0D6] text-[10px] outline-none"
            />
            <button type="submit" className="px-2 py-1 rounded-lg bg-[#F3EFE9] text-[10px] font-medium shrink-0">
              +
            </button>
          </form>
        )}
      </div>
    );
  }

  // LINK / BOOKMARK CARD
  if (item.kind === 'link') {
    return (
      <div
        style={{
          width: item.width ?? 'auto',
          minWidth: 205,
          maxWidth: item.width ? undefined : 320,
          minHeight: item.height ?? 84,
          borderLeftWidth: '3.5px',
          borderLeftColor: item.color,
        }}
        className={`group relative bg-white rounded-xl border p-3 shadow-sm space-y-1.5 ${
          selected ? 'ring-2 ring-[#B85D38]/60 border-[#B85D38]' : 'border-[#E6E0D6]'
        }`}
      >
        {resizer}
        <FourSideHandles />
        {quickBar}
        <div className="flex items-center gap-1.5">
          <LinkIcon className="w-3.5 h-3.5 shrink-0" style={{ color: item.color }} />
          {isEditing ? (
            <input
              autoFocus
              value={item.title}
              onChange={(e) => onUpdateNode(item.id, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsEditing(false);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="nodrag bg-[#FAF8F5] rounded px-1.5 py-0.5 text-xs font-semibold text-[#1C1917] outline-none flex-1 min-w-0"
            />
          ) : (
            <div className="text-xs font-semibold text-[#1C1917] break-words flex-1 min-w-0">
              {item.title || 'Resource Link'}
            </div>
          )}
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              onPointerDown={(e) => e.stopPropagation()}
              className="nodrag p-1 rounded hover:bg-[#FAF8F5] text-[#43647D] shrink-0"
              title="Open link"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        {isEditing ? (
          <input
            value={item.url ?? ''}
            onChange={(e) => onUpdateNode(item.id, { url: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Enter') setIsEditing(false);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            placeholder="https://..."
            className="nodrag w-full text-[10px] font-mono-num text-[#8A8279] bg-[#FAF8F5] px-2 py-1 rounded-lg outline-none"
          />
        ) : (
          <div className="text-[10px] font-mono-num text-[#8A8279] break-all">
            {item.url || 'Click pen to add URL'}
          </div>
        )}
      </div>
    );
  }

  // DEFAULT IDEA / DOT TILE (Auto-sizes to content; Pen enables editing)
  return (
    <div
      style={{
        width: item.width ?? 'auto',
        minWidth: 185,
        maxWidth: item.width ? undefined : 320,
        minHeight: item.height ?? 78,
        borderLeftWidth: '3.5px',
        borderLeftColor: item.color,
      }}
      className={`group relative bg-white rounded-xl border px-3.5 py-2.5 shadow-sm ${
        selected ? 'ring-2 ring-[#B85D38]/60 border-[#B85D38]' : 'border-[#E6E0D6]'
      }`}
    >
      {resizer}
      <FourSideHandles />
      {quickBar}
      <div className="flex items-start gap-2">
        <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-1" style={{ backgroundColor: item.color }} />
        {isEditing ? (
          <input
            autoFocus
            value={item.title}
            onChange={(e) => onUpdateNode(item.id, { title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setIsEditing(false);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="nodrag bg-[#FAF8F5] rounded px-1.5 py-0.5 text-xs font-semibold text-[#1C1917] outline-none w-full"
          />
        ) : (
          <div className="text-xs font-semibold text-[#1C1917] break-words flex-1">
            {item.title || 'Idea Tile'}
          </div>
        )}
      </div>
      {isEditing ? (
        <AutoGrowTextarea
          value={item.content ?? ''}
          onChange={(val) => onUpdateNode(item.id, { content: val })}
          onDone={() => setIsEditing(false)}
          placeholder="Add note..."
          className="nodrag mt-1.5 w-full bg-[#FAF8F5] rounded-lg p-1.5 text-[11px] text-[#57534E] outline-none resize-none leading-relaxed overflow-hidden"
        />
      ) : (
        item.content?.trim() && (
          <div className="mt-1 text-[11px] text-[#6E675F] whitespace-pre-wrap break-words leading-relaxed">
            {item.content}
          </div>
        )
      )}
    </div>
  );
}
