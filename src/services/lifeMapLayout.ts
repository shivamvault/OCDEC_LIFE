import type { LifeNode, ScratchBoardEdge, ScratchBoardNode } from '../types/models';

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

function getScratchNodeBox(node: ScratchBoardNode): BoxSize {
  if (node.width && node.height) return { w: node.width, h: node.height };
  if (node.kind === 'center') return { w: node.width ?? 210, h: node.height ?? 72 };
  if (node.kind === 'sticky') return { w: node.width ?? 175, h: node.height ?? (node.content ? 96 : 56) };
  if (node.kind === 'checklist') return { w: node.width ?? 195, h: node.height ?? 92 };
  if (node.kind === 'link') return { w: node.width ?? 185, h: node.height ?? 64 };
  return { w: node.width ?? 155, h: node.height ?? (node.content ? 72 : 44) };
}

/**
 * Returns each node's BFS depth from the center hub (0 = center, 1 = main parts, 2 = subparts, ...).
 */
export function getScratchNodeDepths(
  nodes: ScratchBoardNode[],
  edges: ScratchBoardEdge[]
): Map<string, number> {
  const center = nodes.find((n) => n.kind === 'center') ?? nodes[0];
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.sourceId, [...(adj.get(e.sourceId) ?? []), e.targetId]);
    adj.set(e.targetId, [...(adj.get(e.targetId) ?? []), e.sourceId]);
  }
  const depth = new Map<string, number>();
  if (!center) return depth;
  const q: string[] = [center.id];
  depth.set(center.id, 0);
  while (q.length > 0) {
    const curr = q.shift()!;
    const d = depth.get(curr)!;
    for (const nextId of adj.get(curr) ?? []) {
      if (!depth.has(nextId)) {
        depth.set(nextId, d + 1);
        q.push(nextId);
      }
    }
  }
  return depth;
}

/**
 * Returns the IDs of `nodeId` and all its outward sub-branches (relative to the center hub).
 */
export function getScratchSubtreeIds(
  nodeId: string,
  nodes: ScratchBoardNode[],
  edges: ScratchBoardEdge[]
): Set<string> {
  const center = nodes.find((n) => n.kind === 'center') ?? nodes[0];
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.sourceId, [...(adj.get(e.sourceId) ?? []), e.targetId]);
    adj.set(e.targetId, [...(adj.get(e.targetId) ?? []), e.sourceId]);
  }

  // Compute BFS depth from center so we always know parent -> child direction
  const depth = new Map<string, number>();
  if (center) {
    const q: string[] = [center.id];
    depth.set(center.id, 0);
    while (q.length > 0) {
      const curr = q.shift()!;
      const d = depth.get(curr)!;
      for (const nextId of adj.get(curr) ?? []) {
        if (!depth.has(nextId)) {
          depth.set(nextId, d + 1);
          q.push(nextId);
        }
      }
    }
  }

  const subtree = new Set<string>([nodeId]);
  const walk: string[] = [nodeId];
  const rootInCenterTree = depth.has(nodeId);

  while (walk.length > 0) {
    const curr = walk.shift()!;
    const currD = depth.get(curr) ?? 0;
    for (const nextId of adj.get(curr) ?? []) {
      if (subtree.has(nextId)) continue;
      if (!rootInCenterTree || (depth.get(nextId) ?? -1) > currD) {
        subtree.add(nextId);
        walk.push(nextId);
      }
    }
  }
  return subtree;
}

/**
 * Computes an overlap-free radial/tree Tidy Map layout for Temp Board tiles & sticky notes,
 * preserving each user-positioned branch's direction and distance as the anchor for its sub-branches.
 */
