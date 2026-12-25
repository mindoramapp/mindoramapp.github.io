// Marks the balloon being talked about. A layer over the canvas, not a change to the map's nodes:
// nothing to save or undo, and it stays out of exported images (they capture the viewport only).
import { useStore } from "reactflow";
import { Volume2 } from "lucide-react";

const MARGIN = 5;

export function SpokenBalloon({ nodeId }: { nodeId: string }) {
  const [x, y, zoom] = useStore((state) => state.transform);
  const node = useStore((state) => state.nodeInternals.get(nodeId));
  if (!node?.width || !node.height) return null;
  const position = node.positionAbsolute ?? node.position;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden>
      <div
        data-testid="spoken-balloon"
        className="absolute rounded-xl border-2 border-primary outline outline-2 outline-offset-1 outline-background"
        style={{
          left: x + position.x * zoom - MARGIN,
          top: y + position.y * zoom - MARGIN,
          width: node.width * zoom + MARGIN * 2,
          height: node.height * zoom + MARGIN * 2,
        }}
      >
        <span className="absolute -left-3 -top-3 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground shadow">
          <Volume2 size={13} />
        </span>
      </div>
    </div>
  );
}
