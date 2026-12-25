// Text being typed in a balloon only enters the map when it is confirmed. Until then it is kept
// here so the editor can include it in this device's draft: a reload, a crash or a phone closing
// the tab mid-sentence doesn't lose it.
import type { Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";

export const TYPING_EVENT = "mm-node-typing";

let typing: { id: string; label: string } | null = null;

/** The person typed in balloon `id`, or gave up on it (`null`). */
export function setTyping(next: { id: string; label: string } | null) {
  typing = next;
  window.dispatchEvent(new Event(TYPING_EVENT));
}

/** Text still being typed in `id`, once: whoever takes it is now in charge of it. */
export function takeTyping(id: string): string | null {
  if (typing?.id !== id) return null;
  const { label } = typing;
  typing = null;
  return label;
}

export function clearTyping() {
  typing = null;
}

/** `nodes` with the text being typed; the very same array when there is nothing to add. */
export function withTyping(nodes: Node<MindNodeData>[]): Node<MindNodeData>[] {
  const label = typing?.label.trim();
  const node = label ? nodes.find(({ id }) => id === typing?.id) : undefined;
  if (!label || !node || node.data.label === label) return nodes;
  return nodes.map((item) => (item === node ? { ...item, data: { ...item.data, label } } : item));
}
