// The look of a whole map (theme, letters, line shape) and what it gives to each topic and line.
// Used by the editor and by the review on the map, so both always show the same drawing.
import type { Edge, Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";
import {
  canvasColor,
  edgeStyle,
  mapFontOf,
  nodeVariables,
  presetById,
  type EdgeAppearance,
  type EdgeShape,
  type NodeBox,
} from "./themes";

export function mapLook(nodes: Node<MindNodeData>[], dark: boolean) {
  const root = nodes.find((node) => node.data.isRoot)?.data;
  const presetId = root?.mapTheme ?? "default";
  const preset = presetById(presetId);
  const canvas = canvasColor(preset, dark);
  // A theme can suggest its own node style ("Suave": text only) until the map picks one.
  const nodeStyle: NodeBox = root?.nodeStyle ?? preset.defaultBox ?? "box";
  const edgeShape: EdgeShape = root?.edgeShape ?? preset.defaultEdgeShape ?? "bracket";
  return {
    presetId,
    preset,
    nodeStyle,
    edgeShape,
    mapFont: mapFontOf(nodes),
    canvas,
    /** Whether the theme paints its own background instead of the app's. */
    ownCanvas: Boolean(preset.canvas || (preset.canvasLight && !dark)),
  };
}

export type MapLook = ReturnType<typeof mapLook>;

export function nodeLook(
  node: Node<MindNodeData>,
  { preset, nodeStyle, canvas }: Pick<MapLook, "preset" | "nodeStyle" | "canvas">,
  branch: number | undefined,
) {
  const root = Boolean(node.data.isRoot);
  const plain = (node.data.appearance?.box ?? nodeStyle) === "text";
  return {
    className: plain ? (root ? "mm-plain mm-root" : "mm-plain") : undefined,
    variables: nodeVariables(
      preset,
      node.data.appearance,
      root,
      branch,
      plain ? { canvas } : undefined,
    ),
  };
}

export function edgeLook(
  edge: Edge,
  { preset, edgeShape }: Pick<MapLook, "preset" | "edgeShape">,
  branch: number | undefined,
) {
  const appearance = edge.data?.appearance as EdgeAppearance | undefined;
  const kind: "graph" | "tree" = edge.data?.kind === "graph" ? "graph" : "tree";
  return {
    kind,
    // With brackets, cross-links are firm too: right angles with rounded corners.
    type:
      appearance?.line === "wavy"
        ? "wavy"
        : edgeShape === "bracket"
          ? kind === "tree"
            ? "bracket"
            : "smoothstep"
          : edge.type,
    pathOptions: { borderRadius: 12, offset: 16 },
    className: kind === "graph" ? "graph-edge" : "tree-edge",
    style: edgeStyle(preset, appearance, kind, branch),
  };
}
