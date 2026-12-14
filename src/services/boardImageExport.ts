import type { LifeEdge, LifeNode, ScratchBoardEdge, ScratchBoardNode } from '../types/models';

const STICKY_BG: Record<string, string> = {
  '#1C1917': '#F5F2EC',
  '#B85D38': '#FDF0EA',
  '#4A7856': '#EDF5EF',
  '#43647D': '#EDF3F7',
  '#B58333': '#FBF5E6',
  '#A94D4D': '#FAEEEE',
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function getHandlePoint(
  box: { x: number; y: number; w: number; h: number },
  side: 't' | 'r' | 'b' | 'l'
): { x: number; y: number } {
  if (side === 't') return { x: box.x + box.w / 2, y: box.y };
  if (side === 'r') return { x: box.x + box.w, y: box.y + box.h / 2 };
  if (side === 'b') return { x: box.x + box.w / 2, y: box.y + box.h };
  return { x: box.x, y: box.y + box.h / 2 };
}

function pickSides(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): { s: 't' | 'r' | 'b' | 'l'; t: 't' | 'r' | 'b' | 'l' } {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { s: 'r', t: 'l' } : { s: 'l', t: 'r' };
  }
  return dy >= 0 ? { s: 'b', t: 't' } : { s: 't', t: 'b' };
}

function drawCurvedEdge(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  sSide: 't' | 'r' | 'b' | 'l',
  tSide: 't' | 'r' | 'b' | 'l',
  color: string,
  dashed?: boolean,
  label?: string
) {
  const dist = Math.max(40, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.35);
  const offset = (pt: { x: number; y: number }, side: 't' | 'r' | 'b' | 'l') => {
    if (side === 't') return { x: pt.x, y: pt.y - dist };
    if (side === 'r') return { x: pt.x + dist, y: pt.y };
    if (side === 'b') return { x: pt.x, y: pt.y + dist };
    return { x: pt.x - dist, y: pt.y };
  };
  const c1 = offset(p1, sSide);
  const c2 = offset(p2, tSide);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  if (dashed) ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
  ctx.stroke();
  ctx.restore();

  if (label) {
    const mx = (p1.x + 3 * c1.x + 3 * c2.x + p2.x) / 8;
    const my = (p1.y + 3 * c1.y + 3 * c2.y + p2.y) / 8;
    ctx.save();
    ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    drawRoundRect(ctx, mx - tw / 2 - 6, my - 10, tw + 12, 20, 6);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E6E0D6';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#6E675F';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);
    ctx.restore();
  }
}

const EXPORT_TEXT_SCALE = {
  sm: { center: 16, title: 11, body: 10 },
  md: { center: 18, title: 12, body: 11 },
  lg: { center: 22, title: 15, body: 13 },
  xl: { center: 26, title: 18, body: 15 },
} as const;

