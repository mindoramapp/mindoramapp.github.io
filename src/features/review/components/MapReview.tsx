// The review on the map itself: the learner's own drawing with the answers covered. Tapping a
// covered topic of the current question uncovers it. Read-only: nothing here changes the map.
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import ReactFlow, {
  Background,
  Handle,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useStore,
  type NodeChange,
  type NodeProps,
} from "reactflow";
import { branchIndexes } from "@/features/editor/themes";
import { BracketEdge } from "@/features/editor/components/BracketEdge";
import { RichLabel } from "@/features/editor/components/RichLabel";
import { WavyEdge } from "@/features/editor/components/WavyEdge";
import { loadMapFont } from "@/features/editor/mapFontFiles";
import { edgeLook, mapLook, nodeLook } from "@/features/editor/mapLook";
import { isNodeIcon } from "@/features/editor/nodeIcons";
import { HANDLE_DEFINITIONS, KIND_ICON, NODE_STYLE, ROOT_STYLE } from "@/features/editor/nodeLook";
import { useTheme } from "@/hooks/useTheme";
import { isSafeNodeImage } from "@/lib/security";
import type { MindMap, MindNodeData } from "@/store/maps";
import type { ReviewCard } from "../cards";
import { coveredTopics } from "../coveredTopics";

/** What a topic is to the current question. */
type Role = "question" | "covered-answer" | "covered" | "open";
type TopicData = MindNodeData & { role: Role };

const Topic = memo(function Topic({ data }: NodeProps<TopicData>) {
  const covered = data.role === "covered" || data.role === "covered-answer";
  const asking = data.role === "covered-answer";
  const image = isSafeNodeImage(data.image) ? data.image : null;
  const kind = data.kind ?? "text";
  return (
    <div
      className={`relative select-none px-3 py-2 ${data.isRoot ? "font-semibold" : ""} ${
        data.role === "question"
          ? "rounded-xl ring-2 ring-primary ring-offset-4 ring-offset-background"
          : ""
      }`}
      style={data.isRoot ? ROOT_STYLE : NODE_STYLE}
    >
      {(["target", "source"] as const).flatMap((type) =>
        HANDLE_DEFINITIONS.map(({ side, position }) => (
          <Handle
            key={`${type}-${side}`}
            id={`${type}-${side}`}
            type={type}
            position={position}
            isConnectable={false}
            className={`mind-handle mind-handle-${side} !opacity-0`}
          />
        )),
      )}
      {/* Covered content keeps its place, so nothing moves when it shows. `invisible` also keeps it
          from screen readers and from the browser's own search. */}
      <div className={covered ? "invisible" : undefined}>
        {image && (
          <img
            src={image}
            alt=""
            draggable={false}
            className="mb-2 block max-h-40 w-56 max-w-full rounded-lg object-cover"
          />
        )}
        <div className="flex items-center gap-2">
          {isNodeIcon(data.icon) ? (
            <span className="mm-node-icon shrink-0 text-base leading-none" aria-hidden>
              {data.icon}
            </span>
          ) : (
            <span className="mm-kind-icon opacity-60" data-kind={kind}>
              {KIND_ICON[kind]}
            </span>
          )}
          <span className="min-w-0 flex-1 whitespace-pre-line break-words text-sm [text-wrap:pretty]">
            <RichLabel text={data.label} />
          </span>
        </div>
      </div>
      {asking ? (
        // The click is handled by the map (onNodeClick), which also covers the whole topic.
        <button
          type="button"
          aria-label="Ideia coberta. Toque para revelar"
          className="nopan absolute -inset-0.5 grid min-h-9 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-primary bg-card text-base font-bold text-primary transition-colors hover:bg-muted"
        >
          ?
        </button>
      ) : covered ? (
        <span
          aria-hidden
          className="absolute inset-0 rounded-xl border border-dashed border-border bg-muted"
        />
      ) : null}
    </div>
  );
});

const NODE_TYPES = { mind: Topic };
const EDGE_TYPES = { wavy: WavyEdge, bracket: BracketEdge };

