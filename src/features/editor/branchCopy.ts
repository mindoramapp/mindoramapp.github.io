// Copying a branch: to repeat it in the same map, or to carry it to another one. Outside Mindora
// it pastes as an indented list.
import type { Edge, Node } from "reactflow";
import { parseMapObject, toJson } from "@/lib/export";
import { handlesForSide, layoutTree, type LayoutOrientation } from "@/lib/layout";
import type { MindMap, MindNodeData } from "@/store/maps";
import { childIds } from "./outline";
import { plainText } from "./richText";

type Topic = Node<MindNodeData>;
type Side = "left" | "right" | "top" | "bottom";

/** `nodes[0]` is the top of the branch; `edges` only has lines between its topics. */
export interface Branch {
  nodes: Topic[];
  edges: Edge[];
}

export const BRANCH_MIME = "application/x-mindora-branch";

/** What only the central idea of a map keeps. */
const MAP_SETTINGS = [
  "isRoot",
  "mapTheme",
  "edgeShape",
  "nodeStyle",
  "mapFont",
  "layout",
  "examDate",
] as const;

/** A topic with everything under it, as an ordinary branch (even when it is the central idea). */
export function branchOf(id: string, nodes: Topic[], edges: Edge[]): Branch | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (!byId.has(id)) return null;
  const ids = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const next = queue.shift()!;
    if (ids.has(next) || !byId.has(next)) continue;
    ids.add(next);
    queue.push(...childIds(edges, next));
  }
  return {
    nodes: [...ids].map((item) => {
      const node = byId.get(item)!;
      const data = { ...node.data };
      if (item === id) for (const setting of MAP_SETTINGS) delete data[setting];
      return { ...node, data };
    }),
    edges: edges.filter(
      (edge) => ids.has(edge.source) && ids.has(edge.target) && edge.target !== id,
    ),
  };
}

/** The same branch with new ids. */
export function cloneBranch({ nodes, edges }: Branch): Branch {
  const ids = new Map(nodes.map((node) => [node.id, crypto.randomUUID() as string]));
  return {
    nodes: nodes.map((node) => ({
      id: ids.get(node.id)!,
      type: "mind",
      position: { ...node.position },
      data: { ...node.data },
    })),
    edges: edges.map(({ sourceHandle, targetHandle, label, data, ...edge }) => ({
      id: `e-${crypto.randomUUID()}`,
      source: ids.get(edge.source)!,
      target: ids.get(edge.target)!,
      sourceHandle,
      targetHandle,
      label,
      data,
    })),
  };
}

export function branchToText({ nodes, edges }: Branch): string {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const lines: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string, depth: number) => {
    if (seen.has(id)) return;
    seen.add(id);
    const label = plainText(byId.get(id)!.data.label).replace(/\s+/g, " ").trim();
    lines.push("\t".repeat(depth) + (label || "Sem título"));
    for (const child of childIds(edges, id)) if (byId.has(child)) walk(child, depth + 1);
  };
  walk(nodes[0].id, 0);
  return lines.join("\n");
}

export const packBranch = (map: MindMap, { nodes, edges }: Branch) => toJson(map, nodes, edges);

/** Reads what came from the clipboard. Any page can write there, so it goes through the same
 *  cleaning as an imported file. */
export function unpackBranch(raw: string): Branch | null {
  if (!raw) return null;
  try {
    const { nodes, edges } = parseMapObject(JSON.parse(raw));
    const inside = new Set(nodes.map((node) => node.id));
    return branchOf(
      nodes[0].id,
      nodes,
      edges.filter((edge) => inside.has(edge.source) && inside.has(edge.target)),
    );
  } catch {
    return null;
  }
}

// The menu's "Colar ramo aqui" can't read the system clipboard, so the last copy stays here too.
let copied: { text: string; packed: string } | null = null;
const tidy = (text: string) => text.replace(/\r\n?/g, "\n").trim();

export const rememberCopy = (text: string, packed: string) => void (copied = { text, packed });
export const lastCopy = () => copied?.packed ?? null;
/** The whole branch, when the pasted text is the list it was copied as. */
export const copyBehindText = (text: string) =>
  copied && tidy(copied.text) === tidy(text) ? copied.packed : null;

/** Turns every line of a branch to one side, as its new parent grows. */
export const turnTo = (edges: Edge[], side: Side): Edge[] =>
  edges.map((edge) =>
    edge.data?.kind === "graph"
      ? edge
      : { ...edge, ...handlesForSide(side), data: { ...edge.data, treeSide: side } },
  );

/** A topic still being written was measured with less text than it will have. */
const widthOf = (node: Topic) => Math.max(node.width ?? 0, 180);
const heightOf = (node: Topic) => node.height ?? 44;

/** Topics as a small tree beside their parent, in line with the ones already there and after
 *  them. `edges` includes the lines to the parent. */
export function layOutBeside(
  parent: Topic,
  nodes: Topic[],
  edges: Edge[],
  siblings: Topic[],
  orientation: LayoutOrientation,
): Topic[] {
  const block = layoutTree([parent, ...nodes], edges, orientation).nodes;
  const laidParent = block.find((node) => node.id === parent.id) ?? parent;
  const placed = block.filter((node) => node.id !== parent.id);
  const top = placed.find((node) => node.id === nodes[0].id)!;
  let dx = parent.position.x - laidParent.position.x;
  let dy = parent.position.y - laidParent.position.y;
  if (siblings.length && orientation === "vertical") {
    dy = siblings.at(-1)!.position.y - top.position.y;
    dx =
      Math.max(...siblings.map((node) => node.position.x + widthOf(node))) +
      28 -
      Math.min(...placed.map((node) => node.position.x));
  } else if (siblings.length) {
    dx = siblings.at(-1)!.position.x - top.position.x;
    dy =
      Math.max(...siblings.map((node) => node.position.y + heightOf(node))) +
      28 -
      Math.min(...placed.map((node) => node.position.y));
  }
  return placed.map((node) => ({
    ...node,
    position: { x: node.position.x + dx, y: node.position.y + dy },
  }));
}

/** Slides a block, keeping its shape, past the topics already there. */
export function slideClear(
  block: Topic[],
  others: Topic[],
  orientation: LayoutOrientation,
): Topic[] {
  const step = orientation === "vertical" ? { x: 60, y: 0 } : { x: 0, y: 30 };
  const overlaps = (dx: number, dy: number) =>
    block.some((mine) =>
      others.some(
        (other) =>
          mine.position.x + dx < other.position.x + (other.width ?? 180) + 16 &&
          other.position.x < mine.position.x + dx + widthOf(mine) + 16 &&
          mine.position.y + dy < other.position.y + (other.height ?? 44) + 12 &&
          other.position.y < mine.position.y + dy + heightOf(mine) + 12,
      ),
    );
  let steps = 0;
  while (steps < 200 && overlaps(step.x * steps, step.y * steps)) steps += 1;
  if (!steps) return block;
  return block.map((node) => ({
    ...node,
    position: {
      x: node.position.x + step.x * steps,
      y: node.position.y + step.y * steps,
    },
  }));
}
