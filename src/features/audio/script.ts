// What "Ouvir resumo" says about a map: the subject, its branches and their main ideas, as short
// sentences, each tied to the balloon it talks about. Rules only, always the same for the same
// map; it never states relations the map doesn't have ("por isso", "portanto").
import type { Edge, Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";
import { normalizeSearch } from "@/features/editor/branches";
import { closed, firstSentence, spoken, utterancesOf } from "./spokenText";

type MapNode = Node<MindNodeData>;

export interface SummaryLine {
  nodeId: string;
  text: string;
}

/** About two minutes of speech. */
export const MAX_SUMMARY = 2000;
/** The opening names the branches up to this many. */
const MAX_NAMED_BRANCHES = 7;
/** Ideas this short, without punctuation, flow as a list inside one sentence. */
const SHORT_IDEA = 60;

interface Detail {
  /** Ideas said per topic before "e mais N ideias". */
  ideas: number;
  notes: boolean;
  subtopics: boolean;
}
/** When the summary is too long, the whole map gets the next level, never just the last branches. */
const DETAIL_LEVELS: Detail[] = [
  { ideas: 8, notes: true, subtopics: true },
  { ideas: 5, notes: true, subtopics: false },
  { ideas: 5, notes: false, subtopics: false },
];

/** What a new balloon says until someone writes in it ("Novo nó" in older maps). */
const isPlaceholder = (label: string) => !label || label === "Nova ideia" || label === "Novo nó";

function labelText(data: MindNodeData): string {
  const label = (data.label ?? "").trim();
  if (isPlaceholder(label)) return "";
  if (data.kind === "code") return "trecho de código";
  return firstSentence(spoken(data.linkedMapId ? label.replace(/ - conectado$/, "") : label));
}

/** First sentence of the note's first readable line; stops there, notes can be very long. */
function noteText(note: string | undefined): string {
  for (const [line] of (note ?? "").matchAll(/[^\r\n]+/g)) {
    const text = spoken(line);
    if (text) return firstSentence(text);
  }
  return "";
}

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
      .filter((child) => !starts.has(child) && (label(child) || childIds.has(child)))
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
    ids: nodes.map((node) => node.id),
    data: (id: string) => byId.get(id)!.data,
    loose: loose.filter((id) => label(id) || children(id).length),
  };
}

type Tree = ReturnType<typeof readTree>;

const flowsInList = (ideas: string[]) =>
  ideas.every((idea) => idea.length <= SHORT_IDEA && !/[,;:.!?…]/.test(idea));

