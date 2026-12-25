// How each map was last seen on this device: as a tree, which arranges itself, or free.
import type { MindMap } from "@/store/maps";

export type MapView = "tree" | "graph";

const keyOf = (mapId: string) => `mindora-view-${mapId}`;

export function rememberView(mapId: string, view: MapView) {
  try {
    localStorage.setItem(keyOf(mapId), view);
  } catch {
    // Without storage the map just opens in its default view.
  }
}

/** The view a map opens in. A map that is only its central idea starts tidy, as a tree. */
export function viewToOpen(map: Pick<MindMap, "id" | "mode" | "nodes">): MapView {
  try {
    const saved = localStorage.getItem(keyOf(map.id));
    if (saved === "tree" || saved === "graph") return saved;
  } catch {
    // Same as nothing saved.
  }
  return map.mode === "study" || map.nodes.length <= 1 ? "tree" : "graph";
}
