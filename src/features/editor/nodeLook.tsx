// How a topic looks, shared by the editor's node and the read-only one of the review on the map.
import { CheckSquare, Code2, Link as LinkIcon, Type } from "lucide-react";
import { Position } from "reactflow";
import type { NodeKind } from "@/store/maps";

export const KIND_ICON: Record<NodeKind, React.ReactNode> = {
  text: <Type size={12} />,
  checklist: <CheckSquare size={12} />,
  code: <Code2 size={12} />,
  link: <LinkIcon size={12} />,
};

export const HANDLE_DEFINITIONS = [
  { side: "top", position: Position.Top },
  { side: "right", position: Position.Right },
  { side: "bottom", position: Position.Bottom },
  { side: "left", position: Position.Left },
] as const;

export const NODE_STYLE: React.CSSProperties = {
  // Wide enough for a short phrase per line, narrow enough that long text wraps into a few
  // balanced lines instead of one endless line (text-only nodes get a bit more room).
  minWidth: "var(--mm-node-min-width, 140px)",
  maxWidth: "var(--mm-node-max-width, 260px)",
  background: "var(--mm-node-bg, var(--card))",
  color: "var(--mm-node-text, var(--card-foreground))",
  borderColor: "var(--mm-node-border-color, var(--node-border))",
  borderStyle: "var(--mm-node-border-style, solid)" as React.CSSProperties["borderStyle"],
  borderWidth: "var(--mm-node-border-width, 1px)",
  borderRadius: "var(--mm-node-radius, 0.75rem)",
  boxShadow: "var(--mm-node-shadow, var(--shadow-soft))",
};

export const ROOT_STYLE: React.CSSProperties = {
  ...NODE_STYLE,
  background: "var(--mm-root-bg, var(--gradient-hero))",
  color: "var(--mm-root-text, var(--primary-foreground))",
  borderColor: "transparent",
};
