import { describe, expect, it } from "vitest";
import type { Edge, Node } from "reactflow";
import type { MindNodeData } from "@/store/maps";
import type { ReviewCard } from "../cards";
import { coveredTopics } from "../coveredTopics";
import {
  canBeExam,
  dayKey,
  daysToExam,
  examDateOf,
  isExamDate,
  newCardsToday,
  statesUntilExam,
} from "../exam";
import { isDue, type ReviewState } from "../scheduler";
import { reviewToday } from "../today";

const NOW = new Date(2026, 11, 25, 15);
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString();
const state = (dueAt: string, lastReviewedAt = at(20)): ReviewState => ({
  ease: 2.5,
  intervalDays: 30,
  reps: 4,
  lapses: 0,
  dueAt,
  lastGrade: "good",
  lastReviewedAt,
});
const card = (nodeId: string, ...answerIds: string[]): ReviewCard => ({
  nodeId,
  prompt: nodeId,
  path: [],
  answers: answerIds,
  answerIds,
});
const node = (id: string, data: Partial<MindNodeData> = {}): Node<MindNodeData> => ({
  id,
  position: { x: 0, y: 0 },
  data: { label: id, ...data },
});
const edge = (source: string, target: string, kind = "tree"): Edge => ({
  id: `${source}-${target}`,
  source,
  target,
  data: { kind },
});

describe("data da prova", () => {
  it("aceita só dias que existem, de hoje em diante", () => {
    expect(isExamDate("2026-02-30")).toBe(false);
    expect(isExamDate("25/12/2026")).toBe(false);
    expect(canBeExam("2026-12-24", NOW)).toBe(false);
    expect(canBeExam("2026-12-25", NOW)).toBe(true);
    expect(canBeExam("9999-01-01", NOW)).toBe(false);
    expect(examDateOf([node("r", { isRoot: true, examDate: "2027-01-10" })])).toBe("2027-01-10");
    expect(examDateOf([node("a", { examDate: "2027-01-10" })])).toBeNull();
    expect(daysToExam("2027-01-01", NOW)).toBe(7);
  });

  it("traz para os últimos três dias o que só voltaria depois da prova", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const late = new Map(ids.map((id) => [id, state(at(25 + 60))]));
    const until = statesUntilExam(late, "2027-01-10", NOW);
    for (const id of ids) {
      const day = dayKey(new Date(until.get(id)!.dueAt));
      expect(["2027-01-07", "2027-01-08", "2027-01-09"]).toContain(day);
      expect(until.get(id)!.intervalDays).toBe(30);
    }
    expect(new Set([...until.values()].map((s) => s.dueAt)).size).toBeGreaterThan(1);
  });

  it("não mexe no que volta antes, no que já teve a revisão final, nem depois da prova", () => {
    const early = new Map([["a", state(at(27))]]);
    expect(statesUntilExam(early, "2027-01-10", NOW).get("a")).toEqual(early.get("a"));
    // Exam tomorrow, reviewed a moment ago: it doesn't come back in a loop.
    const fresh = new Map([["a", state(at(60), NOW.toISOString())]]);
    expect(isDue(statesUntilExam(fresh, "2026-12-26", NOW).get("a"), NOW)).toBe(false);
    // Exam tomorrow, not seen lately: now.
    const old = new Map([["a", state(at(60))]]);
    expect(isDue(statesUntilExam(old, "2026-12-26", NOW).get("a"), NOW)).toBe(true);
    expect(statesUntilExam(old, "2026-12-20", NOW)).toBe(old);
    expect(statesUntilExam(old, null, NOW)).toBe(old);
  });

  it("divide os cartões novos pelos dias que restam", () => {
    const cards = Array.from({ length: 60 }, (_, i) => card(`n${i}`, `n${i}x`));
    expect(newCardsToday(cards, new Map(), null, NOW)).toBeUndefined();
    expect(newCardsToday(cards, new Map(), "2026-12-26", NOW)).toBe(60);
    // 11 days: learns in the first 7, so 9 a day.
    expect(newCardsToday(cards, new Map(), "2027-01-05", NOW)).toBe(9);
    const started = new Map(
      cards.slice(0, 9).map((c) => [c.nodeId, { ...state(at(26), NOW.toISOString()), reps: 1 }]),
    );
    expect(newCardsToday(cards, started, "2027-01-05", NOW)).toBe(0);
    // Far away, still at least five a day, and never more than there is.
    expect(newCardsToday(cards, new Map(), "2027-12-01", NOW)).toBe(5);
    expect(newCardsToday(cards.slice(0, 2), new Map(), "2027-12-01", NOW)).toBe(2);
  });
});

