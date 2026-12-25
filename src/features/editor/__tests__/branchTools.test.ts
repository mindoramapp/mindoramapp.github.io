import { describe, expect, it } from "vitest";
import type { Edge, Node } from "reactflow";
import type { MindMap, MindNodeData } from "@/store/maps";
import { layoutTree } from "@/lib/layout";
import { directionOfKey, neighborTopic, type Direction } from "../arrowKeys";
import {
  branchOf,
  branchToText,
  cloneBranch,
  copyBehindText,
  packBranch,
  rememberCopy,
  slideClear,
  unpackBranch,
} from "../branchCopy";
import {
  childIds,
  indentTopic,
  insertEdge,
  outdentTopic,
  outlineRows,
  shiftTopic,
} from "../outline";

const node = (id: string, data: Partial<MindNodeData> = {}): Node<MindNodeData> => ({
  id,
  position: { x: 0, y: 0 },
  width: 100,
  height: 40,
  data: { label: id, ...data },
});
const line = (source: string, target: string, treeSide = "right"): Edge => ({
  id: `${source}-${target}`,
  source,
  target,
  data: { kind: "tree", treeSide },
});
// r ─ a ─ a1, a2, a3
//   ─ b ─ b1
//   ─ c
const nodes = [
  node("r", { isRoot: true, mapTheme: "default", examDate: "2027-01-01" }),
  ...["a", "b", "c", "a1", "a2", "a3", "b1"].map((id) => node(id)),
];
const edges = [
  line("r", "a"),
  line("r", "b"),
  line("r", "c"),
  line("a", "a1"),
  line("a", "a2"),
  line("a", "a3"),
  line("b", "b1"),
];
const list = (e: Edge[], n = nodes) =>
  outlineRows(n, e)
    .map((row) => "-".repeat(row.depth) + row.id)
    .join(" ");

describe("setas", () => {
  const go = (map: { nodes: Node[]; edges: Edge[] }, from: string, ...ways: Direction[]) =>
    ways.reduce<string | null>(
      (id, way) => id && neighborTopic(id, way, map.nodes, map.edges),
      from,
    );

  it("anda pelo ramo e pelos vizinhos", () => {
    const tree = layoutTree(nodes, edges);
    expect(go(tree, "r", "right")).toBe("a");
    expect(go(tree, "a", "right")).toBe("a2");
    expect(go(tree, "a1", "left")).toBe("a");
    expect(go(tree, "a3", "left")).toBe("a");
    expect(go(tree, "a1", "down", "down")).toBe("a3");
    // Past the last sibling, the next branch.
    expect(go(tree, "a3", "down")).toBe("b1");
    expect(go(tree, "b1", "up")).toBe("a3");
    expect(go(tree, "c", "left")).toBe("r");
    expect(go(tree, "a1", "up")).toBeNull();
    expect(go(tree, "r", "left")).toBeNull();
  });

  it("vale para ramos dos dois lados e para baixo", () => {
    const both = layoutTree(nodes, [line("r", "a", "left"), line("r", "b")]);
    expect(go(both, "r", "left")).toBe("a");
    expect(go(both, "a", "right")).toBe("r");
    const down = layoutTree(
      nodes.slice(0, 4),
      ["a", "b", "c"].map((id) => line("r", id, "bottom")),
      "vertical",
    );
    expect(go(down, "r", "down")).toBe("b");
    expect(go(down, "a", "right")).toBe("b");
    expect(go(down, "c", "up")).toBe("r");
  });

  it("só reconhece as quatro setas", () => {
    expect(directionOfKey("ArrowUp")).toBe("up");
    expect(directionOfKey("a")).toBeNull();
  });
});

