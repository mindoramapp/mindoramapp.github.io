// Walking through the map with the arrow keys: along the branch when there is one that way,
// otherwise to the closest topic in that direction.
import type { Edge, Node } from "reactflow";

export type Direction = "left" | "right" | "up" | "down";

export const directionOfKey = (key: string): Direction | null =>
  (({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" })[key] as
    Direction | undefined) ?? null;

/** Two balloons may touch or overlap a little and still be one beside the other. */
const TOLERANCE = 8;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const boxOf = (node: Node): Box => ({
  left: node.position.x,
  top: node.position.y,
  right: node.position.x + (node.width ?? 160),
  bottom: node.position.y + (node.height ?? 40),
});

/** Distance towards `direction` and sideways, or null when `to` isn't that way. */
function reach(from: Box, to: Box, direction: Direction) {
  const horizontal = direction === "left" || direction === "right";
  const ahead = {
    right: to.left - from.right,
    left: from.left - to.right,
    down: to.top - from.bottom,
    up: from.top - to.bottom,
  }[direction];
  if (ahead < -TOLERANCE) return null;
  const aside = horizontal
    ? Math.max(to.top - from.bottom, from.top - to.bottom, 0)
    : Math.max(to.left - from.right, from.left - to.right, 0);
  // Breaks ties between balloons that are equally in front.
  const offCenter = horizontal
    ? Math.abs((to.top + to.bottom - from.top - from.bottom) / 2)
    : Math.abs((to.left + to.right - from.left - from.right) / 2);
  return { ahead: Math.max(ahead, 0), aside, offCenter };
}

const axisOfEdge = (edge: Edge) =>
  edge.data?.treeSide === "top" || edge.data?.treeSide === "bottom" ? "vertical" : "horizontal";

/** The topic an arrow key leads to. `nodes` are only the ones on screen (nothing folded). */
export function neighborTopic(
  fromId: string,
  direction: Direction,
  nodes: Node[],
  edges: Edge[],
): string | null {
  const from = nodes.find((node) => node.id === fromId);
  if (!from) return null;
  const start = boxOf(from);
  const axis = direction === "left" || direction === "right" ? "horizontal" : "vertical";

  const related = new Set<string>();
  for (const edge of edges) {
    if (edge.data?.kind === "graph" || axisOfEdge(edge) !== axis) continue;
    if (edge.source === fromId) related.add(edge.target);
    if (edge.target === fromId) related.add(edge.source);
  }

  let best: { id: string; score: number; related: boolean } | null = null;
  for (const node of nodes) {
    if (node.id === fromId) continue;
    const way = reach(start, boxOf(node), direction);
    if (!way) continue;
    const isRelated = related.has(node.id);
    // Somebody else's topic has to be really that way, not just slightly past this one.
    if (!isRelated && way.aside > way.ahead) continue;
    if (best && best.related && !isRelated) continue;
    const score = isRelated
      ? way.offCenter + way.ahead / 1000
      : way.ahead + way.aside * 2.5 + way.offCenter / 100;
    if (!best || (isRelated && !best.related) || score < best.score)
      best = { id: node.id, score, related: isRelated };
  }
  return best?.id ?? null;
}
