import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import ReactFlow, {
  Background,
  ConnectionLineType,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type Viewport,
} from "reactflow";
import {
  CircleHelp,
  Maximize,
  Map as MiniMapIcon,
  PanelBottomOpen,
  PanelRightOpen,
  RotateCcw,
  SlidersHorizontal,
  Plus,
  Minus,
  Focus,
  X,
} from "lucide-react";
import { ContextualTip } from "./ContextualTip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MindNode } from "./MindNode";
import { FloatingPanel, PanelDockItem, type PanelPosition } from "./FloatingPanel";
import { useEditorPanels } from "@/features/editor/panelsStore";
import {
  discardDraft,
  settleDraft,
  settleUnchanged,
  versionOf,
  writeDraft,
} from "@/features/editor/draftBackup";
import { clearTyping, TYPING_EVENT, withTyping } from "@/features/editor/typingText";
import { watchForRetry } from "@/features/editor/saveRetry";
import {
  createMapSaver,
  type MapContent,
  type SaveConflict,
  type SaverStatus,
} from "@/features/editor/mapSaver";
import {
  SaveConflictDialog,
  type ConflictResolution,
} from "@/features/editor/components/SaveConflictDialog";
import {
  defaultPanelLayout,
  loadPanelLayout,
  savePanelLayout,
} from "@/features/editor/panelLayout";
import { PropertiesPanel } from "./PropertiesPanel";
import { START_EDIT_EVENT, requestNodeEdit } from "./nodeEditing";
import { cameraFor } from "@/features/editor/keepInView";
import { keyIsForInterface } from "@/features/editor/mapKeys";
import { useIsMobile, useIsTouch } from "@/hooks/use-mobile";
import { useGraphHistory } from "@/hooks/useGraphHistory";
import { useEdgeAutoPan } from "@/features/editor/useEdgeAutoPan";
import { ThemePanel } from "@/features/editor/components/ThemePanel";
import { BracketEdge } from "@/features/editor/components/BracketEdge";
import { WavyEdge } from "@/features/editor/components/WavyEdge";
import { AudioSummary } from "@/features/audio";
import { useThemePanel } from "@/features/editor/themeStore";
import { useTheme } from "@/hooks/useTheme";
import {
  branchIndexes,
  edgeStyle,
  canvasColor,
  mapFontOf,
  nodeVariables,
  presetById,
  sanitizeEdgeAppearance,
  sanitizeNodeAppearance,
  type EdgeAppearance,
  type NodeAppearance,
  type EdgeShape,
  type MapFont,
  type NodeBox,
  type ThemePresetId,
} from "@/features/editor/themes";
import {
  applyMapLayout,
  handlesForSide,
  layoutTree,
  orientationOf,
  type MapLayout,
} from "@/lib/layout";
import {
  collapsedAncestors,
  collapseState,
  countOutline,
  parseOutline,
  searchNodes,
  type BranchInfo,
  type OutlineItem,
} from "@/features/editor/branches";
import { BranchInfoContext, KeyHintContext } from "@/features/editor/branchContext";
import { edgeLook, mapLook, nodeLook } from "@/features/editor/mapLook";
import { directionOfKey, neighborTopic } from "@/features/editor/arrowKeys";
import {
  BRANCH_MIME,
  branchOf,
  branchToText,
  cloneBranch,
  copyBehindText,
  lastCopy,
  layOutBeside,
  packBranch,
  rememberCopy,
  slideClear,
  turnTo,
  unpackBranch,
  type Branch,
} from "@/features/editor/branchCopy";
import {
  indentTopic,
  insertEdge,
  outdentTopic,
  parentEdge,
  shiftTopic,
} from "@/features/editor/outline";
import { OutlineView, type OutlineActions } from "@/features/editor/components/OutlineView";
import { MapSearch } from "@/features/editor/components/MapSearch";
import { plainText } from "@/features/editor/richText";
import { fileToNodeImage, imageFromTransfer, NodeImageError } from "@/features/editor/nodeImage";
import { isLiteMode } from "@/lib/performance";
import { exportMap, type ExportFormat } from "@/lib/export";
import { reportActionError } from "@/lib/feedback";
import { fitsLimit, limitOf, PlanLimitError, useEntitlements } from "@/features/subscriptions";
import {
  createBlankMap,
  getMap,
  isUnframed,
  saveMapContent,
  updateMapViewport,
  upsertMap,
  type MindMap,
  type MindNodeData,
  type ViewportState,
} from "@/store/maps";

const nodeTypes = { mind: MindNode };

const VISIBLE_ONLY_THRESHOLD = 150;
const AUTOSAVE_DELAY = 500;
/** How long after the last key the text being typed goes to this device's draft. */
const TYPING_DRAFT_DELAY = 300;
/** Where the map is looked at is saved apart from its content, less often. */
const VIEWPORT_SAVE_DELAY = 1500;
const EDGE_TYPES = { wavy: WavyEdge, bracket: BracketEdge };

/**
 * ReactFlow doesn't move focus when a node or the canvas is clicked, so a field in the
 * Properties panel kept focus and swallowed keyboard shortcuts (F2, Tab, Del…). Clicking the map
 * means "done typing".
 */
/**
 * Where a new child goes when no side was picked (Tab, Enter, "Filho", paste): down in an org
 * chart; with branches on both sides, the side of its branch, or for the central idea the
 * lighter side; otherwise to the right.
 */
function defaultChildSide(
  parentId: string,
  nodes: Node<MindNodeData>[],
  edges: Edge[],
  layout: MapLayout,
): "left" | "right" | "bottom" {
  if (layout === "down") return "bottom";
  if (layout !== "both") return "right";
  const parent = nodes.find((node) => node.id === parentId);
  const tree = edges.filter((edge) => edge.data?.kind !== "graph");
  if (parent?.data.isRoot) {
    const count = (side: string) =>
      tree.filter((edge) => edge.source === parentId && edge.data?.treeSide === side).length;
    return count("left") < count("right") ? "left" : "right";
  }
  const incoming = tree.find((edge) => edge.target === parentId);
  return incoming?.data?.treeSide === "left" ? "left" : "right";
}

/** Lays out only what is on screen: a folded branch takes no room until it opens again. */
function layoutVisible(
  nodes: Node<MindNodeData>[],
  edges: Edge[],
  orientation: "horizontal" | "vertical",
) {
  const { hidden } = collapseState(nodes, edges);
  if (!hidden.size) return layoutTree(nodes, edges, orientation);
  const laidOut = layoutTree(
    nodes.filter((node) => !hidden.has(node.id)),
    edges.filter((edge) => !hidden.has(edge.source) && !hidden.has(edge.target)),
    orientation,
  );
  const nodeById = new Map(laidOut.nodes.map((node) => [node.id, node]));
  const edgeById = new Map(laidOut.edges.map((edge) => [edge.id, edge]));
  return {
    nodes: nodes.map((node) => nodeById.get(node.id) ?? node),
    edges: edges.map((edge) => edgeById.get(edge.id) ?? edge),
  };
}

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded bg-muted px-1.5 py-0.5 font-semibold text-foreground">{children}</kbd>
);

function leaveTextField() {
  const active = document.activeElement as HTMLElement | null;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) active.blur();
}

type Visibility = boolean | ((current: boolean) => boolean);
// Panel visibility lives in a shared store (the toolbar's "Painéis" menu toggles it too).
const setShowInspector = (value: Visibility) => useEditorPanels.getState().set("inspector", value);
const setShowHelp = (value: Visibility) => useEditorPanels.getState().set("help", value);
const setShowMiniMap = (value: Visibility) => useEditorPanels.getState().set("minimap", value);

/**
 * "local": the server save failed, the change is kept on this device until the next try.
 * "conflict": the map changed elsewhere; saving stopped until the person chooses what to keep.
 */
export type SaveStatus = SaverStatus;

interface Props {
  map: MindMap;
  mode: "tree" | "graph";
  orientation: "horizontal" | "vertical";
  connectMode: boolean;
  setConnectMode: (b: boolean) => void;
  organizeSignal: number;
  undoSignal: number;
  redoSignal: number;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onSaveStatusChange?: (status: SaveStatus) => void;
  userId?: string;
  onShowTour?: () => void;
  /** Content the server holds, when `map` shows a restored draft on top of it. */
  savedContent?: MapContent;
  /** A draft on this device that couldn't be applied: ask before anything else. */
  initialConflict?: { latest: MindMap; local: MapContent };
  /** The name, folder or favorite changed elsewhere while editing. */
  onRemoteUpdate?: (latest: MindMap) => void;
  /** The person chose what to keep after a conflict. */
  onConflictResolved?: (resolution: ConflictResolution) => void;
  /** The audio summary player is open. */
  listening?: boolean;
  /** The map shown as an indented list. */
  list?: boolean;
  onStopListening?: () => void;
}

function tokenize(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2);
}

function getDescendantIds(nodeId: string, edges: Edge[]): Set<string> {
  const descendants = new Set<string>([nodeId]);
  const queue = [nodeId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (!currentId) continue;

    edges.forEach((edge) => {
      if (edge.data?.kind === "graph" || edge.source !== currentId || descendants.has(edge.target))
        return;
      descendants.add(edge.target);
      queue.push(edge.target);
    });
  }

  return descendants;
}

function overlapsAnyNode(
  position: { x: number; y: number },
  nodes: Node<MindNodeData>[],
  ignoreNodeIds: Set<string>,
) {
  const minHorizontalGap = 210;
  // From the bottom of the upper balloon to the top of the lower one.
  const verticalGap = 24;
  const lineHeight = 40;

  return nodes.some((node) => {
    if (ignoreNodeIds.has(node.id)) return false;
    const upperHeight = node.position.y <= position.y ? (node.height ?? lineHeight) : lineHeight;
    return (
      Math.abs(node.position.x - position.x) < minHorizontalGap &&
      Math.abs(node.position.y - position.y) < upperHeight + verticalGap
    );
  });
}

function findAvailableChildPosition(
  preferred: { x: number; y: number },
  nodes: Node<MindNodeData>[],
  ignoreNodeIds: Set<string>,
  spawnSide: "left" | "right" | "top" | "bottom",
) {
  if (!overlapsAnyNode(preferred, nodes, ignoreNodeIds)) return preferred;

  // The side the child grows toward decides the axis: left/right children stack vertically,
  // top/bottom children spread horizontally.
  const sideways = spawnSide === "left" || spawnSide === "right";
  const perpendicularStep = sideways ? 90 : 180;
  const forwardStep = sideways ? 70 : 90;
  const horizontalDirection = spawnSide === "left" ? -1 : 1;
  const verticalDirection = spawnSide === "top" ? -1 : 1;

  for (let ring = 1; ring <= 10; ring += 1) {
    const offsets = sideways
      ? [
          { x: 0, y: ring * perpendicularStep },
          { x: 0, y: -ring * perpendicularStep },
          { x: horizontalDirection * ring * forwardStep, y: ring * perpendicularStep },
          { x: horizontalDirection * ring * forwardStep, y: -ring * perpendicularStep },
          { x: horizontalDirection * ring * forwardStep * 2, y: 0 },
        ]
      : [
          { x: ring * perpendicularStep, y: 0 },
          { x: -ring * perpendicularStep, y: 0 },
          { x: ring * perpendicularStep, y: verticalDirection * ring * forwardStep },
          { x: -ring * perpendicularStep, y: verticalDirection * ring * forwardStep },
          { x: 0, y: verticalDirection * ring * forwardStep * 2 },
        ];

    for (const offset of offsets) {
      const candidate = {
        x: preferred.x + offset.x,
        y: preferred.y + offset.y,
      };
      if (!overlapsAnyNode(candidate, nodes, ignoreNodeIds)) return candidate;
    }
  }

  return preferred;
}

