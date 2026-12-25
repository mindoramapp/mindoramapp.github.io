import type { Edge, Node } from "reactflow";
import { describe, expect, it } from "vitest";
import { createMapFromOutline, templatePreview, type MindNodeData } from "@/store/maps";
import { buildMapSummary, MAX_SUMMARY } from "../script";
import { firstSentence, MAX_UTTERANCE, spoken, utterancesOf } from "../spokenText";

const owner = { id: "u1", email: "u1@example.com" };
const say = (map: { nodes: Node<MindNodeData>[]; edges: Edge[] }) =>
  buildMapSummary(map.nodes, map.edges).map((line) => line.text);
const node = (id: string, label: string, y = 0, data: Partial<MindNodeData> = {}, x = 100) =>
  ({ id, position: { x, y }, data: { label, kind: "text", ...data } }) as Node<MindNodeData>;
const root = (label: string, data: Partial<MindNodeData> = {}) =>
  node("r", label, 0, { isRoot: true, ...data }, 0);
const edge = (source: string, target: string, kind = "tree"): Edge => ({
  id: `${source}-${target}`,
  source,
  target,
  data: { kind },
});
const outline = (branches: number, ideas: number) =>
  createMapFromOutline(
    owner,
    [
      "Grande",
      ...Array.from({ length: branches }, (_, branch) =>
        [
          `  Ramo ${branch + 1}`,
          ...Array.from({ length: ideas }, (_, i) => `    Conceito ${i + 1} do ramo ${branch + 1}`),
        ].join("\n"),
      ),
    ].join("\n"),
  );