/** Keeps the question and its answers in view, also when the screen or the bottom bar changes. */
function Camera({ ids, still }: { ids: string[]; still: boolean }) {
  const ready = useNodesInitialized();
  const { fitView } = useReactFlow();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const key = ids.join(" ");
  useEffect(() => {
    if (!ready || !width || !height) return;
    fitView({
      nodes: key.split(" ").map((id) => ({ id })),
      padding: 0.2,
      maxZoom: 1.25,
      minZoom: 0.3,
      duration: still ? 0 : 450,
    });
  }, [ready, width, height, key, still, fitView]);
  return null;
}

interface Props {
  map: Pick<MindMap, "nodes" | "edges">;
  queue: ReviewCard[];
  index: number;
  seen: ReadonlySet<string>;
  onReveal: (nodeId: string) => void;
}

export default function MapReview({ map, queue, index, seen, onReveal }: Props) {
  const { theme } = useTheme();
  const card = queue[index];
  const look = useMemo(() => mapLook(map.nodes, theme === "dark"), [map.nodes, theme]);
  const branches = useMemo(() => branchIndexes(map.nodes, map.edges), [map.nodes, map.edges]);
  const covered = useMemo(
    () => coveredTopics(queue, index, seen, map.edges),
    [queue, index, seen, map.edges],
  );
  const still = useMemo(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.classList.contains("perf-lite"),
    [],
  );

  useEffect(() => void loadMapFont(look.mapFont), [look.mapFont]);

  // ReactFlow forgets the measured size of a node that is replaced, and without sizes the camera
  // can't frame anything: they are kept here and handed back.
  const [sizes, setSizes] = useState<ReadonlyMap<string, { width: number; height: number }>>(
    new Map(),
  );
  const keepSizes = useCallback((changes: NodeChange[]) => {
    const measured = changes.flatMap((change) =>
      change.type === "dimensions" && change.dimensions
        ? [[change.id, change.dimensions] as const]
        : [],
    );
    if (measured.length > 0) setSizes((previous) => new Map([...previous, ...measured]));
  }, []);

  const nodes = useMemo(
    () =>
      map.nodes.map((node) => {
        const { className, variables } = nodeLook(node, look, branches.get(node.id));
        const answer = card.answerIds.includes(node.id);
        const role: Role =
          node.id === card.nodeId
            ? "question"
            : covered.has(node.id)
              ? answer
                ? "covered-answer"
                : "covered"
              : "open";
        return {
          ...node,
          ...sizes.get(node.id),
          type: "mind",
          selected: false,
          data: { ...node.data, role },
          className,
          style: {
            ...node.style,
            ...variables,
            opacity: answer || role === "question" ? 1 : covered.has(node.id) ? 0.35 : 0.6,
            transition: "opacity 200ms ease",
          },
        };
      }),
    [map.nodes, look, branches, covered, card, sizes],
  );
  const edges = useMemo(
    () =>
      map.edges.map((edge) => {
        const { kind, ...styled } = edgeLook(edge, look, branches.get(edge.target));
        const involved = edge.source === card.nodeId && card.answerIds.includes(edge.target);
        return {
          ...edge,
          ...styled,
          animated: false,
          selected: false,
          // A line between two ideas would tell which ones are related.
          hidden: kind === "graph" && (covered.has(edge.source) || covered.has(edge.target)),
          style: { ...styled.style, opacity: involved ? 1 : 0.3 },
        };
      }),
    [map.edges, look, branches, covered, card],
  );

  return (
    <div
      className={`h-full w-full mm-font-${look.mapFont} ${look.presetId === "suave" ? "mm-soft" : ""}`}
      style={
        look.ownCanvas
          ? ({ background: look.canvas, "--mm-canvas": look.canvas } as React.CSSProperties)
          : undefined
      }
    >
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={keepSizes}
          onNodeClick={(_, node) => {
            if ((node.data as TopicData).role === "covered-answer") onReveal(node.id);
          }}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          minZoom={0.2}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} size={1} color={look.preset.dots ?? "oklch(0.7 0.02 270 / 0.25)"} />
          <Camera ids={[card.nodeId, ...card.answerIds]} still={still} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