export function computeTidyScratchBoardLayout(
  nodes: ScratchBoardNode[],
  edges: ScratchBoardEdge[]
): ScratchBoardNode[] {
  if (nodes.length === 0) return nodes;
  const center = nodes.find((n) => n.kind === 'center') ?? nodes[0];

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.sourceId, [...(adj.get(e.sourceId) ?? []), e.targetId]);
    adj.set(e.targetId, [...(adj.get(e.targetId) ?? []), e.sourceId]);
  }

  // BFS spanning tree from center node
  const visited = new Set<string>([center.id]);
  const childrenByParent = new Map<string, ScratchBoardNode[]>();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const queue: string[] = [center.id];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const neighbors = adj.get(curr) ?? [];
    for (const nextId of neighbors) {
      if (!visited.has(nextId) && nodeById.has(nextId)) {
        visited.add(nextId);
        const list = childrenByParent.get(curr) ?? [];
        list.push(nodeById.get(nextId)!);
        childrenByParent.set(curr, list);
        queue.push(nextId);
      }
    }
  }

  // Attach any disconnected floating nodes to center so everything is tidied neatly
  const floating = nodes.filter((n) => !visited.has(n.id));
  if (floating.length > 0) {
    childrenByParent.set(center.id, [...(childrenByParent.get(center.id) ?? []), ...floating]);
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

  const placed: Array<{ node: ScratchBoardNode; x: number; y: number; w: number; h: number }> = [];
  const centerBox = getScratchNodeBox(center);
  const centerCx = center.position.x + centerBox.w / 2;
  const centerCy = center.position.y + centerBox.h / 2;
  placed.push({
    node: center,
    x: centerCx - centerBox.w / 2,
    y: centerCy - centerBox.h / 2,
    ...centerBox,
  });

  // Preserve the user's current angular order around parent nodes
  const angleOf = (n: ScratchBoardNode, refCx: number, refCy: number) => {
    const b = getScratchNodeBox(n);
    return Math.atan2(n.position.y + b.h / 2 - refCy, n.position.x + b.w / 2 - refCx);
  };

  const topLevel = [...(childrenByParent.get(center.id) ?? [])].sort(
    (a, b) => angleOf(a, centerCx, centerCy) - angleOf(b, centerCx, centerCy)
  );
  const totalWeight = topLevel.reduce((acc, k) => acc + getWeight(k.id), 0) || 1;

  const placeChildren = (
    parentId: string,
    parentCx: number,
    parentCy: number,
    origParentCx: number,
    origParentCy: number,
    aStart: number,
    aEnd: number,
    depth: number
  ) => {
    const kids = [...(childrenByParent.get(parentId) ?? [])].sort(
      (a, b) => angleOf(a, origParentCx, origParentCy) - angleOf(b, origParentCx, origParentCy)
    );
    if (kids.length === 0) return;
    const span = aEnd - aStart;
    const sumW = kids.reduce((acc, k) => acc + getWeight(k.id), 0) || 1;
    let cursor = aStart;

    for (const child of kids) {
      const w = getWeight(child.id);
      const frac = w / sumW;
      const childSpan = span * frac;
      const angle = cursor + childSpan / 2;
      const dist = depth === 2 ? 275 : 230;
      const cx = parentCx + Math.cos(angle) * dist;
      const cy = parentCy + Math.sin(angle) * dist;
      const box = getScratchNodeBox(child);
      placed.push({ node: child, x: cx - box.w / 2, y: cy - box.h / 2, ...box });
      const origChildCx = child.position.x + box.w / 2;
      const origChildCy = child.position.y + box.h / 2;
      placeChildren(
        child.id,
        cx,
        cy,
        origChildCx,
        origChildCy,
        angle - Math.min(Math.PI * 0.42, childSpan * 0.8),
        angle + Math.min(Math.PI * 0.42, childSpan * 0.8),
        depth + 1
      );
      cursor += childSpan;
    }
  };

  // Preserve each user-positioned branch's own angle & distance (with a clean minimum spacing)
  const minRingRx = Math.max(250, topLevel.length * 38);
  const minRingRy = Math.max(195, topLevel.length * 30);

  for (const child of topLevel) {
    const box = getScratchNodeBox(child);
    const origCx = child.position.x + box.w / 2;
    const origCy = child.position.y + box.h / 2;
    const rawDx = origCx - centerCx;
    const rawDy = origCy - centerCy;
    const rawDist = Math.hypot(rawDx, rawDy);
    const angle = angleOf(child, centerCx, centerCy);

    // Keep user's placed distance if they moved the branch outward; otherwise ensure minimum ring clearance
    const minDirDist = Math.hypot(Math.cos(angle) * minRingRx, Math.sin(angle) * minRingRy);
    const dist = Math.max(minDirDist, rawDist);
    const cx = centerCx + Math.cos(angle) * dist;
    const cy = centerCy + Math.sin(angle) * dist;

    placed.push({ node: child, x: cx - box.w / 2, y: cy - box.h / 2, ...box });
    const w = getWeight(child.id);
    const sector = (Math.PI * 2 * w) / totalWeight;
    const childHalf = Math.min(Math.PI * 0.45, Math.max(0.45, sector * 0.95));
    placeChildren(child.id, cx, cy, origCx, origCy, angle - childHalf, angle + childHalf, 2);
  }

  // Iterative AABB separation pass to guarantee zero overlap
  const SGAP_X = 42;
  const SGAP_Y = 34;
  for (let iter = 0; iter < 55; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const aCx = a.x + a.w / 2;
        const aCy = a.y + a.h / 2;
        const bCx = b.x + b.w / 2;
        const bCy = b.y + b.h / 2;

        const dx = bCx - aCx;
        const dy = bCy - aCy;
        const minW = (a.w + b.w) / 2 + SGAP_X;
        const minH = (a.h + b.h) / 2 + SGAP_Y;
        const overlapX = minW - Math.abs(dx);
        const overlapY = minH - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const sign = dx >= 0 ? 1 : -1;
            if (a.node.id === center.id) {
              b.x += overlapX * sign;
            } else if (b.node.id === center.id) {
              a.x -= overlapX * sign;
            } else {
              const half = Math.ceil(overlapX / 2);
              a.x -= half * sign;
              b.x += half * sign;
            }
          } else {
            const sign = dy >= 0 ? 1 : -1;
            if (a.node.id === center.id) {
              b.y += overlapY * sign;
            } else if (b.node.id === center.id) {
              a.y -= overlapY * sign;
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

  const posMap = new Map(placed.map((p) => [p.node.id, { x: Math.round(p.x), y: Math.round(p.y) }]));
  return nodes.map((n) => ({
    ...n,
    position: posMap.get(n.id) ?? n.position,
  }));
}
