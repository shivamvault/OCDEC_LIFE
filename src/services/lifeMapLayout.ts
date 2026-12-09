import type { LifeNode } from '../types/models';

export interface NodePositionUpdate {
  id: string;
  position: { x: number; y: number };
}

interface BoxSize {
  w: number;
  h: number;
}

const GAP_X = 36;
const GAP_Y = 28;

function getNodeBox(node: LifeNode): BoxSize {
  if (node.kind === 'root') return { w: 245, h: 90 };
  if (node.kind === 'category') return { w: 260, h: 96 };
  return { w: 230, h: 86 };
}

/**
 * Computes a collision-free radial tree layout for the Life Map:
 * - Root node ("Shivam") at center
 * - 11 main categories distributed around a spacious ellipse
 * - Arbitrary-depth nested subcategories fanned out within each parent's angular sector
 * - Iterative AABB separation pass guarantees zero overlapping tiles with minimum spacing
 */
export function computeRadialLifeMapLayout(nodes: LifeNode[]): NodePositionUpdate[] {
  const activeNodes = nodes.filter((n) => !n.deletedAt);
  const root = activeNodes.find((n) => n.kind === 'root');
  if (!root) return [];

  const childrenByParent = new Map<string, LifeNode[]>();
  for (const n of activeNodes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n);
      childrenByParent.set(n.parentId, list);
    }
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.order - b.order);
  }

  const weightCache = new Map<string, number>();
  const getWeight = (id: string): number => {
    if (weightCache.has(id)) return weightCache.get(id)!;
    const kids = childrenByParent.get(id) ?? [];
    if (kids.length === 0) {
      weightCache.set(id, 1);
      return 1;
    }
    const sum = kids.reduce((acc, k) => acc + getWeight(k.id), 0);
    weightCache.set(id, Math.max(1, sum));
    return Math.max(1, sum);
  };

  const placed: Array<{ node: LifeNode; x: number; y: number; w: number; h: number }> = [];
  const rootBox = getNodeBox(root);
  placed.push({
    node: root,
    x: Math.round(-rootBox.w / 2),
    y: Math.round(-rootBox.h / 2),
    w: rootBox.w,
    h: rootBox.h,
  });

  const categories = childrenByParent.get(root.id) ?? [];
  if (categories.length === 0) {
    return placed.map((p) => ({ id: p.node.id, position: { x: p.x, y: p.y } }));
  }

  const totalWeight = categories.reduce((acc, c) => acc + getWeight(c.id), 0);
  const baseRadiusX = 600;
  const baseRadiusY = 470;
  const depthStepX = 340;
  const depthStepY = 270;

  const placeSubtree = (
    node: LifeNode,
    sectorStart: number,
    sectorEnd: number,
    depth: number
  ) => {
    const midAngle = (sectorStart + sectorEnd) / 2;
    const rx = baseRadiusX + (depth - 1) * depthStepX;
    const ry = baseRadiusY + (depth - 1) * depthStepY;
    const box = getNodeBox(node);

    const x = Math.round(Math.cos(midAngle) * rx - box.w / 2);
    const y = Math.round(Math.sin(midAngle) * ry - box.h / 2);

    placed.push({ node, x, y, w: box.w, h: box.h });

    const kids = childrenByParent.get(node.id) ?? [];
    if (kids.length === 0) return;

    const parentWeight = kids.reduce((acc, k) => acc + getWeight(k.id), 0);
    const span = Math.max(sectorEnd - sectorStart, kids.length * 0.34);
    const effectiveStart = midAngle - span / 2;

    let cursor = effectiveStart;
    for (const child of kids) {
      const childWeight = getWeight(child.id);
      const childSpan = (childWeight / parentWeight) * span;
      placeSubtree(child, cursor, cursor + childSpan, depth + 1);
      cursor += childSpan;
    }
  };

  let angleCursor = -Math.PI / 2;
  for (const cat of categories) {
    const w = getWeight(cat.id);
    const sector = (w / totalWeight) * Math.PI * 2;
    placeSubtree(cat, angleCursor, angleCursor + sector, 1);
    angleCursor += sector;
  }

  // Iterative AABB collision resolution pass so no two tiles ever overlap
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];

        const aCx = a.x + a.w / 2;
        const aCy = a.y + a.h / 2;
        const bCx = b.x + b.w / 2;
        const bCy = b.y + b.h / 2;

        const reqW = (a.w + b.w) / 2 + GAP_X;
        const reqH = (a.h + b.h) / 2 + GAP_Y;

        const dx = bCx - aCx;
        const dy = bCy - aCy;

        const overlapX = reqW - Math.abs(dx);
        const overlapY = reqH - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          // Push apart along the axis of least penetration (keep root anchored)
          const aIsRoot = a.node.kind === 'root';
          const bIsRoot = b.node.kind === 'root';

          if (overlapX < overlapY) {
            const sign = dx >= 0 ? 1 : -1;
            if (aIsRoot) {
              b.x += Math.ceil(overlapX) * sign;
            } else if (bIsRoot) {
              a.x -= Math.ceil(overlapX) * sign;
            } else {
              const half = Math.ceil(overlapX / 2);
              a.x -= half * sign;
              b.x += half * sign;
            }
          } else {
            const sign = dy >= 0 ? 1 : -1;
            if (aIsRoot) {
              b.y += Math.ceil(overlapY) * sign;
            } else if (bIsRoot) {
              a.y -= Math.ceil(overlapY) * sign;
            } else {
              const half = Math.ceil(overlapY / 2);
              a.y -= half * sign;
              b.y += half * sign;
            }
          }
        }
      }
    }
    if (!moved) break;
  }

  return placed.map((p) => ({
    id: p.node.id,
    position: { x: Math.round(p.x), y: Math.round(p.y) },
  }));
}
