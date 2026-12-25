// What "Ouvir resumo" says about a map: the whole of it, branch by branch, down to the last topic
// and note, as short sentences, each tied to the balloon it talks about. Rules only, always the
// same for the same map; it never states relations the map doesn't have ("por isso", "portanto").
import type { Edge, Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";
import { normalizeSearch } from "@/features/editor/branches";
import { closed, spokenPassage, utterancesOf } from "./spokenText";

type MapNode = Node<MindNodeData>;

export interface SummaryLine {
  nodeId: string;
  text: string;
}

/** The opening names the branches up to this many. */
const MAX_NAMED_BRANCHES = 7;
/** Ideas this short, without punctuation, flow as a list inside one sentence. */
const SHORT_IDEA = 60;

const LETTERS_PER_MINUTE = 720;

/** What a new balloon says until someone writes in it ("Novo nó" in older maps). */
const isPlaceholder = (label: string) => !label || label === "Nova ideia" || label === "Novo nó";

function labelText(data: MindNodeData): string {
  const label = (data.label ?? "").trim();
  if (isPlaceholder(label)) return "";
  if (data.kind === "code") return "trecho de código";
  const text = data.linkedMapId ? label.replace(/ - conectado$/, "") : label;
  return spokenPassage(text.replace(/\s+/g, " "));
}

/** The whole note, each line closed as a sentence. */
const noteText = (note: string | undefined) =>
  (note ?? "")
    .split(/[\r\n]+/)
    .map(spokenPassage)
    .filter(Boolean)
    .map(closed)
    .join(" ");

/** The map as a tree, in reading order. */
function readTree(nodes: MapNode[], edges: Edge[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const center = nodes.find((node) => node.data.isRoot);
  const childIds = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const edge of edges) {
    if (edge.data?.kind === "graph" || edge.source === edge.target || edge.target === center?.id)
      continue;
    // A topic with two parents is told once, under the first.
    if (!byId.has(edge.source) || !byId.has(edge.target) || hasParent.has(edge.target)) continue;
    hasParent.add(edge.target);
    const list = childIds.get(edge.source);
    if (list) list.push(edge.target);
    else childIds.set(edge.source, [edge.target]);
  }
  const root = center ?? nodes.find((node) => !hasParent.has(node.id)) ?? nodes[0];

  // The right side from top to bottom, then the left: sorting by height alone would jump from
  // side to side. An org chart grows downwards and has no sides.
  const isLeft = (node: MapNode) =>
    Number(root.data.layout !== "down" && node.position.x < root.position.x);
  const inReadingOrder = (a: string, b: string) => {
    const first = byId.get(a)!;
    const second = byId.get(b)!;
    return (
      isLeft(first) - isLeft(second) ||
      first.position.y - second.position.y ||
      first.position.x - second.position.x
    );
  };

  /** Where telling the tree starts; reaching one of these again would be going in circles. */
  const starts = new Set([root.id]);

  // Read once per topic, and only for the topics that need it.
  const remembered = <T>(read: (id: string) => T) => {
    const known = new Map<string, T>();
    return (id: string): T => {
      if (!known.has(id)) known.set(id, read(id));
      return known.get(id)!;
    };
  };
  const label = remembered((id) => labelText(byId.get(id)!.data));
  const note = remembered((id) => noteText(byId.get(id)!.data.note));
  const children = remembered((id) =>
    (childIds.get(id) ?? [])
      .filter((child) => !starts.has(child) && (label(child) || childIds.has(child) || note(child)))
      .sort(inReadingOrder),
  );

  // Topics not reachable from the center: loose ones, and one of each closed circle of topics.
  const reached = new Set<string>();
  const reach = (from: string) => {
    const pending = [from];
    while (pending.length) {
      const id = pending.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      pending.push(...(childIds.get(id) ?? []));
    }
  };
  reach(root.id);
  const loose = nodes
    .filter((node) => !hasParent.has(node.id) && node.id !== root.id)
    .map((node) => node.id)
    .sort(inReadingOrder);
  loose.forEach(reach);
  for (const node of nodes) {
    if (reached.has(node.id)) continue;
    loose.push(node.id);
    reach(node.id);
  }

  loose.forEach((id) => starts.add(id));

  return {
    root,
    label,
    children,
    note,
    data: (id: string) => byId.get(id)!.data,
    loose: loose.filter((id) => label(id) || children(id).length || note(id)),
  };
}

type Tree = ReturnType<typeof readTree>;

const flowsInList = (ideas: string[]) =>
  ideas.every((idea) => idea.length <= SHORT_IDEA && !/[,;:.!?…]/.test(idea));

/** "a, b e c.", or one sentence per idea when they are long. */
function listed(ideas: string[]): string {
  if (!flowsInList(ideas)) return ideas.map(closed).join(" ");
  return closed(ideas.length > 1 ? `${ideas.slice(0, -1).join(", ")} e ${ideas.at(-1)}` : ideas[0]);
}

/** Labels of topics without blanks, repeats, or an echo of the topic above them. */
function distinctIdeas(tree: Tree, ids: string[], above = ""): string[] {
  const seen = new Set([normalizeSearch(above)]);
  return ids.map(tree.label).filter((label) => {
    const key = normalizeSearch(label);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function topicLine(tree: Tree, id: string): SummaryLine {
  const children = tree.children(id);
  const ideas = distinctIdeas(tree, children, tree.label(id));
  const name = tree.label(id) || "Tópico sem título";
  const parts: string[] = [];
  if (ideas.length) {
    const inline = flowsInList(ideas) && !/[.!?…]$/.test(name);
    parts.push(inline ? `${name}:` : closed(name), listed(ideas));
  } else parts.push(closed(name));

  const tasks = children.filter((child) => tree.data(child).kind === "checklist");
  const done = tasks.filter((task) => tree.data(task).checked).length;
  if (done) parts.push(`Tarefas concluídas: ${done} de ${tasks.length}.`);
  const note = tree.note(id);
  if (note) parts.push(`Anotação: ${note}`);
  return { nodeId: id, text: parts.join(" ") };
}

export function buildMapSummary(nodes: MapNode[], edges: Edge[]): SummaryLine[] {
  if (!nodes.length) return [];
  const tree = readTree(nodes, edges);
  const { root } = tree;
  const branches = tree.children(root.id);
  const names = distinctIdeas(tree, branches, tree.label(root.id));
  const allNamed = names.length === branches.length && names.length <= MAX_NAMED_BRANCHES;

  const opening: string[] = [];
  if (tree.label(root.id)) opening.push(closed(tree.label(root.id)));
  if (tree.note(root.id)) opening.push(`Anotação: ${tree.note(root.id)}`);
  // A single branch needs no introduction: it comes right after.
  if (branches.length > 1)
    opening.push(
      allNamed
        ? `O mapa tem ${names.length} ramos${flowsInList(names) ? ":" : "."} ${listed(names)}`
        : `O mapa tem ${branches.length} ramos.`,
    );
  const lines: SummaryLine[] = opening.length ? [{ nodeId: root.id, text: opening.join(" ") }] : [];

  /** Tells a topic, then everything under it, one subtopic at a time. */
  const tell = (from: string, alreadyNamed: boolean) => {
    const pending = [{ id: from, named: alreadyNamed }];
    while (pending.length) {
      const { id, named } = pending.pop()!;
      const children = tree.children(id);
      const hasIdeas = distinctIdeas(tree, children, tree.label(id)).length > 0;
      // Already named in the list above it, with nothing of its own: isn't repeated.
      if (!named || hasIdeas || tree.note(id)) lines.push(topicLine(tree, id));
      pending.push(...children.map((child) => ({ id: child, named: true })).reverse());
    }
  };

  for (const id of branches) tell(id, allNamed && branches.length > 1);
  const looseIdeas = distinctIdeas(tree, tree.loose);
  if (looseIdeas.length) {
    const count =
      looseIdeas.length === 1 ? "Há uma ideia solta" : `Há ${looseIdeas.length} ideias soltas`;
    lines.push({ nodeId: tree.loose[0], text: `${count}: ${listed(looseIdeas)}` });
  }
  for (const id of tree.loose) tell(id, true);

  return lines.flatMap(({ nodeId, text }) =>
    utterancesOf(text).map((utterance) => ({ nodeId, text: utterance })),
  );
}

/** How long reading takes, in minutes, measured with Mindora's voice at normal speed. */
export const minutesOf = (lines: SummaryLine[], rate = 1) =>
  lines.reduce((sum, line) => sum + line.text.length, 0) / LETTERS_PER_MINUTE / rate;
