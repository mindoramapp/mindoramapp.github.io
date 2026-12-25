// What there is to review now, map by map, for the start screen.
import type { MindMap } from "@/store/maps";
import { buildCards } from "./cards";
import { daysToExam, examDateOf, newCardsToday, statesUntilExam } from "./exam";
import { buildSession, summarize, type ReviewState } from "./scheduler";

export interface MapToReview {
  id: string;
  title: string;
  count: number;
  /** Days to the exam; null without one ahead. */
  examIn: number | null;
}

export interface ReviewToday {
  maps: MapToReview[];
  total: number;
  /** When the next card comes back, among the maps being studied. */
  nextDueAt: string | null;
}

/**
 * Only maps the learner is studying: with something already reviewed, or with an exam ahead. New
 * cards count only for the exam; without one, a map would ask for attention forever.
 * Nearest exam first, then the map with the most to review.
 */
export function reviewToday(
  maps: Pick<MindMap, "id" | "title" | "nodes" | "edges">[],
  statesByMap: Map<string, Map<string, ReviewState>>,
  now: Date,
): ReviewToday {
  const found: MapToReview[] = [];
  let nextDueAt: string | null = null;

  for (const map of maps) {
    const exam = examDateOf(map.nodes);
    const days = exam ? daysToExam(exam, now) : -1;
    const stored = statesByMap.get(map.id);
    if (!stored && days < 0) continue;

    const cards = buildCards(map.nodes, map.edges);
    const states = statesUntilExam(stored ?? new Map(), exam, now);
    const maxNew = newCardsToday(cards, states, exam, now) ?? 0;
    const count = buildSession(cards, states, now, { maxNew }).length;
    const next = summarize(cards, states, now).nextDueAt;
    if (next && (!nextDueAt || next < nextDueAt)) nextDueAt = next;
    if (count > 0)
      found.push({ id: map.id, title: map.title, count, examIn: days >= 0 ? days : null });
  }

  found.sort((a, b) => (a.examIn ?? Infinity) - (b.examIn ?? Infinity) || b.count - a.count || 0);
  return { maps: found, total: found.reduce((sum, map) => sum + map.count, 0), nextDueAt };
}
