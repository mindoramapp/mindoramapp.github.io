// Which topics stay covered on the map while it is being reviewed.
import type { Edge } from "reactflow";
import type { ReviewCard } from "./cards";

/**
 * Covers what the learner is trying to recall now, what comes later in the session and everything
 * under those topics (a visible sub-topic would give its parent away). A card that came back to the
 * end of the queue stays open until its turn. The question itself and the way to it are never covered.
 */
export function coveredTopics(
  queue: ReviewCard[],
  index: number,
  seen: ReadonlySet<string>,
  edges: Edge[],
): Set<string> {
  const covered = new Set<string>();
  const current = queue[index];
  if (!current) return covered;

  const children = new Map<string, string[]>();
  const parent = new Map<string, string>();
  for (const { source, target, data } of edges) {
    if (data?.kind === "graph") continue;
    children.set(source, [...(children.get(source) ?? []), target]);
    if (!parent.has(target)) parent.set(target, source);
  }

  const asked = new Set(queue.slice(0, index + 1).map((card) => card.nodeId));
  const pending = current.answerIds.filter((id) => !seen.has(id));
  for (const card of queue.slice(index + 1))
    if (!asked.has(card.nodeId)) pending.push(...card.answerIds);

  while (pending.length > 0) {
    const id = pending.pop()!;
    if (covered.has(id)) continue;
    covered.add(id);
    pending.push(...(children.get(id) ?? []));
  }

  const way = new Set<string>();
  for (let id: string | undefined = current.nodeId; id && !way.has(id); id = parent.get(id)) {
    way.add(id);
    covered.delete(id);
  }
  return covered;
}