/** Id of the node under the pointer, or of the closest one within a short distance of it. */
function nodeNearPoint(x: number, y: number, excludeId: string, maxDistance = 40) {
  let best: { id: string; distance: number } | null = null;
  for (const element of document.querySelectorAll<HTMLElement>(".react-flow__node")) {
    const id = element.dataset.id;
    if (!id || id === excludeId) continue;
    const rect = element.getBoundingClientRect();
    const dx = Math.max(rect.left - x, 0, x - rect.right);
    const dy = Math.max(rect.top - y, 0, y - rect.bottom);
    const distance = Math.hypot(dx, dy);
    if (distance <= maxDistance && (!best || distance < best.distance)) best = { id, distance };
  }
  return best?.id;
}

/** Side of `node` that faces `other`, for attaching a line between them. */
function handleFacing(node: Node, other: Node): "left" | "right" | "top" | "bottom" {
  const center = (n: Node) => ({
    x: n.position.x + (n.width ?? 160) / 2,
    y: n.position.y + (n.height ?? 44) / 2,
  });
  const a = center(node);
  const b = center(other);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

/** The same topics, with one of them open: what just went into a folded branch must show. */
const unfolded = (nodes: Node<MindNodeData>[], id: string) =>
  nodes.map((node) => {
    if (node.id !== id || !node.data.collapsed) return node;
    const data = { ...node.data };
    delete data.collapsed;
    return { ...node, data };
  });

function EditorInner({
  map,
  mode,
  connectMode,
  setConnectMode,
  organizeSignal,
  undoSignal,
  redoSignal,
  onHistoryChange,
  onSaveStatusChange,
  userId,
  onShowTour,
  savedContent,
  initialConflict,
  onRemoteUpdate,
  onConflictResolved,
  listening = false,
  list = false,
  onStopListening = () => {},
}: Props) {
  const isMobile = useIsMobile();
  const isTouch = useIsTouch();
  const [liteMode] = useState(isLiteMode);
  const maxNodes = useEntitlements((state) =>
    state.entitlements ? limitOf(state.entitlements, "max_nodes_per_map") : null,
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<MindNodeData>(map.nodes);
  // The map's format (one side, both sides, org chart) lives on the central idea, like its theme.
  const mapLayout: MapLayout = nodes.find((node) => node.data.isRoot)?.data.layout ?? "right";
  const orientation = orientationOf(mapLayout);
  const [edges, setEdges, onEdgesChange] = useEdgesState(map.edges);
  // Start on the central idea, whatever its id (imported maps don't always call it "root").
  const [selectedId, setSelectedId] = useState<string | null>(
    () => map.nodes.find((node) => node.data.isRoot)?.id ?? null,
  );
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<ViewportState>(map.viewport);
  // Panel visibility and positions are remembered per device (see panelLayout.ts).
  const [initialLayout] = useState(loadPanelLayout);
  useLayoutEffect(() => {
    useEditorPanels.getState().hydrate({
      inspector: initialLayout.inspector.show,
      help: initialLayout.help.show,
      minimap: initialLayout.minimap.show,
    });
  }, [initialLayout]);
  const showInspector = useEditorPanels((state) => state.visible.inspector);
  const showHelp = useEditorPanels((state) => state.visible.help);
  const showMiniMap = useEditorPanels((state) => state.visible.minimap);
  const panelsResetSignal = useEditorPanels((state) => state.resetSignal);
  const [inspectorMinimized, setInspectorMinimized] = useState(initialLayout.inspector.minimized);
  const [miniMapMinimized, setMiniMapMinimized] = useState(
    isMobile || initialLayout.minimap.minimized,
  );
  const [helpMinimized, setHelpMinimized] = useState(initialLayout.help.minimized);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const themePanelOpen = useThemePanel((state) => state.open);
  const [panelPositions, setPanelPositions] = useState({
    inspector: initialLayout.inspector.position,
    minimap: initialLayout.minimap.position,
    help: initialLayout.help.position,
  });
  const moveInspector = useCallback(
    (position: PanelPosition) =>
      setPanelPositions((current) => ({ ...current, inspector: position })),
    [],
  );
  const moveHelp = useCallback(
    (position: PanelPosition) => setPanelPositions((current) => ({ ...current, help: position })),
    [],
  );
  const moveMiniMap = useCallback(
    (position: PanelPosition) =>
      setPanelPositions((current) => ({ ...current, minimap: position })),
    [],
  );
  const {
    fitView,
    zoomIn,
    zoomOut,
    getViewport: getFlowViewport,
    setViewport: setFlowViewport,
    setCenter,
  } = useReactFlow();
  const canvasRef = useRef<HTMLDivElement>(null);
  const autoPan = useEdgeAutoPan(canvasRef, {
    getViewport: getFlowViewport,
    setViewport: setFlowViewport,
    setNodes,
  });
  const handledOrganizeSignal = useRef(0);
  // Latest graph for event-driven actions that must not re-run whenever the graph changes.
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  const lastSavedViewport = useRef<ViewportState>(map.viewport);
  // The central idea can't be deleted, whatever its id.
  const isRootId = (id: string) =>
    id === "root" || Boolean(nodesRef.current.find((node) => node.id === id)?.data.isRoot);

  useEffect(() => {
    setNodes(map.nodes);
    setEdges(map.edges);
    setViewport(map.viewport);
    setSelectedId(map.nodes.find((node) => node.data.isRoot)?.id ?? null);
    setPendingSource(null);
    setHoverId(null);
    lastSavedViewport.current = map.viewport;
    // Only reload local state when switching maps: map.nodes/edges change on every autosave and
    // resetting from them would clobber in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id, setNodes, setEdges]);

  useEffect(() => {
    if (isMobile) {
      setShowMiniMap(true);
      setMiniMapMinimized(true);
      setShowHelp(false);
      setInspectorMinimized(true);
      setShowInspector(true);
      return;
    }
  }, [isMobile]);

  useEffect(() => {
    if (isMobile) return;
    savePanelLayout({
      inspector: {
        show: showInspector,
        minimized: inspectorMinimized,
        position: panelPositions.inspector,
      },
      help: { show: showHelp, minimized: helpMinimized, position: panelPositions.help },
      minimap: { show: showMiniMap, minimized: miniMapMinimized, position: panelPositions.minimap },
    });
  }, [
    isMobile,
    showInspector,
    inspectorMinimized,
    showHelp,
    helpMinimized,
    showMiniMap,
    miniMapMinimized,
    panelPositions,
  ]);

  useEffect(() => {
    if (panelsResetSignal === 0) return;
    const layout = defaultPanelLayout();
    setInspectorMinimized(false);
    setHelpMinimized(true);
    setMiniMapMinimized(true);
    setPanelPositions({
      inspector: layout.inspector.position,
      help: layout.help.position,
      minimap: layout.minimap.position,
    });
  }, [panelsResetSignal]);

  // Warn once per failure streak, not on every retry.
  const saveFailureNotified = useRef(false);

  // Autosave: each change goes to this device right away (draft) and to the server 500ms after
  // the last change, one save at a time and only on top of the server version it was based on
  // (see mapSaver.ts). Leaving the editor, closing the tab or hiding it flushes the pending save,
  // so a quick edit right before navigating away isn't lost. Opening a map without editing it
  // writes nothing.
  const saveStatusRef = useRef(onSaveStatusChange);
  saveStatusRef.current = onSaveStatusChange;
  const onRemoteUpdateRef = useRef(onRemoteUpdate);
  onRemoteUpdateRef.current = onRemoteUpdate;
  const mapRef = useRef(map);
  mapRef.current = map;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const [conflict, setConflict] = useState<(SaveConflict & { local?: MapContent }) | null>(
    () => initialConflict ?? null,
  );
  const conflictRef = useRef(conflict);
  conflictRef.current = conflict;
  // Opened with a draft that needs a decision: nothing is written until the person decides (the
  // editor then starts over). The tree view rearranges nodes on its own, and saving that would
  // replace the very draft being asked about.
  const [openedInConflict] = useState(() => Boolean(initialConflict));

  const [saver] = useState(() =>
    createMapSaver(
      { version: versionOf(map), content: savedContent ?? map },
      {
        save: (expectedVersion, content) =>
          saveMapContent(mapRef.current, expectedVersion, content),
        fetchLatest: () =>
          getMap(mapRef.current.id, {
            id: mapRef.current.ownerId,
            email: mapRef.current.ownerEmail,
          }),
      },
      {
        onStatus: (status) => saveStatusRef.current?.(status),
        onSaved: (version, savedKey) => {
          saveFailureNotified.current = false;
          settleDraft(mapRef.current.ownerId, mapRef.current.id, savedKey, version);
        },
        onRemoteUpdate: (latest) => onRemoteUpdateRef.current?.(latest),
        onConflict: (found) => setConflict(found),
        onError: (error) => {
          if (saveFailureNotified.current) return;
          saveFailureNotified.current = true;
          reportActionError(
            error,
            "Não foi possível salvar no servidor. Suas alterações ficaram guardadas neste aparelho e serão enviadas quando a conexão voltar.",
          );
        },
      },
    ),
  );

  /** Draft of the map plus the text being typed; false when nothing is being typed. */
  const draftTyping = useCallback(() => {
    const typed = withTyping(nodesRef.current);
    if (typed === nodesRef.current || openedInConflict || conflictRef.current) return false;
    writeDraft(
      {
        ...mapRef.current,
        nodes: typed,
        edges: edgesRef.current,
        viewport: viewportRef.current,
        updatedAt: Date.now(),
      },
      saver.version(),
    );
    return true;
  }, [saver, openedInConflict]);

  /** Keeps the current content on this device; true when it still has to reach the server. */
  const keepContent = useCallback(() => {
    const content = { nodes: nodesRef.current, edges: edgesRef.current };
    const current = {
      ...mapRef.current,
      ...content,
      viewport: viewportRef.current,
      updatedAt: Date.now(),
    };
    const pending = saver.change(content);
    if (draftTyping()) return pending;
    if (pending) writeDraft(current, saver.version());
    // Back to what the server has (or already on its way): no unsaved draft to keep.
    else if (!conflictRef.current) settleUnchanged(current, !saver.sending(), saver.version());
    return pending;
  }, [saver, draftTyping]);

  useEffect(() => {
    if (openedInConflict) {
      saveStatusRef.current?.("conflict");
      return;
    }
    if (!keepContent()) return;
    const timer = window.setTimeout(() => void saver.flush(), AUTOSAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, saver, keepContent, openedInConflict, map.ownerId, map.id]);

  // Text being typed goes to the draft shortly after each pause. Given up (Esc) or back to what it
  // was, the draft goes back to the map as shown.
  useEffect(() => {
    if (openedInConflict) return;
    let timer = 0;
    const onTyping = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!draftTyping() && keepContent()) void saver.flush();
      }, TYPING_DRAFT_DELAY);
    };
    window.addEventListener(TYPING_EVENT, onTyping);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(TYPING_EVENT, onTyping);
    };
  }, [saver, draftTyping, keepContent, openedInConflict]);

  useEffect(
    () =>
      watchForRetry(
        () => saveFailureNotified.current,
        () => void saver.flush(),
      ),
    [saver],
  );

  // The viewport goes in its own small write: panning never rewrites the map or bumps its version.
  const persistedViewport = useRef<ViewportState>(map.viewport);
  const flushViewport = useCallback(() => {
    const next = viewportRef.current;
    const saved = persistedViewport.current;
    if (next.x === saved.x && next.y === saved.y && next.zoom === saved.zoom) return;
    persistedViewport.current = next;
    updateMapViewport(mapRef.current, next).catch((error) =>
      console.warn("[maps] Falha ao salvar a posição do mapa", error),
    );
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(flushViewport, VIEWPORT_SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [viewport, flushViewport]);

  useEffect(() => {
    const flushAll = () => {
      draftTyping();
      void saver.flush();
      flushViewport();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flushAll();
    };
    window.addEventListener("pagehide", flushAll);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flushAll);
      document.removeEventListener("visibilitychange", onHide);
      flushAll(); // leaving the editor
      clearTyping();
    };
  }, [saver, flushViewport, draftTyping]);

  const resolveConflict = useCallback(
    (resolution: ConflictResolution) => {
      // This version is now in the copy, or the person chose to drop it.
      discardDraft(mapRef.current.ownerId, mapRef.current.id);
      setConflict(null);
      onConflictResolved?.(resolution);
    },
    [onConflictResolved],
  );

  const { undo, redo, canUndo, canRedo } = useGraphHistory(
    nodes,
    edges,
    setNodes,
    setEdges,
    map.id,
  );

  // Removes a balloon with everything under it. When that is more than the balloon itself, says
  // so and tells the way back.
  const deleteBranch = useCallback(
    (id: string) => {
      if (isRootId(id)) return;
      const idsToRemove = getDescendantIds(id, edgesRef.current);
      setNodes((currentNodes) => currentNodes.filter((node) => !idsToRemove.has(node.id)));
      setEdges((currentEdges) =>
        currentEdges.filter(
          (edge) => !idsToRemove.has(edge.source) && !idsToRemove.has(edge.target),
        ),
      );
      setSelectedId((current) => (current && idsToRemove.has(current) ? null : current));
      if (idsToRemove.size > 1)
        toast(`${idsToRemove.size} balões excluídos. Desfazer traz de volta.`);
    },
    [setNodes, setEdges],
  );

  useEffect(() => {
    onHistoryChange?.({ canUndo, canRedo });
  }, [canUndo, canRedo, onHistoryChange]);

  useEffect(() => {
    if (undoSignal > 0) undo();
    // Only react to new button presses, not to undo's identity changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoSignal]);

  useEffect(() => {
    if (redoSignal > 0) redo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redoSignal]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.mmOrientation = orientation;
    }
  }, [orientation]);

  useEffect(() => {
    // Runs once per click. It used to depend on `edges` too, so after the first "Organizar"
    // every later edit silently re-organized the whole map.
    if (organizeSignal === 0 || organizeSignal === handledOrganizeSignal.current) return;
    handledOrganizeSignal.current = organizeSignal;
    const laidOut = layoutVisible(nodesRef.current, edgesRef.current, orientation);
    setNodes(laidOut.nodes);
    setEdges(laidOut.edges);
    window.setTimeout(() => fitView({ padding: 0.2, duration: 350 }), 50);
  }, [organizeSignal, orientation, setNodes, setEdges, fitView]);

  // Node sizes (known once ReactFlow measures them) shape the tree columns, so re-lay out when
  // one changes, e.g. after the first render or when a label gets longer.
  const nodeSizesKey = useMemo(
    () => nodes.map((node) => `${node.width ?? 0}x${node.height ?? 0}`).join(","),
    [nodes],
  );

  // Folded branches: what they hide and how many topics each one holds. The counts go to the
  // nodes through a context that only changes when the tree itself changes, not on every drag.
  const collapse = useMemo(() => collapseState(nodes, edges), [nodes, edges]);
  const hiddenKey = useMemo(() => [...collapse.hidden].sort().join(","), [collapse]);
  const branchInfoKey = useMemo(
    () =>
      [...collapse.info]
        .map(([id, info]) => `${id}:${info.children}:${info.descendants}`)
        .join("|"),
    [collapse],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed only when the key changes
  const branchInfo = useMemo<ReadonlyMap<string, BranchInfo>>(() => collapse.info, [branchInfoKey]);

  /** Opens the folded branches above a node so it can be seen (search, selection). */
  const revealNode = useCallback(
    (id: string) => {
      const ancestors = new Set(collapsedAncestors(id, nodesRef.current, edgesRef.current));
      if (!ancestors.size) return;
      setNodes((current) =>
        current.map((node) => {
          if (!ancestors.has(node.id)) return node;
          const data = { ...node.data };
          delete data.collapsed;
          return { ...node, data };
        }),
      );
    },
    [setNodes],
  );

  // One branch at a time: the rest of the map is only out of sight, nothing about it changes.
  const [focusRequest, setFocusId] = useState<string | null>(null);
  const focusBranch = useMemo(
    () =>
      focusRequest && nodes.some((node) => node.id === focusRequest)
        ? getDescendantIds(focusRequest, edges)
        : null,
    [focusRequest, nodes, edges],
  );
  const focusId = focusBranch ? focusRequest : null;
  const focusBranchRef = useRef(focusBranch);
  focusBranchRef.current = focusBranch;
  const hiddenIds = useMemo(() => {
    if (!focusBranch) return collapse.hidden;
    const hidden = new Set(collapse.hidden);
    for (const node of nodes) if (!focusBranch.has(node.id)) hidden.add(node.id);
    return hidden;
  }, [focusBranch, collapse, nodes]);

  const focusOn = useCallback(
    (id: string) => {
      if (isRootId(id)) return;
      revealNode(id);
      setNodes((current) => unfolded(current, id));
      setSelectedEdgeId(null);
      setSelectedId(id);
      setFocusId(id);
    },
    [revealNode, setNodes],
  );
  const wasFocused = useRef<string | null>(null);
  useEffect(() => {
    if (wasFocused.current === focusId) return;
    wasFocused.current = focusId;
    const timer = window.setTimeout(
      () => fitView({ padding: 0.2, maxZoom: 1.1, duration: 350 }),
      80,
    );
    return () => window.clearTimeout(timer);
  }, [focusId, fitView]);
  // The audio summary goes through the whole map.
  useEffect(() => {
    if (listening) setFocusId(null);
  }, [listening]);

  const setCollapsed = useCallback(
    (id: string, collapsed: boolean) => {
      if (!collapse.info.get(id)?.children) return;
      setNodes((current) =>
        current.map((node) => {
          if (node.id !== id || Boolean(node.data.collapsed) === collapsed) return node;
          const data: MindNodeData = { ...node.data, collapsed };
          if (!collapsed) delete data.collapsed;
          return { ...node, data };
        }),
      );
      // The selection must stay visible: folding a branch around it selects the branch.
      if (collapsed && selectedId && selectedId !== id) {
        const { hidden } = collapseState(
          nodesRef.current.map((node) =>
            node.id === id ? { ...node, data: { ...node.data, collapsed: true } } : node,
          ),
          edgesRef.current,
        );
        if (hidden.has(selectedId)) setSelectedId(id);
      }
    },
    [collapse, selectedId, setNodes],
  );

  // Search (Ctrl+F or the magnifier in the toolbar).
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchIndex, setSearchIndex] = useState(-1);
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);
  const searchMatches = useMemo(
    () => (searchOpen ? searchNodes(nodes, searchQuery) : []),
    [searchOpen, nodes, searchQuery],
  );
  const searchMatchSet = useMemo(
    () => (searchOpen && searchQuery.trim() ? new Set(searchMatches) : null),
    [searchOpen, searchQuery, searchMatches],
  );

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setSearchFocusSignal((signal) => signal + 1);
  }, []);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchIndex(-1);
  }, []);

  const goToNode = useCallback(
    (id: string) => {
      revealNode(id);
      if (focusBranchRef.current && !focusBranchRef.current.has(id)) setFocusId(null);
      setSelectedEdgeId(null);
      setSelectedId(id);
      // After the branch opens and the tree settles, frame the topic without zooming out.
      window.setTimeout(() => {
        const node = nodesRef.current.find((item) => item.id === id);
        if (!node) return;
        const x = node.position.x + (node.width ?? 160) / 2;
        const y = node.position.y + (node.height ?? 40) / 2;
        setCenter(x, y, { zoom: Math.max(getFlowViewport().zoom, 0.9), duration: 350 });
      }, 80);
    },
    [revealNode, setCenter, getFlowViewport],
  );

  const stepSearch = useCallback(
    (direction: 1 | -1) => {
      if (!searchMatches.length) return;
      const next =
        searchIndex < 0
          ? direction === 1
            ? 0
            : searchMatches.length - 1
          : (searchIndex + direction + searchMatches.length) % searchMatches.length;
      setSearchIndex(next);
      goToNode(searchMatches[next]);
    },
    [searchMatches, searchIndex, goToNode],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mm-search", openSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mm-search", openSearch);
    };
  }, [openSearch]);

  const arrangedView = useRef(`${mode}:${orientation}`);
  useEffect(() => {
    // Switching the view is the person's choice and is saved; a new measure is not an edit.
    const view = `${mode}:${orientation}`;
    const switched = arrangedView.current !== view;
    arrangedView.current = view;
    if (mode !== "tree") return;
    const laidOut = layoutVisible(nodesRef.current, edges, orientation);
    if (!switched) saver.adopt({ nodes: nodesRef.current, edges }, laidOut);
    setNodes(laidOut.nodes);
    // Only when a handle actually changed; otherwise this effect would re-trigger itself.
    if (laidOut.edges.some((edge, index) => edge !== edges[index])) setEdges(laidOut.edges);
  }, [mode, orientation, edges, nodeSizesKey, hiddenKey, saver, setNodes, setEdges]);

  const bringIntoView = useCallback(
    (id: string) => {
      const node = nodesRef.current.find((item) => item.id === id);
      const canvas = canvasRef.current;
      if (!node || !canvas) return;
      const box = { ...node.position, width: node.width ?? 160, height: node.height ?? 40 };
      const screen = { width: canvas.clientWidth, height: canvas.clientHeight };
      const camera = cameraFor(box, getFlowViewport(), screen, isMobile ? 0.9 : 0);
      if (camera) setFlowViewport(camera, { duration: 250 });
    },
    [getFlowViewport, setFlowViewport, isMobile],
  );

  /** Selects a topic as a click would, outline included. */
  const selectTopic = useCallback(
    (id: string) => {
      setSelectedEdgeId(null);
      setSelectedId(id);
      setNodes((current) =>
        current.some((node) => Boolean(node.selected) !== (node.id === id))
          ? current.map((node) =>
              Boolean(node.selected) === (node.id === id)
                ? node
                : { ...node, selected: node.id === id },
            )
          : current,
      );
    },
    [setNodes],
  );

  // The camera follows whatever is being written: a new balloon may be born past the edge of the
  // screen, and on a phone the overview is too small to read.
  useEffect(() => {
    let timer = 0;
    const follow = (event: Event) => {
      const { id } = (event as CustomEvent<{ id: string }>).detail;
      clearTimeout(timer);
      // Once it is measured and the tree has settled.
      timer = window.setTimeout(() => bringIntoView(id), 120);
    };
    window.addEventListener(START_EDIT_EVENT, follow);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(START_EDIT_EVENT, follow);
    };
  }, [bringIntoView]);

  // Typing past the edge makes the browser scroll the canvas itself, which drags the zoom buttons
  // off screen and never scrolls back. Only the camera moves the map.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const undoScroll = (event: Event) => {
      const element = event.target as HTMLElement;
      if (element !== canvas && !element.matches?.(".react-flow, .react-flow__renderer")) return;
      element.scrollLeft = 0;
      element.scrollTop = 0;
    };
    canvas.addEventListener("scroll", undoScroll, true);
    return () => canvas.removeEventListener("scroll", undoScroll, true);
  }, []);

  useEffect(() => {
    const centerHandler = () => fitView({ padding: 0.2, duration: 350 });
    window.addEventListener("mm-center", centerHandler);
    return () => window.removeEventListener("mm-center", centerHandler);
  }, [fitView]);

  // "Atalhos e ajuda" in the toolbar menu opens the help panel expanded.
  useEffect(() => {
    const helpHandler = () => {
      setShowHelp(true);
      setHelpMinimized(false);
      if (isMobile) {
        // Phones show one drawer at a time.
        setInspectorMinimized(true);
        setMiniMapMinimized(true);
      }
    };
    window.addEventListener("mm-help", helpHandler);
    return () => window.removeEventListener("mm-help", helpHandler);
  }, [isMobile]);

  useEffect(() => {
    const exportHandler = (event: Event) => {
      const { format } = (event as CustomEvent<{ format: ExportFormat }>).detail;
      // A picture is taken from the screen: the whole map, with nothing chosen or faded.
      const picture = format === "png" || format === "svg";
      if (picture) {
        setFocusId(null);
        setSelectedId(null);
        setSelectedEdgeId(null);
        setNodes((current) =>
          current.map((node) => (node.selected ? { ...node, selected: false } : node)),
        );
      }
      new Promise((resolve) => window.setTimeout(resolve, picture ? 450 : 0))
        .then(() => exportMap(format, map, nodes, edges))
        .then(() => toast.success("Mapa exportado."))
        .catch((error) => {
          console.error("Falha ao exportar mapa", error);
          toast.error("Não foi possível exportar o mapa.");
        });
    };
    window.addEventListener("mm-export", exportHandler);
    return () => window.removeEventListener("mm-export", exportHandler);
  }, [map, nodes, edges, setNodes]);

  useEffect(() => {
    const handler = (event: Event) => {
      const { id, patch } = (event as CustomEvent).detail as {
        id: string;
        patch: Partial<MindNodeData>;
      };
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
        ),
      );
    };
    window.addEventListener("mm-node-update", handler);
    return () => window.removeEventListener("mm-node-update", handler);
  }, [setNodes]);

  const [focusNoteSignal, setFocusNoteSignal] = useState(0);
  const openNotes = useCallback(
    (id: string) => {
      setSelectedId(id);
      setConnectMode(false);
      setShowInspector(true);
      setInspectorMinimized(false);
      if (isMobile) {
        setMiniMapMinimized(true);
        setHelpMinimized(true);
      }
      setFocusNoteSignal((signal) => signal + 1);
    },
    [isMobile, setConnectMode],
  );

  useEffect(() => {
    const handler = (event: Event) => openNotes((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener("mm-node-open-note", handler);
    return () => window.removeEventListener("mm-node-open-note", handler);
  }, [openNotes]);

  const connectedSet = useMemo(() => {
    // A selection that isn't in the map (e.g. a stale id) must not dim every node.
    if (!selectedId || !nodes.some((node) => node.id === selectedId)) return null;
    const connected = new Set<string>([selectedId]);
    edges.forEach((edge) => {
      if (edge.source === selectedId) connected.add(edge.target);
      if (edge.target === selectedId) connected.add(edge.source);
    });
    return connected;
  }, [selectedId, edges, nodes]);

  const rootNode = nodes.find((node) => node.data.isRoot);
  const { theme: appTheme } = useTheme();
  const { presetId, preset, nodeStyle, edgeShape, mapFont, canvas, ownCanvas } = mapLook(
    nodes,
    appTheme === "dark",
  );
  // Focus dimming for nodes and lines outside the selection. White on white needs a milder fade
  // than dark on dark, or the rest of the map disappears on the light theme.
  const dimNode = appTheme === "dark" ? 0.35 : 0.65;
  const dimEdge = appTheme === "dark" ? 0.3 : 0.5;
  // For event handlers registered once (the node context menu).
  const nodeStyleRef = useRef(nodeStyle);
  useEffect(() => {
    nodeStyleRef.current = nodeStyle;
  }, [nodeStyle]);
  const branches = useMemo(() => branchIndexes(nodes, edges), [nodes, edges]);

  const styledNodes = useMemo(
    () =>
      nodes.map((node) => {
        const look = nodeLook(node, { preset, nodeStyle, canvas }, branches.get(node.id));
        const faded = searchMatchSet
          ? !searchMatchSet.has(node.id)
          : Boolean(connectedSet && !connectedSet.has(node.id));
        return {
          ...node,
          hidden: hiddenIds.has(node.id),
          className: look.className,
          style: {
            ...node.style,
            ...look.variables,
            opacity: faded ? dimNode : 1,
            transition: "opacity 200ms ease",
          },
        };
      }),
    [nodes, connectedSet, searchMatchSet, hiddenIds, preset, branches, nodeStyle, canvas, dimNode],
  );

  const styledEdges = useMemo(
    () =>
      edges.map((edge) => {
        const involved = selectedId && (edge.source === selectedId || edge.target === selectedId);
        const isSelected = edge.id === selectedEdgeId;
        const { kind, ...look } = edgeLook(edge, { preset, edgeShape }, branches.get(edge.target));
        return {
          ...edge,
          hidden: hiddenIds.has(edge.source) || hiddenIds.has(edge.target),
          ...look,
          animated: kind === "graph" && Boolean(involved) && !liteMode,
          style: {
            ...look.style,
            ...(isSelected && {
              filter: "drop-shadow(0 0 3px var(--primary))",
              strokeWidth: Number(look.style.strokeWidth ?? 2) + 1,
            }),
            opacity:
              searchMatchSet || (selectedId && !involved) || (selectedEdgeId && !isSelected)
                ? dimEdge
                : 1,
            transition: "opacity 200ms ease",
          },
        };
      }),
    [
      edges,
      selectedId,
      selectedEdgeId,
      searchMatchSet,
      hiddenIds,
      liteMode,
      preset,
      branches,
      edgeShape,
      dimEdge,
    ],
  );

  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId) ?? null;

  const setMapTheme = useCallback(
    (id: ThemePresetId) =>
      setNodes((current) =>
        current.map((node) =>
          node.data.isRoot ? { ...node, data: { ...node.data, mapTheme: id } } : node,
        ),
      ),
    [setNodes],
  );

  const setNodeStyle = useCallback(
    (style: NodeBox) =>
      setNodes((current) =>
        current.map((node) => {
          if (node.data.isRoot) return { ...node, data: { ...node.data, nodeStyle: style } };
          return node;
        }),
      ),
    [setNodes],
  );

  const setMapFont = useCallback(
    (font: MapFont) =>
      setNodes((current) =>
        current.map((node) =>
          node.data.isRoot ? { ...node, data: { ...node.data, mapFont: font } } : node,
        ),
      ),
    [setNodes],
  );

  const setMapLayout = useCallback(
    (layout: MapLayout) => {
      const nextNodes = nodesRef.current.map((node) => {
        if (!node.data.isRoot) return node;
        const data: MindNodeData = { ...node.data, layout };
        if (layout === "right") delete data.layout;
        return { ...node, data };
      });
      const nextEdges = applyMapLayout(nextNodes, edgesRef.current, layout);
      const laidOut = layoutVisible(nextNodes, nextEdges, orientationOf(layout));
      setNodes(laidOut.nodes);
      setEdges(laidOut.edges);
      window.setTimeout(() => fitView({ padding: 0.2, duration: 350 }), 60);
    },
    [setNodes, setEdges, fitView],
  );

  const setEdgeShape = useCallback(
    (shape: EdgeShape) =>
      setNodes((current) =>
        current.map((node) =>
          node.data.isRoot ? { ...node, data: { ...node.data, edgeShape: shape } } : node,
        ),
      ),
    [setNodes],
  );

  const patchNodeAppearance = useCallback(
    (id: string, patch: NodeAppearance | null) =>
      setNodes((current) =>
        current.map((node) => {
          if (node.id !== id) return node;
          const next = patch ? sanitizeNodeAppearance(patch) : undefined;
          const data = { ...node.data, appearance: next };
          if (!next) delete data.appearance;
          return { ...node, data };
        }),
      ),
    [setNodes],
  );

  const patchEdgeAppearance = useCallback(
    (id: string, patch: EdgeAppearance | null) =>
      setEdges((current) =>
        current.map((edge) => {
          if (edge.id !== id) return edge;
          const next = patch ? sanitizeEdgeAppearance(patch) : undefined;
          const data = { ...edge.data, appearance: next };
          if (!next) delete data.appearance;
          return { ...edge, data };
        }),
      ),
    [setEdges],
  );

  const deleteEdge = useCallback(
    (id: string) => {
      setEdges((current) => current.filter((edge) => edge.id !== id));
      setSelectedEdgeId(null);
      toast.success("Conexão removida. Ctrl+Z desfaz.");
    },
    [setEdges],
  );

  // Keep the 🎨 panel on the tab of whatever is selected.
  useEffect(() => {
    const panel = useThemePanel.getState();
    if (!panel.open) return;
    if (selectedEdgeId) panel.setTab("edge");
    // The default selection ("root") may not exist in maps whose root has another id.
    else if (selectedId && nodesRef.current.some((node) => node.id === selectedId))
      panel.setTab("node");
    else if (panel.tab !== "map") panel.setTab("map");
  }, [selectedId, selectedEdgeId]);

  // Drag-to-connect: ReactFlow only connects when the pointer is released on (or near) a handle.
  // We also accept a release anywhere on the other node and pick the handle facing the source.
  const connectingFrom = useRef<{
    nodeId: string;
    handleId: string | null;
    handleType: "source" | "target" | null;
  } | null>(null);
  const [connecting, setConnecting] = useState(false);

  const onConnect = useCallback(
    (params: Connection) => {
      connectingFrom.current = null;
      if (!params.source || !params.target || params.source === params.target) return;
      const exists = edges.some(
        (edge) =>
          (edge.source === params.source && edge.target === params.target) ||
          (edge.source === params.target && edge.target === params.source),
      );
      if (exists) return;

      setEdges((currentEdges) =>
        addEdge(
          {
            ...params,
            id: `e-${params.source}-${params.target}-${Date.now()}`,
            data: { kind: "graph" },
          },
          currentEdges,
        ),
      );
    },
    [edges, setEdges],
  );

  const onConnectStart = useCallback(
    (
      _: unknown,
      params: { nodeId: string | null; handleId: string | null; handleType: string | null },
    ) => {
      connectingFrom.current = params.nodeId
        ? {
            nodeId: params.nodeId,
            handleId: params.handleId,
            handleType: params.handleType === "target" ? "target" : "source",
          }
        : null;
      setConnecting(true);
    },
    [],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      setConnecting(false);
      const from = connectingFrom.current;
      connectingFrom.current = null;
      if (!from) return; // ReactFlow already connected through a handle
      const point = "changedTouches" in event ? event.changedTouches[0] : event;
      if (!point) return;
      const targetId = nodeNearPoint(point.clientX, point.clientY, from.nodeId);
      if (!targetId || targetId === from.nodeId) return;
      const fromNode = nodesRef.current.find((node) => node.id === from.nodeId);
      const toNode = nodesRef.current.find((node) => node.id === targetId);
      if (!fromNode || !toNode) return;
      const facing = handleFacing(toNode, fromNode);
      if (from.handleType === "target") {
        onConnect({
          source: targetId,
          sourceHandle: `source-${facing}`,
          target: from.nodeId,
          targetHandle: from.handleId,
        });
      } else {
        onConnect({
          source: from.nodeId,
          sourceHandle: from.handleId,
          target: targetId,
          targetHandle: `target-${facing}`,
        });
      }
    },
    [onConnect],
  );

  const addChild = useCallback(
    (
      parentId: string,
      sibling = false,
      nodeData?: Partial<MindNodeData>,
      spawnSide?: "left" | "right" | "top" | "bottom",
    ) => {
      const parent = nodes.find((node) => node.id === parentId);
      if (!parent) return;
      // Beside the focused branch it would be born out of sight.
      if (parentId === focusId) sibling = false;
      if (!fitsLimit(maxNodes, nodes.length)) {
        reportActionError(new PlanLimitError("max_nodes_per_map"), "");
        return;
      }

      const id = crypto.randomUUID();
      const targetParent = sibling
        ? (edges.find((edge) => edge.target === parentId && edge.data?.kind !== "graph")?.source ??
          parentId)
        : parentId;
      const base = nodes.find((node) => node.id === targetParent) || parent;
      const resolvedSpawnSide =
        spawnSide || defaultChildSide(targetParent, nodes, edges, mapLayout);
      // A new child goes after the last sibling on the same side of the parent: below it for
      // left/right children, beside it for top/bottom ones.
      const sideways = resolvedSpawnSide === "left" || resolvedSpawnSide === "right";
      const siblingIds = new Set(
        edges
          .filter(
            (edge) =>
              edge.source === targetParent &&
              edge.data?.kind !== "graph" &&
              (edge.data?.treeSide ?? (orientation === "vertical" ? "bottom" : "right")) ===
                resolvedSpawnSide,
          )
          .map((edge) => edge.target),
      );
      const siblings = nodes.filter((node) => siblingIds.has(node.id));
      const preferredPosition = sideways
        ? {
            x: siblings.length
              ? siblings[siblings.length - 1].position.x
              : base.position.x + (resolvedSpawnSide === "left" ? -240 : 240),
            y: siblings.length
              ? Math.max(...siblings.map((node) => node.position.y)) + 70
              : base.position.y,
          }
        : {
            x: siblings.length
              ? Math.max(...siblings.map((node) => node.position.x)) + 200
              : base.position.x,
            y: siblings.length
              ? siblings[siblings.length - 1].position.y
              : base.position.y + (resolvedSpawnSide === "top" ? -140 : 140),
          };
      const resolvedPosition = findAvailableChildPosition(
        preferredPosition,
        nodes,
        new Set<string>([targetParent]),
        resolvedSpawnSide,
      );
      const handleIds = handlesForSide(resolvedSpawnSide);

      const newNode: Node<MindNodeData> = {
        id,
        type: "mind",
        position: resolvedPosition,
        data: {
          label: "Nova ideia",
          kind: map.mode === "project" ? "checklist" : "text",
          ...nodeData,
        },
      };

      // A new child of a folded branch opens the branch, or it would vanish right away.
      setNodes((currentNodes) => [
        ...currentNodes.map((node) => {
          if (node.id !== targetParent || !node.data.collapsed) return node;
          const data = { ...node.data };
          delete data.collapsed;
          return { ...node, data };
        }),
        newNode,
      ]);
      setEdges((currentEdges) => [
        ...currentEdges,
        {
          id: `e-${targetParent}-${id}`,
          source: targetParent,
          target: id,
          sourceHandle: handleIds.sourceHandle,
          targetHandle: handleIds.targetHandle,
          data: { kind: "tree", treeSide: resolvedSpawnSide },
        },
      ]);
      setSelectedId(id);
      // A fresh node opens ready for typing; nodes created with a label (e.g. a linked map) don't.
      if (!nodeData?.label) requestNodeEdit(id);
    },
    [nodes, edges, orientation, mapLayout, map.mode, setNodes, setEdges, maxNodes, focusId],
  );

  const onNodeClick: NodeMouseHandler = useCallback(
    (event, node) => {
      if (!(event.target as HTMLElement).closest("input, textarea")) leaveTextField();
      setSelectedEdgeId(null);
      if (connectMode) {
        if (!pendingSource) {
          setPendingSource(node.id);
          return;
        }

        if (pendingSource !== node.id) {
          const exists = edges.some(
            (edge) =>
              (edge.source === pendingSource && edge.target === node.id) ||
              (edge.source === node.id && edge.target === pendingSource),
          );
          if (!exists) {
            setEdges((currentEdges) => [
              ...currentEdges,
              {
                id: `e-${pendingSource}-${node.id}-${Date.now()}`,
                source: pendingSource,
                target: node.id,
                data: { kind: "graph" },
              },
            ]);
          }
          setPendingSource(null);
        }
        return;
      }

      setSelectedId(node.id);
    },
    [connectMode, pendingSource, edges, setEdges],
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const { id, side } = (event as CustomEvent).detail as {
        id: string;
        side?: "left" | "right" | "top" | "bottom";
      };
      addChild(id, false, undefined, side);
    };
    window.addEventListener("mm-node-add-child", handler);
    return () => window.removeEventListener("mm-node-add-child", handler);
  }, [addChild]);

  /** Room for `count` more topics in the plan; says so when there isn't. */
  const hasRoom = useCallback(
    (count: number) => {
      if (fitsLimit(maxNodes, nodesRef.current.length, count)) return true;
      reportActionError(new PlanLimitError("max_nodes_per_map"), "");
      return false;
    },
    [maxNodes],
  );

  const topicsOnScreen = useCallback((except?: ReadonlySet<string>) => {
    const { hidden } = collapseState(nodesRef.current, edgesRef.current);
    return nodesRef.current.filter((node) => !hidden.has(node.id) && !except?.has(node.id));
  }, []);

  /** Where topics hung on `parent` go in a free map: with its other children, covering nothing.
   *  `edges` has their lines, the first one to the parent. */
  const placeUnder = useCallback(
    (parent: Node<MindNodeData>, topics: Node<MindNodeData>[], lines: Edge[]) => {
      const moving = new Set(topics.map((node) => node.id));
      const others = topicsOnScreen(moving);
      const side = lines[0].data?.treeSide;
      const beside = new Set(
        edgesRef.current
          .filter(
            (edge) =>
              edge.source === parent.id &&
              edge.data?.kind !== "graph" &&
              edge.data?.treeSide === side,
          )
          .map((edge) => edge.target),
      );
      const siblings = others.filter((node) => beside.has(node.id));
      const block = layOutBeside(parent, topics, lines, siblings, orientation);
      return slideClear(block, others, orientation);
    },
    [topicsOnScreen, orientation],
  );

  /** Adds new topics under `parentId`, where they don't cover anything. `branch.nodes[0]` hangs
   *  on it, right after `afterId` (or after the last child). */
  const addBranch = useCallback(
    (parentId: string, branch: Branch, options: { duplicateOf?: string; notice: string }) => {
      const parent = nodesRef.current.find((node) => node.id === parentId);
      if (!parent || !hasRoom(branch.nodes.length)) return;
      const [top] = branch.nodes;
      const original = options.duplicateOf && parentEdge(edgesRef.current, options.duplicateOf);
      const side = defaultChildSide(parentId, nodesRef.current, edgesRef.current, mapLayout);
      const line: Edge = {
        ...(original || { ...handlesForSide(side), data: { kind: "tree", treeSide: side } }),
        id: `e-${parentId}-${top.id}`,
        source: parentId,
        target: top.id,
        selected: false,
      };
      // A repeated branch keeps its shape; one from elsewhere grows the way its new parent does.
      const inner = original ? branch.edges : turnTo(branch.edges, side);
      const placed = original
        ? slideClear(branch.nodes, topicsOnScreen(), orientation)
        : placeUnder(parent, branch.nodes, [line, ...inner]);
      setNodes((current) => [...unfolded(current, parentId), ...placed]);
      setEdges((current) => [
        ...(options.duplicateOf
          ? insertEdge(current, line, options.duplicateOf)
          : [...current, line]),
        ...inner,
      ]);
      selectTopic(top.id);
      toast.success(options.notice);
      window.setTimeout(() => bringIntoView(top.id), 350);
    },
    [
      hasRoom,
      topicsOnScreen,
      placeUnder,
      mapLayout,
      orientation,
      setNodes,
      setEdges,
      selectTopic,
      bringIntoView,
    ],
  );

  const duplicateBranch = useCallback(
    (id: string) => {
      const line = parentEdge(edgesRef.current, id);
      const branch = branchOf(id, nodesRef.current, edgesRef.current);
      if (!branch) return;
      if (!line) {
        toast.info("A ideia central não pode ser duplicada. Escolha um ramo.");
        return;
      }
      const total = branch.nodes.length;
      addBranch(line.source, cloneBranch(branch), {
        duplicateOf: id,
        notice: total === 1 ? "Tópico duplicado." : `Ramo duplicado: ${total} tópicos.`,
      });
    },
    [addBranch],
  );

  const pastePacked = useCallback(
    (parentId: string, packed: string | null) => {
      const branch = packed ? unpackBranch(packed) : null;
      if (!branch) return false;
      const total = branch.nodes.length;
      addBranch(parentId, cloneBranch(branch), {
        notice: total === 1 ? "1 tópico colado." : `Ramo colado: ${total} tópicos. Ctrl+Z desfaz.`,
      });
      return true;
    },
    [addBranch],
  );

  /** Keeps the branch for pasting; `null` when there is nothing to copy. */
  const copyBranch = useCallback((id: string) => {
    const branch = branchOf(id, nodesRef.current, edgesRef.current);
    if (!branch) return null;
    const text = branchToText(branch);
    const packed = packBranch(mapRef.current, branch);
    rememberCopy(text, packed);
    return { text, packed, total: branch.nodes.length };
  }, []);

  useEffect(() => {
    const onCopy = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, [contenteditable='true']")) return;
      if (keyIsForInterface(target) && !target?.closest("[data-row]")) return;
      // Text marked on the screen (a note, the help) is what the person wants to copy.
      if (!selectedId || !event.clipboardData || window.getSelection()?.toString()) return;
      const cut = event.type === "cut";
      if (cut && isRootId(selectedId)) return;
      const copy = copyBranch(selectedId);
      if (!copy) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", copy.text);
      event.clipboardData.setData(BRANCH_MIME, copy.packed);
      const what = copy.total === 1 ? "Tópico" : "Ramo";
      if (cut) deleteBranch(selectedId);
      toast.success(`${what} ${cut ? "recortado" : "copiado"}. Ctrl+V cola em outro tópico.`);
    };
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    return () => {
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
    };
  }, [selectedId, copyBranch, deleteBranch]);

  // Pictures on topics: picked from a file, pasted (Ctrl+V) or dropped onto a topic.
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imageTargetRef = useRef<string | null>(null);
  const attachImage = useCallback(
    async (id: string, file: Blob) => {
      try {
        const image = await fileToNodeImage(file);
        setNodes((current) =>
          current.map((node) =>
            node.id === id ? { ...node, data: { ...node.data, image } } : node,
          ),
        );
      } catch (error) {
        if (error instanceof NodeImageError) toast.error(error.message);
        else reportActionError(error, "Não foi possível usar essa imagem.");
      }
    },
    [setNodes],
  );
  const pickImageFor = useCallback((id: string) => {
    imageTargetRef.current = id;
    imageInputRef.current?.click();
  }, []);
  useEffect(() => {
    const handler = (event: Event) =>
      pickImageFor((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener("mm-node-pick-image", handler);
    return () => window.removeEventListener("mm-node-pick-image", handler);
  }, [pickImageFor]);

  useEffect(() => {
    const handler = (event: Event) => {
      const { id, action } = (event as CustomEvent).detail as {
        id: string;
        action:
          | "add-child"
          | "add-sibling"
          | "edit"
          | "notes"
          | "connect"
          | "toggle-box"
          | "create-linked-map"
          | "toggle-collapse"
          | "pick-image"
          | "focus"
          | "duplicate"
          | "copy"
          | "paste"
          | "delete";
      };

      if (action === "focus") {
        focusOn(id);
        return;
      }

      if (action === "duplicate") {
        duplicateBranch(id);
        return;
      }

      if (action === "copy") {
        const copy = copyBranch(id);
        if (!copy) return;
        // Also as text, for other programs. Without permission, pasting here still works.
        void navigator.clipboard?.writeText(copy.text).catch(() => undefined);
        toast.success(
          `${copy.total === 1 ? "Tópico" : "Ramo"} copiado. Abra o menu de outro tópico e escolha “Colar ramo aqui”.`,
        );
        return;
      }

      if (action === "paste") {
        pastePacked(id, lastCopy());
        return;
      }

      if (action === "pick-image") {
        setSelectedId(id);
        pickImageFor(id);
        return;
      }

      if (action === "toggle-collapse") {
        const node = nodes.find((item) => item.id === id);
        if (node) setCollapsed(id, !node.data.collapsed);
        return;
      }

      if (action === "notes") {
        openNotes(id);
        return;
      }

      if (action === "edit") {
        setSelectedId(id);
        requestNodeEdit(id);
        return;
      }

      if (action === "add-child") {
        setSelectedId(id);
        addChild(id, false);
        return;
      }

      if (action === "add-sibling") {
        setSelectedId(id);
        addChild(id, true);
        return;
      }

      if (action === "toggle-box") {
        setNodes((current) =>
          current.map((node) => {
            if (node.id !== id) return node;
            const plainNow = (node.data.appearance?.box ?? nodeStyleRef.current) === "text";
            const box: NodeBox = plainNow ? "box" : "text";
            // Matching the map's default needs no override.
            const appearance: NodeAppearance = { ...node.data.appearance, box };
            if (box === nodeStyleRef.current) delete appearance.box;
            const clean = sanitizeNodeAppearance(appearance);
            const data = { ...node.data, appearance: clean };
            if (!clean) delete data.appearance;
            return { ...node, data };
          }),
        );
        return;
      }

      if (action === "connect") {
        setSelectedId(id);
        setConnectMode(true);
        setPendingSource(id);
        return;
      }

      if (action === "delete") {
        if (isRootId(id)) return;
        deleteBranch(id);
        return;
      }

      if (action === "create-linked-map") {
        void (async () => {
          const sourceNode = nodes.find((node) => node.id === id);
          if (!sourceNode) return;
          // Without room for its balloon, the new map would be left loose in the library.
          if (!fitsLimit(maxNodes, nodes.length, 1)) {
            reportActionError(new PlanLimitError("max_nodes_per_map"), "");
            return;
          }

          const linkedMap = createBlankMap(
            { id: map.ownerId, email: map.ownerEmail },
            `${plainText(sourceNode.data.label) || "Mapa"} - conectado`,
            map.mode,
            { folderId: map.folderId, parentMapId: map.id },
          );

          await upsertMap(linkedMap);
          addChild(id, false, {
            label: linkedMap.title,
            kind: "link",
            url: `/editor/${linkedMap.id}`,
            linkedMapId: linkedMap.id,
          });
          toast.success("Submapa criado com sucesso.");
        })().catch((error) => {
          reportActionError(error, "Não foi possível criar o submapa agora.");
        });
      }
    };

    window.addEventListener("mm-node-action", handler);
    return () => window.removeEventListener("mm-node-action", handler);
  }, [
    openNotes,
    focusOn,
    duplicateBranch,
    copyBranch,
    pastePacked,
    addChild,
    edges,
    map.folderId,
    map.id,
    map.mode,
    map.ownerEmail,
    map.ownerId,
    nodes,
    setCollapsed,
    pickImageFor,
    setConnectMode,
    setEdges,
    setNodes,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const targetTag = (event.target as HTMLElement)?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA") return;
      // The audio player's own buttons: Enter or Tab there must not create topics. Undo still works.
      const undoing = (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key);
      if (!undoing && (event.target as Element | null)?.closest?.("[data-own-keys]")) return;
      if (!undoing && keyIsForInterface(event.target)) return;

      if (event.key === "Escape" && focusId && !connectMode) {
        setFocusId(null);
        return;
      }
      if (event.key === "Escape") {
        setConnectMode(false);
        setPendingSource(null);
        setSelectedId(null);
        return;
      }

      if (event.ctrlKey || event.metaKey) {
        const key = event.key.toLowerCase();
        if (key === "z" || key === "y") {
          event.preventDefault();
          if (key === "y" || event.shiftKey) redo();
          else undo();
          return;
        }
        if (key === "d" && selectedId) {
          event.preventDefault();
          duplicateBranch(selectedId);
          return;
        }
      }

      // The list has its own keys; here they would change the map behind it.
      if (list) return;

      const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
      const direction = plain ? directionOfKey(event.key) : null;
      if (direction) {
        event.preventDefault();
        const onScreen = nodesRef.current.filter((node) => !hiddenIds.has(node.id));
        const start = focusId ?? onScreen.find((node) => node.data.isRoot)?.id;
        const next =
          selectedId && !hiddenIds.has(selectedId)
            ? neighborTopic(selectedId, direction, onScreen, edgesRef.current)
            : start;
        if (!next) return;
        // A field or a balloon clicked before would keep its own focus ring.
        (document.activeElement as HTMLElement | null)?.blur?.();
        selectTopic(next);
        bringIntoView(next);
        return;
      }

      if (!selectedId) {
        if (selectedEdgeId && (event.key === "Delete" || event.key === "Backspace")) {
          event.preventDefault();
          deleteEdge(selectedEdgeId);
        }
        return;
      }

      if (event.key === "F2") {
        event.preventDefault();
        requestNodeEdit(selectedId);
      } else if (plain && event.key.toLowerCase() === "f") {
        event.preventDefault();
        if (focusId === selectedId) setFocusId(null);
        else focusOn(selectedId);
      } else if (event.key === "-" && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setCollapsed(selectedId, true);
      } else if ((event.key === "+" || event.key === "=") && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setCollapsed(selectedId, false);
      } else if (event.key === "Enter") {
        event.preventDefault();
        addChild(selectedId, true);
      } else if (event.key === "Tab") {
        event.preventDefault();
        addChild(selectedId, false);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        if (isRootId(selectedId)) return;
        event.preventDefault();
        deleteBranch(selectedId);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedId,
    selectedEdgeId,
    deleteEdge,
    addChild,
    setCollapsed,
    edges,
    setNodes,
    setEdges,
    setConnectMode,
    connectMode,
    undo,
    redo,
    list,
    focusId,
    focusOn,
    hiddenIds,
    duplicateBranch,
    selectTopic,
    bringIntoView,
  ]);

  // A list (from notes, a document or ChatGPT) turns each line into a topic under the given one;
  // indentation makes sub-topics. One undo removes it all.
  const pasteOutline = useCallback(
    (parentId: string, text: string) => {
      const items = parseOutline(text);
      const parent = nodesRef.current.find((node) => node.id === parentId);
      if (!items.length || !parent) return false;
      const total = countOutline(items);
      if (!hasRoom(total)) return true;

      const side = defaultChildSide(parentId, nodesRef.current, edgesRef.current, mapLayout);
      const kind = map.mode === "project" ? "checklist" : "text";
      const newNodes: Node<MindNodeData>[] = [];
      const newEdges: Edge[] = [];
      const add = (list: OutlineItem[], parentNodeId: string) => {
        for (const item of list) {
          const id = crypto.randomUUID();
          const url = /^https?:\/\/\S+$/i.test(item.label) ? item.label : undefined;
          newNodes.push({
            id,
            type: "mind",
            position: { ...parent.position },
            data: url ? { label: item.label, kind: "link", url } : { label: item.label, kind },
          });
          newEdges.push({
            id: `e-${parentNodeId}-${id}`,
            source: parentNodeId,
            target: id,
            ...handlesForSide(side),
            data: { kind: "tree", treeSide: side },
          });
          add(item.children, id);
        }
      };
      add(items, parentId);

      // Free maps keep these positions; tree maps are laid out again right after anyway.
      const placed = placeUnder(parent, newNodes, newEdges);
      setNodes((current) => [...unfolded(current, parentId), ...placed]);
      setEdges((current) => [...current, ...newEdges]);
      selectTopic(newNodes[0].id);
      toast.success(total === 1 ? "1 tópico colado." : `${total} tópicos colados. Ctrl+Z desfaz.`);
      // Pasted branches may be born past the edges; show them once the tree settles.
      window.setTimeout(() => fitView({ padding: 0.2, maxZoom: 1.1, duration: 350 }), 350);
      return true;
    },
    [hasRoom, placeUnder, mapLayout, map.mode, setNodes, setEdges, selectTopic, fitView],
  );

  // Ctrl+V on the map: a picture, a branch copied in Mindora, or a list.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const current = nodesRef.current;
      const pastedImage = imageFromTransfer(event.clipboardData);
      if (pastedImage) {
        // A copied picture goes on the selected topic, or on the central idea.
        const targetId =
          (selectedId && current.some((node) => node.id === selectedId) && selectedId) ||
          current.find((node) => node.data.isRoot)?.id;
        if (!targetId) return;
        event.preventDefault();
        void attachImage(targetId, pastedImage);
        return;
      }
      const parentId =
        (selectedId && current.some((node) => node.id === selectedId) && selectedId) ||
        focusId ||
        current.find((node) => node.data.isRoot)?.id;
      if (!parentId) return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
      const packed = event.clipboardData?.getData(BRANCH_MIME) || copyBehindText(text);
      if (pastePacked(parentId, packed) || pasteOutline(parentId, text)) event.preventDefault();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [selectedId, focusId, attachImage, pastePacked, pasteOutline]);

  // The list changes the same topics and lines as the map.
  const outlineActions = useMemo<OutlineActions>(() => {
    /** Free maps don't arrange themselves: what moved goes beside its new parent. */
    const rearrange = (id: string, next: Edge[] | null) => {
      if (!next) return;
      setEdges(next);
      const parentId = parentEdge(next, id)?.source;
      const parent = nodesRef.current.find((node) => node.id === parentId);
      const branch = branchOf(id, nodesRef.current, next);
      if (!parent || !branch) return;
      const placed = placeUnder(parent, branch.nodes, [parentEdge(next, id)!, ...branch.edges]);
      const places = new Map(placed.map((node) => [node.id, node.position]));
      setNodes((current) =>
        unfolded(current, parent.id).map((node) => {
          const position = places.get(node.id);
          return position ? { ...node, position } : node;
        }),
      );
    };
    return {
      select: setSelectedId,
      patch: (id, patch) =>
        setNodes((current) =>
          current.map((node) =>
            node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
          ),
        ),
      add: (id, asChild) => {
        const parentId = asChild ? id : parentEdge(edgesRef.current, id)?.source;
        const parent = nodesRef.current.find((node) => node.id === parentId);
        if (!parent || !hasRoom(1)) return null;
        const side = defaultChildSide(parent.id, nodesRef.current, edgesRef.current, mapLayout);
        const node: Node<MindNodeData> = {
          id: crypto.randomUUID(),
          type: "mind",
          position: parent.position,
          data: { label: "", kind: map.mode === "project" ? "checklist" : "text" },
        };
        const line: Edge = {
          id: `e-${parent.id}-${node.id}`,
          source: parent.id,
          target: node.id,
          ...handlesForSide(side),
          data: { kind: "tree", treeSide: side },
        };
        const placed = placeUnder(parent, [node], [line]);
        setNodes((current) => [...unfolded(current, parent.id), ...placed]);
        setEdges((current) => insertEdge(current, line, asChild ? null : id));
        setSelectedId(node.id);
        return node.id;
      },
      indent: (id) => rearrange(id, indentTopic(edgesRef.current, id)),
      outdent: (id) => {
        // Out of the focused branch it would leave the list.
        if (parentEdge(edgesRef.current, id)?.source === focusId) return;
        rearrange(id, outdentTopic(edgesRef.current, id));
      },
      shift: (id, step) => setEdges((current) => shiftTopic(current, id, step) ?? current),
      remove: deleteBranch,
      pasteLines: pasteOutline,
      undo,
      redo,
    };
  }, [
    mapLayout,
    map.mode,
    focusId,
    hasRoom,
    placeUnder,
    setNodes,
    setEdges,
    deleteBranch,
    pasteOutline,
    undo,
    redo,
  ]);

  const patchNode = useCallback(
    (id: string, patch: Partial<MindNodeData>) => {
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
        ),
      );
    },
    [setNodes],
  );

  const keywordConnect = useCallback(
    (id: string, scope: "one" | "all") => {
      const source = nodes.find((node) => node.id === id);
      if (!source) return;

      const tokens = new Set(tokenize(plainText(source.data.label)));
      if (tokens.size === 0) {
        toast.warning("O balão precisa ter palavras significativas para sugerir conexões.");
        return;
      }

      const scored = nodes
        .filter((node) => node.id !== id)
        .map((node) => {
          const words = tokenize(plainText(node.data.label));
          const matches = words.filter((word) => tokens.has(word));
          return { node, score: matches.length };
        })
        .filter((entry) => entry.score > 0)
        .sort((left, right) => right.score - left.score);

      if (scored.length === 0) {
        toast.info("Nenhum balão com palavra-chave em comum foi encontrado.");
        return;
      }

      const targets = scope === "one" ? [scored[0].node] : scored.map((entry) => entry.node);
      const newEdges: Edge[] = [];

      targets.forEach((target) => {
        const exists = edges.some(
          (edge) =>
            (edge.source === id && edge.target === target.id) ||
            (edge.source === target.id && edge.target === id),
        );
        if (!exists) {
          newEdges.push({
            id: `e-kw-${id}-${target.id}-${Date.now()}`,
            source: id,
            target: target.id,
            data: { kind: "graph" },
          });
        }
      });

      if (newEdges.length > 0) {
        setEdges((currentEdges) => [...currentEdges, ...newEdges]);
        toast.success(
          scope === "one"
            ? "Conexão sugerida adicionada."
            : `${newEdges.length} conexões por palavra-chave foram criadas.`,
        );
      }
    },
    [nodes, edges, setEdges],
  );

  const persistViewport = useCallback((nextViewport: Viewport | ViewportState) => {
    const normalized = {
      x: Number(nextViewport.x.toFixed(2)),
      y: Number(nextViewport.y.toFixed(2)),
      zoom: Number(nextViewport.zoom.toFixed(3)),
    };
    if (
      normalized.x === lastSavedViewport.current.x &&
      normalized.y === lastSavedViewport.current.y &&
      normalized.zoom === lastSavedViewport.current.zoom
    ) {
      return;
    }
    lastSavedViewport.current = normalized;
    setViewport(normalized);
  }, []);

  const selectedNode = selectedId ? nodes.find((node) => node.id === selectedId) : null;

  const proximityHintEdge = useMemo(() => {
    // Only a hint while connecting; outside that mode it was noise on every hover.
    if (!connectMode || !hoverId || !selectedId || hoverId === selectedId) return null;
    const source = nodes.find((node) => node.id === selectedId);
    const target = nodes.find((node) => node.id === hoverId);
    if (!source || !target) return null;

    const dx = source.position.x - target.position.x;
    const dy = source.position.y - target.position.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > 220) return null;

    const exists = edges.some(
      (edge) =>
        (edge.source === selectedId && edge.target === hoverId) ||
        (edge.source === hoverId && edge.target === selectedId),
    );
    return exists ? null : { source: selectedId, target: hoverId };
  }, [connectMode, hoverId, selectedId, nodes, edges]);

  const toggleInspector = useCallback(() => {
    if (!selectedNode) return;

    if (isMobile) {
      setShowInspector(true);
      setInspectorMinimized((current) => {
        const next = !current;
        if (!next) {
          setMiniMapMinimized(true);
          setHelpMinimized(true);
        }
        return next;
      });
      return;
    }

    setShowInspector(true);
    setInspectorMinimized((current) => !current);
  }, [isMobile, selectedNode]);

  const toggleMiniMap = useCallback(() => {
    if (isMobile) {
      setShowMiniMap(true);
      setMiniMapMinimized((current) => {
        const next = !current;
        if (!next) {
          setInspectorMinimized(true);
          setHelpMinimized(true);
        }
        return next;
      });
      return;
    }

    setShowMiniMap(true);
    setMiniMapMinimized((current) => !current);
  }, [isMobile]);

  const toggleHelp = useCallback(() => {
    if (isMobile) {
      setShowHelp(true);
      setHelpMinimized((current) => {
        const next = !current;
        if (!next) {
          setInspectorMinimized(true);
          setMiniMapMinimized(true);
        }
        return next;
      });
      return;
    }

    setShowHelp(true);
    setHelpMinimized((current) => !current);
  }, [isMobile]);

  const mobilePanelExpanded =
    isMobile &&
    ((selectedNode && !connectMode && showInspector && !inspectorMinimized) ||
      (showMiniMap && !miniMapMinimized) ||
      (showHelp && !helpMinimized));

  // Phones and tablets have no Tab/Enter: node creation lives in the thumb zone.
  const nodeCreateButtons = selectedNode && (
    <>
      <button
        type="button"
        onClick={() => addChild(selectedNode.id, false)}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        <Plus size={16} /> Filho
      </button>
      {!selectedNode.data.isRoot && (
        <button
          type="button"
          onClick={() => addChild(selectedNode.id, true)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-medium"
        >
          <Plus size={16} /> Irmão
        </button>
      )}
    </>
  );

  return (
    <div
      ref={canvasRef}
      onDragOver={(event) => {
        if (Array.from(event.dataTransfer.types).includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        const file = imageFromTransfer(event.dataTransfer);
        if (!file) return;
        event.preventDefault();
        const nodeElement = (
          document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null
        )?.closest<HTMLElement>(".react-flow__node");
        const id = nodeElement?.dataset.id ?? selectedId;
        if (!id) {
          toast.info("Solte a imagem em cima de um tópico.");
          return;
        }
        setSelectedId(id);
        void attachImage(id, file);
      }}
      className={`relative h-full w-full mm-font-${mapFont} ${presetId === "suave" ? "mm-soft" : ""} ${connectMode ? "cursor-crosshair" : ""} ${connecting ? "mm-connecting" : ""}`}
      style={
        ownCanvas
          ? ({ background: canvas, "--mm-canvas": canvas } as React.CSSProperties)
          : undefined
      }
    >
      <div className="h-full w-full" inert={list}>
        <BranchInfoContext.Provider value={branchInfo}>
          <KeyHintContext.Provider value={nodes.length < 8}>
            <ReactFlow
              nodes={styledNodes}
              edges={styledEdges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={onNodeClick}
              onNodeMouseEnter={(_, node) => setHoverId(node.id)}
              onNodeMouseLeave={() => setHoverId(null)}
              onPaneClick={() => {
                leaveTextField();
                setSelectedEdgeId(null);
                setSelectedId(null);
                setPendingSource(null);
              }}
              onMoveEnd={(_, nextViewport) => persistViewport(nextViewport)}
              onEdgeClick={(_, edge) => {
                // Clicking a line selects it and opens its appearance (it used to jump straight to a
                // "remove connection" dialog, easy to trigger by accident).
                setSelectedId(null);
                setSelectedEdgeId(edge.id);
                useThemePanel.getState().show("edge");
              }}
              // Our edge auto-pan scales speed with the distance to the edge (ReactFlow's is fixed).
              autoPanOnNodeDrag={false}
              onNodeDrag={autoPan.onNodeDrag}
              onNodeDragStop={autoPan.onNodeDragStop}
              nodeTypes={nodeTypes}
              edgeTypes={EDGE_TYPES}
              defaultViewport={map.viewport}
              // The saved viewport is usually framed on a desktop and can leave the map off screen on
              // a phone; compact screens frame the whole map once nodes are measured. So does a map
              // nobody has looked at yet, which would open with its center idea in the corner.
              fitView={isMobile || isTouch || isUnframed(map.viewport)}
              // On a phone, a wide map opens readable from its middle rather than whole and tiny.
              fitViewOptions={{ padding: isMobile ? 0.1 : 0.25, minZoom: 0.45, maxZoom: 1.1 }}
              // "Centralizar" on a phone needs to go below ReactFlow's 0.5 to show a whole map.
              minZoom={0.2}
              proOptions={{ hideAttribution: true }}
              deleteKeyCode={null}
              // The arrows walk through the map; ReactFlow would push the clicked topic instead.
              disableKeyboardA11y
              // Large maps only render what is on screen; small ones skip the bookkeeping.
              onlyRenderVisibleElements={nodes.length > VISIBLE_ONLY_THRESHOLD}
              nodesConnectable
              connectOnClick={false}
              onConnectStart={onConnectStart}
              // The line drawn while dragging a connection matches the map's line shape.
              connectionLineType={
                edgeShape === "bracket" ? ConnectionLineType.SmoothStep : ConnectionLineType.Bezier
              }
              connectionLineStyle={{ stroke: "var(--primary)", strokeWidth: 2 }}
              onConnectEnd={onConnectEnd}
              // Snap to a handle from farther away than ReactFlow's default 20px.
              connectionRadius={40}
            >
              <Background gap={24} size={1} color={preset.dots ?? "oklch(0.7 0.02 270 / 0.25)"} />
              <Controls
                position="bottom-left"
                className={isMobile ? "!hidden" : "!shadow-none !mb-20 !ml-3"}
                showInteractive={false}
                showZoom={false}
                showFitView={false}
              >
                {(
                  [
                    ["Aproximar", Plus, () => zoomIn({ duration: 200 })],
                    ["Afastar", Minus, () => zoomOut({ duration: 200 })],
                    ["Ver o mapa todo", Maximize, () => fitView({ padding: 0.2, duration: 350 })],
                  ] as const
                ).map(([label, Icon, action]) => (
                  <ControlButton key={label} onClick={action} title={label} aria-label={label}>
                    <Icon className="!fill-none" />
                  </ControlButton>
                ))}
              </Controls>
              {showMiniMap && !miniMapMinimized && (
                <MiniMap
                  position="bottom-right"
                  style={{ bottom: isMobile ? 72 : 16, right: 12 }}
                  className="!rounded-2xl !border !border-border !bg-card/95 !shadow-[var(--shadow-soft)]"
                  maskColor="oklch(0 0 0 / 0.08)"
                  nodeColor={() => "oklch(0.55 0.22 280)"}
                  pannable
                  zoomable
                />
              )}
            </ReactFlow>
          </KeyHintContext.Provider>
        </BranchInfoContext.Provider>
      </div>

      {list && (
        <OutlineView
          nodes={nodes}
          edges={edges}
          topId={focusId}
          selectedId={selectedId}
          actions={outlineActions}
        />
      )}

      {/* The topic the arrows reached, for screen readers. */}
      <p className="sr-only" aria-live="polite">
        {!list && selectedNode ? plainText(selectedNode.data.label) : ""}
      </p>

      {focusId && !searchOpen && !connectMode && (
        <div className="absolute left-1/2 top-16 z-[15] flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-full border border-primary/40 bg-card py-1 pl-3 pr-1 text-sm text-card-foreground shadow-[var(--shadow-soft)] pointer-coarse:top-20">
          <Focus size={15} className="shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 truncate">
            Só este ramo:{" "}
            <strong className="font-semibold">
              {plainText(nodes.find((node) => node.id === focusId)?.data.label ?? "")}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setFocusId(null)}
            title="Ver o mapa todo (Esc)"
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/20 pointer-coarse:min-h-11"
          >
            <X size={13} /> Ver tudo
          </button>
        </div>
      )}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          const id = imageTargetRef.current;
          event.target.value = "";
          if (file && id) void attachImage(id, file);
        }}
      />

      {searchOpen && (
        <MapSearch
          query={searchQuery}
          onQuery={(query) => {
            setSearchQuery(query);
            setSearchIndex(-1);
          }}
          total={searchMatches.length}
          index={searchIndex}
          onStep={stepSearch}
          onClose={closeSearch}
          focusSignal={searchFocusSignal}
        />
      )}
      {conflict && (
        <SaveConflictDialog
          map={map}
          latest={conflict.latest}
          local={conflict.local ?? { nodes, edges }}
          onResolved={resolveConflict}
        />
      )}

      {connectMode && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-soft)]">
          {pendingSource
            ? "Clique no balão de destino..."
            : "Modo conexão: selecione o balão de origem"}
        </div>
      )}

      {proximityHintEdge && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full border border-primary/50 bg-card px-3 py-1 text-xs text-primary animate-pulse">
          Sugestão: conectar balões próximos
        </div>
      )}

      {!list && showInspector && (isMobile ? Boolean(selectedNode) : true) && (
        <FloatingPanel
          id="inspector"
          title="Propriedades"
          icon={<SlidersHorizontal size={16} />}
          open={showInspector}
          minimized={inspectorMinimized}
          mobile={isMobile}
          position={panelPositions.inspector}
          widthClassName="w-[340px]"
          onToggle={toggleInspector}
          onMinimize={() => setInspectorMinimized(true)}
          onClose={() => setShowInspector(false)}
          onPositionChange={moveInspector}
        >
          <PropertiesPanel
            node={selectedNode ?? null}
            focusNoteSignal={focusNoteSignal}
            onPatch={patchNode}
            onDelete={deleteBranch}
            onKeywordConnect={keywordConnect}
            onPickImage={pickImageFor}
          />
        </FloatingPanel>
      )}

      {!list && showMiniMap && miniMapMinimized && !isMobile && (
        <FloatingPanel
          id="minimap"
          title="Minimapa"
          icon={<MiniMapIcon size={16} />}
          open
          minimized
          mobile={false}
          position={panelPositions.minimap}
          onToggle={toggleMiniMap}
          onMinimize={() => setMiniMapMinimized(true)}
          onClose={() => setShowMiniMap(false)}
          onPositionChange={moveMiniMap}
        >
          {null}
        </FloatingPanel>
      )}

      {!list && showMiniMap && !miniMapMinimized && !isMobile && (
        <button
          type="button"
          onClick={() => setMiniMapMinimized(true)}
          className="absolute bottom-[174px] right-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground shadow-[var(--shadow-soft)] hover:bg-muted hover:text-foreground pointer-coarse:min-h-11"
          aria-label="Minimizar minimapa"
        >
          <Minus size={12} /> Minimapa
        </button>
      )}

      {showHelp && (
        <FloatingPanel
          id="help"
          title="Ajuda rápida"
          icon={<CircleHelp size={16} />}
          open={showHelp}
          minimized={helpMinimized}
          mobile={isMobile}
          position={panelPositions.help}
          widthClassName="w-[290px]"
          onToggle={toggleHelp}
          onMinimize={() => setHelpMinimized(true)}
          onClose={() => setShowHelp(false)}
          onPositionChange={moveHelp}
        >
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              <Kbd>Duplo-clique</Kbd> no balão edita o texto · <Kbd>+</Kbd> ao passar o mouse cria
              um filho
            </p>
            <p>
              <Kbd>Tab</Kbd> cria filho · <Kbd>Enter</Kbd> cria irmão · <Kbd>−</Kbd> / <Kbd>+</Kbd>{" "}
              recolhe e abre o ramo
            </p>
            <p>
              <Kbd>← ↑ ↓ →</Kbd> andam pelo mapa · <Kbd>F</Kbd> mostra só o ramo escolhido e{" "}
              <Kbd>Esc</Kbd> volta ao mapa todo
            </p>
            <p>
              <Kbd>Ctrl+D</Kbd> duplica o ramo · <Kbd>Ctrl+C</Kbd> copia e <Kbd>Ctrl+V</Kbd> cola em
              outro tópico, até de outro mapa
            </p>
            <p>
              <Kbd>Ctrl+F</Kbd> busca no mapa · <Kbd>Ctrl+V</Kbd> cola uma lista como ramos, ou uma
              imagem no tópico
            </p>
            <p>
              Editando um balão: <Kbd>Ctrl+B</Kbd> negrito · <Kbd>Ctrl+I</Kbd> itálico ·{" "}
              <Kbd>Shift+Enter</Kbd> nova linha
            </p>
            <p>
              <Kbd>Ctrl+Z</Kbd> desfaz · <Kbd>Ctrl+Shift+Z</Kbd> refaz · <Kbd>Del</Kbd> remove
            </p>
            <p>
              <Kbd>Clique direito</Kbd> abre menu de ações no balão
            </p>
            {isMobile && (
              <p>
                Toque no balão para selecionar e use as abas inferiores para expandir os painéis.
              </p>
            )}
            {onShowTour && (
              <div className="border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setHelpMinimized(true);
                    onShowTour();
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <RotateCcw size={13} />
                  Refazer tour de boas-vindas
                </button>
              </div>
            )}
          </div>
        </FloatingPanel>
      )}

      {/* Tablets and other touch screens that aren't compact: same node creation, own bar. */}
      {isTouch && !isMobile && selectedNode && !listening && !list && (
        <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border/80 bg-card/95 p-2 shadow-[var(--shadow-soft)]">
          {nodeCreateButtons}
        </div>
      )}

      {isMobile && !mobilePanelExpanded && !listening && !list && (
        <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-full border border-border/80 bg-card/95 p-2 shadow-[var(--shadow-soft)]">
          {/* Phones have no Tab/Enter: node creation lives in the thumb zone. */}
          {selectedNode && (
            <>
              {nodeCreateButtons}
              <span className="h-6 w-px shrink-0 bg-border" aria-hidden />
            </>
          )}
          {selectedNode && (
            <PanelDockItem
              label="Propriedades"
              icon={<PanelRightOpen size={14} />}
              active={!inspectorMinimized}
              minimized={inspectorMinimized}
              onClick={toggleInspector}
            />
          )}
          <PanelDockItem
            label="Minimapa"
            icon={<MiniMapIcon size={14} />}
            active={!miniMapMinimized}
            minimized={miniMapMinimized}
            onClick={toggleMiniMap}
          />
        </div>
      )}

      {userId && !list && (
        <ContextualTip
          userId={userId}
          nodeCount={nodes.length}
          graphEdgeCount={edges.filter((e) => e.data?.kind === "graph").length}
          paused={connectMode}
        />
      )}

      {/* Closed by a conflict too: nothing should be talking behind that question. */}
      {listening && !conflict && (
        <AudioSummary nodes={nodes} edges={edges} onClose={onStopListening} mobile={isMobile} />
      )}

      {themePanelOpen && (
        <ThemePanel
          presetId={presetId}
          onPreset={setMapTheme}
          edgeShape={edgeShape}
          onEdgeShape={setEdgeShape}
          layout={mapLayout}
          onLayout={setMapLayout}
          nodeStyle={nodeStyle}
          onNodeStyle={setNodeStyle}
          mapFont={mapFont}
          onMapFont={setMapFont}
          node={selectedNode ?? null}
          onNodeAppearance={patchNodeAppearance}
          edge={selectedEdge}
          onEdgeAppearance={patchEdgeAppearance}
          onDeleteEdge={deleteEdge}
          mobile={isMobile}
        />
      )}
    </div>
  );
}

export function MindMapEditor(props: Props) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  );
}