function measureScratchBox(node: ScratchBoardNode, ctx: CanvasRenderingContext2D) {
  const ts = EXPORT_TEXT_SCALE[node.textSize ?? 'md'];
  const maxW = node.width ?? (node.kind === 'center' ? 240 : 260);
  const innerW = Math.max(90, maxW - 28);
  ctx.font =
    node.kind === 'center'
      ? `600 ${ts.center}px "Instrument Serif", Georgia, serif`
      : `600 ${ts.title}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const titleLines = wrapText(ctx, node.title || 'Idea', innerW);
  const titleMaxW = Math.max(...titleLines.map((l) => ctx.measureText(l).width), 60);

  let extraH = 0;
  let bodyLines: string[] = [];
  if (node.content?.trim()) {
    ctx.font = `400 ${ts.body}px "Plus Jakarta Sans", system-ui, sans-serif`;
    bodyLines = wrapText(ctx, node.content.trim(), innerW);
    extraH += bodyLines.length * (ts.body + 4) + 6;
  }
  if (node.kind === 'checklist' && node.checklistItems?.length) {
    extraH += node.checklistItems.length * (ts.body + 7) + 6;
  }
  if (node.kind === 'link' && node.url) {
    extraH += 16;
  }
  if (node.kind === 'center') {
    extraH += 16;
  }

  const autoW = Math.min(300, Math.max(120, Math.ceil(titleMaxW + (node.kind === 'center' ? 76 : 48))));
  const w = node.width ?? autoW;
  const lineH = (node.kind === 'center' ? ts.center : ts.title) + 4;
  const autoH = Math.max(node.kind === 'center' ? 68 : 40, titleLines.length * lineH + extraH + 20);
  const h = node.height ?? autoH;

  return { x: node.position.x, y: node.position.y, w, h, titleLines, bodyLines, ts };
}

export async function renderScratchBoardToPng(
  nodes: ScratchBoardNode[],
  edges: ScratchBoardEdge[],
  dark = false
): Promise<Blob> {
  const probe = document.createElement('canvas').getContext('2d')!;
  const boxes = new Map<string, ReturnType<typeof measureScratchBox>>();

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    const b = measureScratchBox(n, probe);
    boxes.set(n.id, b);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 320; maxY = 180;
  }

  const PAD = 64;
  const width = Math.max(480, Math.ceil(maxX - minX + PAD * 2));
  const height = Math.max(320, Math.ceil(maxY - minY + PAD * 2 + 24));
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Background + subtle dot grid
  ctx.fillStyle = dark ? '#0B110F' : '#FAF8F5';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : '#DCD5CA';
  for (let gx = 16; gx < width; gx += 22) {
    for (let gy = 16; gy < height; gy += 22) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const ox = PAD - minX;
  const oy = PAD - minY;

  // Draw edges
  for (const e of edges) {
    const a = boxes.get(e.sourceId);
    const b = boxes.get(e.targetId);
    if (!a || !b) continue;
    const sa = { x: a.x + ox, y: a.y + oy, w: a.w, h: a.h };
    const sb = { x: b.x + ox, y: b.y + oy, w: b.w, h: b.h };
    const auto = pickSides(sa, sb);
    const sSide = e.sourceHandle && e.sourceHandle !== 'auto' ? e.sourceHandle : auto.s;
    const tSide = e.targetHandle && e.targetHandle !== 'auto' ? e.targetHandle : auto.t;
    drawCurvedEdge(
      ctx,
      getHandlePoint(sa, sSide),
      getHandlePoint(sb, tSide),
      sSide,
      tSide,
      e.color ?? '#CFC7BA',
      e.dashed,
      e.label
    );
  }

  // Draw nodes
  for (const n of nodes) {
    const b = boxes.get(n.id)!;
    const x = b.x + ox;
    const y = b.y + oy;

    ctx.save();
    ctx.shadowColor = 'rgba(28,25,23,0.08)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    drawRoundRect(ctx, x, y, b.w, b.h, n.kind === 'center' || n.kind === 'sticky' ? 16 : 12);

    if (n.kind === 'center') {
      ctx.fillStyle = '#1C1917';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#3A3530';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (n.kind === 'sticky') {
      ctx.fillStyle = STICKY_BG[n.color] ?? '#FBF5E6';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `${n.color}55`;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = dark ? '#131C19' : '#FFFFFF';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : '#E6E0D6';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();

    // Accent bar or dot
    if (n.kind !== 'center' && n.kind !== 'sticky') {
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(x + 15, y + 18, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Clip text cleanly inside card
    ctx.save();
    drawRoundRect(ctx, x, y, b.w, b.h, 12);
    ctx.clip();

    const textX = n.kind === 'center' ? x + 16 : n.kind === 'sticky' ? x + 14 : x + 26;
    let textY = n.kind === 'center' ? y + 24 : y + 21;

    ctx.fillStyle =
      n.kind === 'center'
        ? '#FAF8F5'
        : n.kind === 'sticky'
          ? '#1C1917'
          : dark
            ? '#FAF8F5'
            : '#1C1917';
    ctx.font =
      n.kind === 'center'
        ? `600 ${b.ts.center}px Georgia, serif`
        : `600 ${b.ts.title}px "Plus Jakarta Sans", system-ui, sans-serif`;
    for (const line of b.titleLines) {
      ctx.fillText(line, textX, textY);
      textY += (n.kind === 'center' ? b.ts.center : b.ts.title) + 4;
    }

    if (b.bodyLines.length > 0) {
      ctx.fillStyle = n.kind === 'sticky' ? '#3A3530' : dark ? '#A8A29E' : '#6E675F';
      ctx.font = `400 ${b.ts.body}px "Plus Jakarta Sans", system-ui, sans-serif`;
      textY += 2;
      for (const line of b.bodyLines) {
        ctx.fillText(line, n.kind === 'sticky' ? x + 14 : x + 14, textY);
        textY += b.ts.body + 4;
      }
    }

    if (n.kind === 'checklist' && n.checklistItems?.length) {
      ctx.font = '400 11px "Plus Jakarta Sans", system-ui, sans-serif';
      for (const item of n.checklistItems) {
        ctx.fillStyle = item.done ? '#A8A29E' : dark ? '#FAF8F5' : '#1C1917';
        ctx.fillText(`${item.done ? '☑' : '☐'} ${item.text}`, x + 14, textY + 2);
        textY += 17;
      }
    }

    if (n.kind === 'link' && n.url) {
      ctx.fillStyle = '#43647D';
      ctx.font = '400 10px monospace';
      ctx.fillText(n.url, x + 14, textY + 2);
    }

    ctx.restore();
  }

  // Subtle watermark
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(28,25,23,0.35)';
  ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('OCDEC — Personal Life OS', width - 20, height - 14);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate PNG image'));
    }, 'image/png');
  });
}

export async function renderLifeMapToPng(
  nodes: LifeNode[],
  edges: LifeEdge[],
  dark = false
): Promise<Blob> {
  const active = nodes.filter((n) => !n.deletedAt);
  const mappedNodes: ScratchBoardNode[] = active.map((n) => ({
    id: n.id,
    kind: n.kind === 'root' ? 'center' : 'tile',
    title: n.title,
    content: n.description || undefined,
    color: n.color,
    position: n.position,
  }));
  const mappedEdges: ScratchBoardEdge[] = edges
    .filter((e) => !e.deletedAt)
    .map((e) => ({
      id: e.id,
      sourceId: e.sourceId,
      targetId: e.targetId,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      label: e.label,
      dashed: e.dashed,
      color: e.color,
    }));
  return renderScratchBoardToPng(mappedNodes, mappedEdges, dark);
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Clipboard image copy is not supported in this browser');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