describe("resumo do mapa", () => {
  it("modelos prontos", () => {
    expect(say(templatePreview("study"))).toEqual([
      "Tema principal. O mapa tem 3 ramos: Conceitos fundamentais, Exemplos práticos e Revisão.",
      "Conceitos fundamentais: Definição e Características.",
      "Exemplos práticos: Exemplo 1.",
      "Revisão: Pontos-chave.",
    ]);
    expect(say(templatePreview("brainstorm"))).toEqual([
      "Brainstorm. O mapa tem 5 ramos: Contexto, Problema, Ideia principal, Oportunidades e Próximos passos.",
    ]);
    expect(say(templatePreview("project"))).toEqual([
      "Meu Projeto. O mapa tem 3 ramos: Planejamento, Execução e Entrega.",
      "Planejamento: Definir escopo e Levantar requisitos.",
      "Execução: Desenvolver e Revisar.",
      "Entrega: Publicar.",
    ]);
    expect(say(templatePreview("blank"))).toEqual(["Novo mapa."]);
  });

  it("subtópicos e a primeira frase das anotações", () => {
    const map = createMapFromOutline(
      owner,
      "Revolução Francesa\n  Causas\n    Crise\n      Dívidas\n      Gastos\n    Fome\n  Fases",
    );
    map.nodes.find((item) => item.data.label === "Causas")!.data.note =
      "O povo pagava impostos. Rever a aula 3.";
    expect(say(map)).toEqual([
      "Revolução Francesa. O mapa tem 2 ramos: Causas e Fases.",
      "Causas: Crise e Fome. Anotação: O povo pagava impostos.",
      "Crise: Dívidas e Gastos.",
    ]);
  });

  it("dois lados: a direita inteira de cima para baixo, depois a esquerda", () => {
    const nodes = [
      root("T", { layout: "both" }),
      node("a", "Direita 1", 0, {}, 300),
      node("b", "Direita 2", 100, {}, 300),
      node("c", "Esquerda 1", 10, {}, -300),
      node("d", "Esquerda 2", 90, {}, -300),
    ];
    const edges = ["c", "b", "d", "a"].map((id) => edge("r", id));
    expect(say({ nodes, edges })).toEqual([
      "T. O mapa tem 4 ramos: Direita 1, Direita 2, Esquerda 1 e Esquerda 2.",
    ]);
  });

  it.each(["right", "both", "down"] as const)("formato %s segue a ordem da tela", (layout) => {
    const map = createMapFromOutline(owner, "T\n  A\n  B\n  C\n  D", { layout });
    expect(say(map)).toEqual(["T. O mapa tem 4 ramos: A, B, C e D."]);
  });

  it("mapa vazio e sem ideia central", () => {
    expect(say({ nodes: [], edges: [] })).toEqual([]);
    expect(say({ nodes: [root("")], edges: [] })).toEqual([]);
    expect(say({ nodes: [node("a", "A"), node("b", "B", 1)], edges: [edge("a", "b")] })).toEqual([
      "A.",
      "B.",
    ]);
  });

  it("ciclos, vários pais, soltos, vazios, repetidos e ligações livres", () => {
    const nodes = [
      root("Raiz"),
      node("a", "A", 1),
      node("b", "B", 2),
      node("c", "C", 3),
      node("c2", "c", 4),
      node("n", "Novo nó", 5),
      node("s", "Solta", 6),
      node("x", "Volta", 7),
      node("y", "Meia-volta", 8),
    ];
    const edges = [
      edge("r", "a"),
      edge("r", "b"),
      edge("r", "n"),
      edge("a", "c"),
      edge("b", "c"),
      edge("a", "c2"),
      edge("s", "a", "graph"),
      edge("a", "r"),
      edge("x", "y"),
      edge("y", "x"),
      edge("b", "b"),
    ];
    expect(say({ nodes, edges })).toEqual([
      "Raiz. O mapa tem 2 ramos: A e B.",
      "A: C.",
      "Há 2 ideias soltas: Solta e Volta.",
      "Volta: Meia-volta.",
    ]);
  });

  it("checklist, código, link e ramo recolhido", () => {
    const nodes = [
      root("Projeto"),
      node("t", "Tarefas", 1, { collapsed: true }),
      node("t1", "Ler", 2, { kind: "checklist", checked: true }),
      node("t2", "Escrever", 3, { kind: "checklist" }),
      node("c", "const x = await fetch(url)", 4, { kind: "code" }),
      node("l", "Site da UFBA", 5, { kind: "link", url: "https://www.ufba.br/x?token=1" }),
    ];
    const edges = [
      edge("r", "t"),
      edge("t", "t1"),
      edge("t", "t2"),
      edge("r", "c"),
      edge("r", "l"),
    ];
    expect(say({ nodes, edges })).toEqual([
      "Projeto. O mapa tem 3 ramos: Tarefas, trecho de código e Site da UFBA.",
      "Tarefas: Ler e Escrever. Tarefas concluídas: 1 de 2.",
    ]);
  });

  it('só diz "e mais" quando sobram duas ideias ou mais', () => {
    expect(say(outline(1, 9)).join(" ")).toMatch(/ e Conceito 9 do ramo 1\.$/);
    expect(say(outline(1, 10)).join(" ")).toMatch(/ e mais 2 ideias\.$/);
  });

  it("mapa grande respeita o teto, reduz todos por igual e diz o que ficou fora", () => {
    const lines = say(outline(40, 24));
    expect(lines.join("").length).toBeLessThanOrEqual(MAX_SUMMARY + 80);
    expect(lines.at(-1)).toMatch(/^Outros \d+ ramos do mapa ficaram fora deste resumo\.$/);
    expect(lines.every((line) => line.length <= MAX_UTTERANCE)).toBe(true);
    expect(lines.filter((line) => /e mais 19 ideias/.test(line)).length).toBeGreaterThan(5);
  });

  it("avisa quando algo mais fundo, ou uma anotação, ficou de fora", () => {
    const more = "O mapa tem mais detalhes além deste resumo.";
    const deep = createMapFromOutline(owner, "T\n  A\n    B\n      C\n        D");
    expect(say(deep)).toEqual(["T.", "A: B.", "B: C.", more]);
    const noted = createMapFromOutline(owner, "T\n  A\n    B\n      C");
    expect(say(noted)).toEqual(["T.", "A: B.", "B: C."]);
    noted.nodes.find((item) => item.data.label === "C")!.data.note = "Detalhe.";
    expect(say(noted).at(-1)).toBe(more);

    // Too long with subtopics: they go, and that is said.
    const long = outline(11, 10);
    const last = long.nodes.at(-1)!;
    long.nodes.push(node("extra", "Detalhe", 9999));
    long.edges.push(edge(last.id, "extra"));
    expect(say(long).join(" ")).not.toContain("Detalhe");
    expect(say(long).at(-1)).toBe(more);
  });

  it("de uma anotação enorme, só a primeira frase da primeira linha útil", () => {
    const note = `\n---\nPrimeira frase. Outra.\n${"**coisa** ".repeat(8000)}`;
    const nodes = [root("T"), node("a", "A", 1, { note })];
    expect(say({ nodes, edges: [edge("r", "a")] })).toEqual(["T.", "A. Anotação: Primeira frase."]);
  });

  it("cada frase aponta para um balão do mapa, e o mapa não é alterado", () => {
    const map = outline(6, 5);
    const before = JSON.stringify(map);
    const ids = new Set(map.nodes.map((item) => item.id));
    expect(buildMapSummary(map.nodes, map.edges).every((line) => ids.has(line.nodeId))).toBe(true);
    expect(JSON.stringify(map)).toBe(before);
  });
});

describe("texto falado", () => {
  it.each([
    ["**Fotossíntese** ⭐", "Fotossíntese"],
    ["<b>oi</b><br>tudo&nbsp;bem", "oi tudo bem"],
    ["x<y e z>w", "x<y e z>w"],
    ["6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂", "6CO2 mais 6H2O, C6H12O6 mais 6O2"],
    ["E = mc²", "E igual a mc ao quadrado"],
    ["n >= 3", "n maior ou igual a 3"],
    ["séc. XIX, p. ex. Roma", "século XIX, por exemplo Roma"],
    ["27 a.C.", "27 antes de Cristo"],
    ["ver https://www.ufba.br/a?token=1.", "ver link para ufba.br"],
    ["1️⃣ Causas", "Causas"],
    ["🔥🔥", ""],
    ["- item", "item"],
  ])("%s", (raw, expected) => expect(spoken(raw)).toBe(expected));

  it("textos enormes viram uma ideia curta e frases que cabem numa fala", () => {
    expect(firstSentence(spoken("palavra ".repeat(5000))).length).toBeLessThanOrEqual(161);
    const parts = utterancesOf(`${"uma coisa, ".repeat(60)}fim.`);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every((part) => part.length <= MAX_UTTERANCE)).toBe(true);
  });
});