describe("lista", () => {
  it("mostra os ramos na ordem, sem o que está recolhido, e tópicos soltos no fim", () => {
    expect(list(edges)).toBe("r -a --a1 --a2 --a3 -b --b1 -c");
    const folded = nodes.map((n) => (n.id === "a" ? node("a", { collapsed: true }) : n));
    expect(list(edges, [node("solto"), ...folded])).toBe("r -a -b --b1 -c solto");
    expect(outlineRows(nodes, edges, "b").map((row) => row.id)).toEqual(["b", "b1"]);
    expect(list([...edges, line("a1", "r")])).toContain("r -a --a1");
  });

  it("avança, volta e troca de lugar levando o ramo junto", () => {
    expect(list(indentTopic(edges, "b")!)).toBe("r -a --a1 --a2 --a3 --b ---b1 -c");
    expect(indentTopic(edges, "a")).toBeNull();
    expect(indentTopic(edges, "r")).toBeNull();
    expect(list(outdentTopic(edges, "a2")!)).toBe("r -a --a1 --a3 -a2 -b --b1 -c");
    expect(outdentTopic(edges, "a")).toBeNull();
    expect(list(shiftTopic(edges, "a", 1)!)).toBe("r -b --b1 -a --a1 --a2 --a3 -c");
    expect(shiftTopic(edges, "c", 1)).toBeNull();
    expect(list(outdentTopic(indentTopic(edges, "b")!, "b")!)).toBe(list(edges));
  });

  it("vira o ramo para o lado do novo pai", () => {
    const sides = [line("r", "a", "left"), line("r", "b"), line("b", "b1")];
    const next = indentTopic(sides, "b")!;
    expect(next.find((edge) => edge.target === "b1")?.data.treeSide).toBe("left");
    expect(next.find((edge) => edge.target === "b1")?.sourceHandle).toBe("source-left");
  });

  it("põe uma linha nova logo depois de outra, ou no começo", () => {
    expect(childIds(insertEdge(edges, line("r", "novo"), "a"), "r")).toEqual([
      "a",
      "novo",
      "b",
      "c",
    ]);
    expect(childIds(insertEdge(edges, line("a", "novo"), null), "a")[0]).toBe("novo");
    expect(childIds(insertEdge(edges, line("c", "novo"), null), "c")).toEqual(["novo"]);
  });
});

describe("copiar ramo", () => {
  const map = { id: "m", title: "M", mode: "study", viewport: { x: 0, y: 0, zoom: 1 } } as MindMap;

  it("leva o ramo inteiro, com ids novos", () => {
    const withLink = [...edges, { ...line("a1", "a3"), id: "x", data: { kind: "graph" } }];
    const copy = cloneBranch(branchOf("a", nodes, withLink)!);
    expect(copy.nodes.map((n) => n.data.label)).toEqual(["a", "a1", "a2", "a3"]);
    expect(copy.edges).toHaveLength(4);
    const old = new Set(nodes.map((n) => n.id));
    expect(copy.nodes.some((n) => old.has(n.id))).toBe(false);
    expect(branchOf("sumiu", nodes, edges)).toBeNull();
  });

  it("a ideia central copiada vira um tópico comum", () => {
    expect(branchOf("r", nodes, edges)!.nodes[0].data).toEqual({ label: "r" });
  });

  it("vai e volta pela área de transferência, limpando o que não é do Mindora", () => {
    const branch = branchOf("a", nodes, edges)!;
    const back = unpackBranch(packBranch(map, branch))!;
    expect(branchToText(back)).toBe("a\n\ta1\n\ta2\n\ta3");
    expect(unpackBranch("<html>")).toBeNull();
    expect(unpackBranch('{"format":"outro"}')).toBeNull();
    const hostile = JSON.parse(packBranch(map, branch));
    hostile.nodes[0].data.url = "javascript:alert(1)";
    hostile.nodes[0].data.image = "https://rastreador.test/x.png";
    const clean = unpackBranch(JSON.stringify(hostile))!.nodes[0].data;
    expect(clean.url ?? "").toBe("");
    expect(clean.image).toBeUndefined();
  });

  it("reconhece o próprio texto copiado", () => {
    rememberCopy("a\n\ta1", "pacote");
    expect(copyBehindText("a\r\n\ta1\n")).toBe("pacote");
    expect(copyBehindText("outra coisa")).toBeNull();
  });

  it("a cópia não cai em cima de ninguém", () => {
    const placed = slideClear([node("x")], [node("y")], "horizontal")[0].position;
    expect(placed.x).toBe(0);
    expect(placed.y).toBeGreaterThanOrEqual(52);
  });
});
