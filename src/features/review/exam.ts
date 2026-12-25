// The day of the exam, kept on the map's central idea. It never changes what is stored about each
// card: it only brings forward, when reading, what would come back too late. Removing the date (or
// letting it pass) returns every card to its own pace.
import type { ReviewCard } from "./cards";
import type { ReviewState } from "./scheduler";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Every card comes back once in the last days before the exam, spread over this many days. */
const FINAL_DAYS = 3;
/** New cards a day, at least: a distant exam is no reason to start slowly. */
const MIN_NEW_PER_DAY = 5;
const MAX_YEARS_AHEAD = 5;

const parseDay = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const isExamDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [, month, day] = value.split("-").map(Number);
  const date = parseDay(value);
  return date.getMonth() === month - 1 && date.getDate() === day;
};

/** "2026-12-25", in the learner's own time zone. */
export const dayKey = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

export const examDateOf = (nodes: { data: { isRoot?: boolean; examDate?: unknown } }[]) => {
  const value = nodes.find((node) => node.data.isRoot)?.data.examDate;
  return isExamDate(value) ? value : null;
};

/** Calendar days from today to the exam: 0 today, 1 tomorrow, negative once it has passed. */
export function daysToExam(exam: string, now: Date): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDay(exam).getTime() - today.getTime()) / DAY_MS);
}

/** Whether a date typed by the learner can be an exam: from today to a few years ahead. */
export const canBeExam = (value: string, now: Date) => {
  if (!isExamDate(value)) return false;
  const days = daysToExam(value, now);
  return days >= 0 && days <= MAX_YEARS_AHEAD * 366;
};

/** The same card always falls on the same one of the final days. */
function finalReview(nodeId: string, exam: string): Date {
  let hash = 0;
  for (const char of nodeId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const day = parseDay(exam);
  day.setDate(day.getDate() - 1 - (hash % FINAL_DAYS));
  day.setHours(5);
  return day;
}

/** The states as they count until the exam: nothing waits for longer than its final review. */
export function statesUntilExam(
  states: Map<string, ReviewState>,
  exam: string | null,
  now: Date,
): Map<string, ReviewState> {
  if (!exam || daysToExam(exam, now) < 0) return states;
  return new Map(
    [...states].map(([nodeId, state]) => {
      const final = finalReview(nodeId, exam);
      const reviewed = state.lastReviewedAt ? new Date(state.lastReviewedAt).getTime() : 0;
      if (new Date(state.dueAt) <= final || reviewed >= final.getTime()) return [nodeId, state];
      return [nodeId, { ...state, dueAt: final.toISOString() }];
    }),
  );
}

/**
 * How many never-seen cards to study today so that all of them are seen in the first part of the
 * time left, leaving the rest for them to come back. Undefined without an exam ahead.
 */
export function newCardsToday(
  cards: ReviewCard[],
  states: Map<string, ReviewState>,
  exam: string | null,
  now: Date,
): number | undefined {
  const days = exam ? daysToExam(exam, now) : -1;
  if (days < 0) return undefined;
  const today = dayKey(now);
  let unseen = 0;
  let startedToday = 0;
  for (const card of cards) {
    const state = states.get(card.nodeId);
    if (!state) unseen += 1;
    else if (
      state.reps <= 1 &&
      state.lapses === 0 &&
      state.lastReviewedAt &&
      dayKey(new Date(state.lastReviewedAt)) === today
    )
      startedToday += 1;
  }
  const learningDays = Math.max(1, Math.ceil((days - 1) * 0.7));
  const perDay = Math.max(MIN_NEW_PER_DAY, Math.ceil((unseen + startedToday) / learningDays));
  return Math.min(unseen, Math.max(0, perDay - startedToday));
}

export const examLabel = (days: number) =>
  days === 0 ? "A prova é hoje" : days === 1 ? "A prova é amanhã" : `Prova em ${days} dias`;