describe("para revisar hoje", () => {
  const map = (id: string, examDate?: string) => ({
    id,
    title: id,
    nodes: [node("r", { isRoot: true, examDate }), node("a"), node("b")],
    edges: [edge("r", "a"), edge("a", "b")],
  });

  it("junta o que venceu em cada mapa em estudo, a prova mais próxima primeiro", () => {
    const states = new Map([
      [
        "biologia",
        new Map([
          ["r", state(at(24))],
          ["a", state(at(23))],
          ["apagado", state(at(1))],
        ]),
      ],
      [
        "química",
        new Map([
          ["r", state(at(24))],
          ["a", state(at(28))],
        ]),
      ],
      [
        "em dia",
        new Map([
          ["r", state(at(27))],
          ["a", state(at(29))],
        ]),
      ],
    ]);
    const today = reviewToday(
      [map("biologia"), map("química", "2027-01-20"), map("em dia"), map("nunca revisado")],
      states,
      NOW,
    );
    expect(today.maps).toEqual([
      { id: "química", title: "química", count: 1, examIn: 26 },
      { id: "biologia", title: "biologia", count: 2, examIn: null },
    ]);
    expect(today.total).toBe(3);
    expect(today.nextDueAt).toBe(at(27));
  });

  it("um mapa com prova marcada entra mesmo sem nada revisado", () => {
    expect(reviewToday([map("história", "2026-12-30")], new Map(), NOW).maps).toEqual([
      { id: "história", title: "história", count: 2, examIn: 5 },
    ]);
    expect(reviewToday([map("história", "2026-12-20")], new Map(), NOW).maps).toEqual([]);
  });
});

describe("ideias cobertas no mapa", () => {
  // r ─ a ─ a1, a2      r ─ b ─ b1
  const edges = [
    edge("r", "a"),
    edge("r", "b"),
    edge("a", "a1"),
    edge("a", "a2"),
    edge("b", "b1"),
    edge("b1", "r", "graph"),
  ];
  const r = card("r", "a", "b");
  const a = card("a", "a1", "a2");
  const b = card("b", "b1");
  const covered = (queue: ReviewCard[], index: number, seen: string[] = []) =>
    [...coveredTopics(queue, index, new Set(seen), edges)].sort();

  it("cobre as respostas, o que vem depois e tudo o que está abaixo", () => {
    expect(covered([r, a, b], 0)).toEqual(["a", "a1", "a2", "b", "b1"]);
    expect(covered([r], 0)).toEqual(["a", "a1", "a2", "b", "b1"]);
    expect(covered([r, a, b], 0, ["a"])).toEqual(["a1", "a2", "b", "b1"]);
    expect(covered([r, a, b], 1)).toEqual(["a1", "a2", "b1"]);
    expect(covered([a], 0, ["a1", "a2"])).toEqual([]);
  });

  it("um cartão que voltou para o fim só se cobre na vez dele", () => {
    const queue = [r, a, b, r];
    expect(covered(queue, 1)).toEqual(["a1", "a2", "b1"]);
    expect(covered(queue, 3)).toEqual(["a", "a1", "a2", "b", "b1"]);
  });

  it("nunca cobre a pergunta nem o caminho até ela", () => {
    expect(covered([a, r], 0)).toEqual(["a1", "a2", "b", "b1"]);
  });
});
