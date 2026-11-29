// A small drawing of a map for the library cards: the central idea as a dark pill and the topics as
// outlined pills in their branch color, joined by curves. Built from the saved positions, no canvas.
import { memo, useMemo } from "react";
import type { Edge, Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";
import { plainText } from "@/features/editor/richText";

const BRANCH_COLORS = ["#4f7bff", "#a07cf0", "#ef6a9a", "#f29a4a", "#26b39a", "#3fa9f5", "#e0b12f"];
const MAX_NODES = 80;

interface Box {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  root: boolean;
  color: string;
}

function boxesOf(nodes: Node<MindNodeData>[], edges: Edge[]) {
  const parentOf = new Map<string, string>();
  edges.forEach((edge) => {
    if (edge.data?.kind !== "graph") parentOf.set(edge.target, edge.source);
  });
  const rootId = nodes.find((node) => node.data?.isRoot)?.id;
  const branchIndex = new Map<string, number>();
  let next = 0;
  const colorOf = (id: string): string => {
    let current = id;
    let parent = parentOf.get(current);
    while (parent && parent !== rootId) {
      current = parent;
      parent = parentOf.get(current);
    }
    if (!branchIndex.has(current)) branchIndex.set(current, next++);
    return BRANCH_COLORS[branchIndex.get(current)! % BRANCH_COLORS.length];
  };

  return nodes.slice(0, MAX_NODES).map<Box>((node) => {
    const root = node.id === rootId;
    const label = plainText(String(node.data?.label ?? ""));
    const w =
      node.width ??
      Math.min(240, Math.max(root ? 110 : 70, label.length * (root ? 9.5 : 7) + (root ? 40 : 28)));
    const h = node.height ?? (root ? 48 : 34);
    return {
      id: node.id,
      label,
      x: node.position.x,
      y: node.position.y,
      w,
      h,
      root,
      color: root ? "" : colorOf(node.id),
    };
  });
}

function MapThumbnailBase({
  nodes,
  edges,
  className = "",
  showLabels = false,
}: {
  nodes: Node<MindNodeData>[];
  edges: Edge[];
  className?: string;
  /** Write each topic's text inside it (for the larger template preview). */
  showLabels?: boolean;
}) {
  const drawing = useMemo(() => {
    const boxes = boxesOf(nodes, edges);
    if (!boxes.length) return null;
    const byId = new Map(boxes.map((box) => [box.id, box]));
    const minX = Math.min(...boxes.map((box) => box.x));
    const minY = Math.min(...boxes.map((box) => box.y));
    const maxX = Math.max(...boxes.map((box) => box.x + box.w));
    const maxY = Math.max(...boxes.map((box) => box.y + box.h));
    const pad = 40;
    const width = Math.max(maxX - minX, 320) + pad * 2;
    const height = Math.max(maxY - minY, 180) + pad * 2;
    const offsetX = minX - pad - (width - pad * 2 - (maxX - minX)) / 2;
    const offsetY = minY - pad - (height - pad * 2 - (maxY - minY)) / 2;
    const lines = edges
      .filter((edge) => edge.data?.kind !== "graph")
      .map((edge) => {
        const from = byId.get(edge.source);
        const to = byId.get(edge.target);
        if (!from || !to) return null;
        const toRight = to.x + to.w / 2 >= from.x + from.w / 2;
        const sx = toRight ? from.x + from.w : from.x;
        const sy = from.y + from.h / 2;
        const tx = toRight ? to.x : to.x + to.w;
        const ty = to.y + to.h / 2;
        const mid = (sx + tx) / 2;
        return {
          id: edge.id,
          d: `M${sx},${sy} C${mid},${sy} ${mid},${ty} ${tx},${ty}`,
          color: to.color,
        };
      })
      .filter(Boolean) as { id: string; d: string; color: string }[];
    return { boxes, lines, viewBox: `${offsetX} ${offsetY} ${width} ${height}` };
  }, [nodes, edges]);

  if (!drawing) return null;
  return (
    <svg
      viewBox={drawing.viewBox}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {drawing.lines.map((line) => (
        <path
          key={line.id}
          d={line.d}
          fill="none"
          stroke={line.color}
          strokeWidth={2}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {drawing.boxes.map((box) =>
        box.root ? (
          <rect
            key={box.id}
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            rx={box.h / 2}
            className="fill-foreground"
          />
        ) : (
          <rect
            key={box.id}
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            rx={box.h / 2}
            className="fill-card"
            stroke={box.color}
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
          />
        ),
      )}
      {showLabels &&
        drawing.boxes.map((box) => (
          <text
            key={`t-${box.id}`}
            x={box.x + box.w / 2}
            y={box.y + box.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={box.root ? 16 : 13}
            fontWeight={box.root ? 700 : 500}
            className={box.root ? "fill-background" : "fill-foreground"}
          >
            {box.label.length > 28 ? `${box.label.slice(0, 27)}…` : box.label}
          </text>
        ))}
    </svg>
  );
}

export const MapThumbnail = memo(MapThumbnailBase);