/** "a, b e c.", or one sentence per idea when they are long. */
function listed(ideas: string[], max: number): string {
  // "e mais 1 ideia" would take as long as saying it.
  const left = ideas.length - max >= 2 ? ideas.length - max : 0;
  const said = left ? ideas.slice(0, max) : ideas;
  const more = left ? [`mais ${left} ideias`] : [];
  if (flowsInList(said)) {
    const all = [...said, ...more];
    return closed(all.length > 1 ? `${all.slice(0, -1).join(", ")} e ${all.at(-1)}` : all[0]);
  }
  return [...said.map(closed), ...more.map((text) => `E ${text}.`)].join(" ");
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

function topicLine(tree: Tree, id: string, detail: Detail): SummaryLine {
  const children = tree.children(id);
  const ideas = distinctIdeas(tree, children, tree.label(id));
  const name = tree.label(id) || "Tópico sem título";
  const parts: string[] = [];
  if (ideas.length) {
    const inline = flowsInList(ideas.slice(0, detail.ideas)) && !/[.!?…]$/.test(name);
    parts.push(inline ? `${name}:` : closed(name), listed(ideas, detail.ideas));
  } else parts.push(closed(name));

  const tasks = children.filter((child) => tree.data(child).kind === "checklist");
  const done = tasks.filter((task) => tree.data(task).checked).length;
  if (done) parts.push(`Tarefas concluídas: ${done} de ${tasks.length}.`);
  const note = detail.notes && tree.note(id);
  if (note) parts.push(`Anotação: ${closed(note)}`);
  return { nodeId: id, text: parts.join(" ") };
}

function compose(tree: Tree, detail: Detail) {
  const { root } = tree;
  const branches = tree.children(root.id);
  const names = distinctIdeas(tree, branches, tree.label(root.id));
  const allNamed = names.length === branches.length && names.length <= MAX_NAMED_BRANCHES;

  const opening: string[] = [];
  if (tree.label(root.id)) opening.push(closed(tree.label(root.id)));
  const rootNote = detail.notes && tree.note(root.id);
  if (rootNote) opening.push(`Anotação: ${closed(rootNote)}`);
  // A single branch needs no introduction: it comes right after.
  if (branches.length > 1)
    opening.push(
      allNamed
        ? `O mapa tem ${names.length} ramos${flowsInList(names) ? ":" : "."} ${listed(names, names.length)}`
        : `O mapa tem ${branches.length} ramos.`,
    );
  const intro: SummaryLine[] = opening.length ? [{ nodeId: root.id, text: opening.join(" ") }] : [];

  const hasIdeas = (id: string) =>
    distinctIdeas(tree, tree.children(id), tree.label(id)).length > 0;
  const hasMore = (id: string) => hasIdeas(id) || Boolean(detail.notes && tree.note(id));
  const branchLines = (id: string, alreadyNamed: boolean) => [
    // A branch the opening already named, with nothing under it, isn't repeated.
    ...(!alreadyNamed || hasMore(id) ? [topicLine(tree, id, detail)] : []),
    ...(detail.subtopics
      ? tree
          .children(id)
          .filter(hasMore)
          .map((child) => topicLine(tree, child, detail))
      : []),
  ];

  const blocks = branches.map((id) => branchLines(id, allNamed && branches.length > 1));
  const looseIdeas = distinctIdeas(tree, tree.loose);
  if (looseIdeas.length) {
    const count =
      looseIdeas.length === 1 ? "Há uma ideia solta" : `Há ${looseIdeas.length} ideias soltas`;
    blocks.push([
      { nodeId: tree.loose[0], text: `${count}: ${listed(looseIdeas, detail.ideas)}` },
      ...tree.loose.flatMap((id) => branchLines(id, true)),
    ]);
  }
  // Whether something in the map goes unsaid at this level of detail: deeper topics, or notes.
  const told = new Set([root.id, ...blocks.flat().map((line) => line.nodeId)]);
  const leavesOut = () =>
    tree.ids.some((id) =>
      told.has(id) ? !detail.notes && tree.note(id) : hasIdeas(id) || tree.note(id),
    );
  return { intro, blocks: blocks.filter((block) => block.length), leavesOut };
}

const lengthOf = (lines: SummaryLine[]) => lines.reduce((sum, line) => sum + line.text.length, 0);

export function buildMapSummary(nodes: MapNode[], edges: Edge[]): SummaryLine[] {
  if (!nodes.length) return [];
  const tree = readTree(nodes, edges);

  let summary = compose(tree, DETAIL_LEVELS[0]);
  for (const detail of DETAIL_LEVELS.slice(1)) {
    if (lengthOf([...summary.intro, ...summary.blocks.flat()]) <= MAX_SUMMARY) break;
    summary = compose(tree, detail);
  }

  const lines = [...summary.intro];
  let included = 0;
  for (const block of summary.blocks) {
    if (lengthOf(lines) + lengthOf(block) > MAX_SUMMARY) break;
    lines.push(...block);
    included += 1;
  }
  const left = summary.blocks.length - included;
  if (left)
    lines.push({
      nodeId: tree.root.id,
      text:
        left === 1
          ? "Um ramo do mapa ficou fora deste resumo."
          : `Outros ${left} ramos do mapa ficaram fora deste resumo.`,
    });
  else if (summary.leavesOut())
    lines.push({ nodeId: tree.root.id, text: "O mapa tem mais detalhes além deste resumo." });
  return lines.flatMap(({ nodeId, text }) =>
    utterancesOf(text).map((utterance) => ({ nodeId, text: utterance })),
  );
}
