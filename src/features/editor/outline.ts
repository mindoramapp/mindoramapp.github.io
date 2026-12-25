// The map as an indented list: which lines it has and what moving a line does to the branches.
// Only the order and the ends of the tree lines change here; positions are up to the map.
import type { Edge, Node } from "reactflow";
import { handlesForSide } from "@/lib/layout";
import type { MindNodeData } from "@/store/maps";

type Side = "left" | "right" | "top" | "bottom";
const isTree = (edge: Edge) => edge.data?.kind !== "graph";

/** The line that hangs a topic on its parent (a topic keeps a single one). */
export const parentEdge = (edges: Edge[], id: string) =>
  edges.find((edge) => isTree(edge) && edge.target === id);

export const childIds = (edges: Edge[], id: string) =>
  edges.filter((edge) => isTree(edge) && edge.source === id).map((edge) => edge.target);

export interface OutlineRow {
  id: string;
  depth: number;
  children: number;
  data: MindNodeData;
  /** Place among the siblings, from 1. */
  position: number;
  siblings: number;
}

/** The visible lines in order, from `topId` or from the central idea and any loose topics. */
export function outlineRows(
  nodes: Node<MindNodeData>[],
  edges: Edge[],
  topId?: string | null,
): OutlineRow[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const edge of edges) {
    if (!isTree(edge) || hasParent.has(edge.target)) continue;
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    hasParent.add(edge.target);
    const list = children.get(edge.source);
    if (list) list.push(edge.target);
    else children.set(edge.source, [edge.target]);
  }
  const tops =
    topId && byId.has(topId)
      ? [topId]
      : nodes
          .filter((node) => node.data.isRoot || !hasParent.has(node.id))
          .sort((a, b) => Number(Boolean(b.data.isRoot)) - Number(Boolean(a.data.isRoot)))
          .map((node) => node.id);

  const rows: OutlineRow[] = [];
  const seen = new Set<string>();
  const walk = (list: string[], depth: number) =>
    list.forEach((id, index) => {
      if (seen.has(id)) return; // a malformed map with a cycle must not loop forever
      seen.add(id);
      const { data } = byId.get(id)!;
      const below = children.get(id) ?? [];
      rows.push({
        id,
        depth,
        children: below.length,
        data,
        position: index + 1,
        siblings: list.length,
      });
      if (!data.collapsed) walk(below, depth + 1);
    });
  walk(tops, 0);
  return rows;
}

/** Turns a line, and everything after it, to the given side. */
function turnBranch(edges: Edge[], topEdgeId: string, side: Side): Edge[] {
  const turned = new Set<string>();
  const queue = [topEdgeId];
  while (queue.length) {
    const edgeId = queue.pop()!;
    if (turned.has(edgeId)) continue;
    turned.add(edgeId);
    const target = edges.find((edge) => edge.id === edgeId)?.target;
    for (const edge of edges) if (isTree(edge) && edge.source === target) queue.push(edge.id);
  }
  return edges.map((edge) =>
    turned.has(edge.id)
      ? { ...edge, ...handlesForSide(side), data: { ...edge.data, treeSide: side } }
      : edge,
  );
}

/** Puts `edge` right after the line of `afterId`, or before every line of its parent (null). */
export function insertEdge(edges: Edge[], edge: Edge, afterId: string | null): Edge[] {
  const at = afterId
    ? edges.findIndex((item) => isTree(item) && item.target === afterId) + 1
    : edges.findIndex((item) => isTree(item) && item.source === edge.source);
  if (at < 0 || (afterId && at === 0)) return [...edges, edge];
  return [...edges.slice(0, at), edge, ...edges.slice(at)];
}

/** Hangs a branch on another parent, right after `afterId`. */
function rehang(edges: Edge[], line: Edge, parentId: string, afterId: string | null, side: Side) {
  const moved: Edge = { ...line, source: parentId };
  const next = insertEdge(
    edges.filter((edge) => edge !== line),
    moved,
    afterId,
  );
  return line.data?.treeSide === side ? next : turnBranch(next, line.id, side);
}

/** Tab: the topic becomes the last child of the one just above it, at the same level. */
export function indentTopic(edges: Edge[], id: string): Edge[] | null {
  const line = parentEdge(edges, id);
  if (!line) return null;
  const siblings = childIds(edges, line.source);
  const above = siblings[siblings.indexOf(id) - 1];
  if (!above) return null;
  const side: Side = parentEdge(edges, above)?.data?.treeSide ?? line.data?.treeSide ?? "right";
  return rehang(edges, line, above, childIds(edges, above).at(-1) ?? null, side);
}

/** Shift+Tab: the topic leaves its parent and goes right after it. */
export function outdentTopic(edges: Edge[], id: string): Edge[] | null {
  const line = parentEdge(edges, id);
  const parentLine = line && parentEdge(edges, line.source);
  if (!line || !parentLine) return null;
  const side: Side = parentLine.data?.treeSide ?? line.data?.treeSide ?? "right";
  return rehang(edges, line, parentLine.source, line.source, side);
}

/** Alt+↑ / Alt+↓: trades places with the sibling before or after. */
export function shiftTopic(edges: Edge[], id: string, step: 1 | -1): Edge[] | null {
  const line = parentEdge(edges, id);
  if (!line) return null;
  const siblings = childIds(edges, line.source);
  const other = siblings[siblings.indexOf(id) + step];
  if (!other) return null;
  const otherLine = parentEdge(edges, other)!;
  return edges.map((edge) => (edge === line ? otherLine : edge === otherLine ? line : edge));
}
