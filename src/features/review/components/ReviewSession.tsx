// Review session: shows each branch, lets the learner try to recall its sub-topics, reveals them
// and records how well they remembered. Two ways to see the same session: on the map itself, with
// the answers covered, or as cards. Keyboard: Espaço/Enter revela, 1/2/3 avaliam.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  GraduationCap,
  Layers,
  Network,
  RotateCcw,
  StickyNote,
} from "lucide-react";
import { reportActionError } from "@/lib/feedback";
import type { MindMap } from "@/store/maps";
import { saveExamDate, saveReviewState } from "../api";
import { buildCards, type ReviewCard } from "../cards";
import { daysToExam, examDateOf, newCardsToday, statesUntilExam } from "../exam";
import { formatDue, formatInterval } from "../format";
import { buildSession, schedule, summarize, type Grade, type ReviewState } from "../scheduler";
import { ExamDate } from "./ExamDate";

// The map drawing is heavy: only who reviews on the map downloads it.
const MapReview = lazy(() => import("./MapReview"));

type View = "map" | "cards";
const VIEW_KEY = "mindora-review-view";
const VIEWS: { id: View; label: string; hint: string; icon: React.ReactNode }[] = [
  {
    id: "map",
    label: "No mapa",
    hint: "Seu mapa com as respostas cobertas",
    icon: <Network size={18} />,
  },
  { id: "cards", label: "Em cartões", hint: "Um tópico por vez", icon: <Layers size={18} /> },
];
const readView = (): View => {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "map";
  } catch {
    return "map";
  }
};
const NOTHING_SEEN: ReadonlySet<string> = new Set();
const onControl = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest("button, a, input"));

interface Props {
  map: MindMap;
  userId: string;
  initialStates: Map<string, ReviewState>;
}

const GRADES: { grade: Grade; key: string; label: string; className: string }[] = [
  {
    grade: "again",
    key: "1",
    label: "Não lembrei",
    className: "border-destructive/40 text-destructive hover:bg-destructive/10",
  },
  {
    grade: "hard",
    key: "2",
    label: "Com dificuldade",
    className: "border-border text-foreground hover:bg-muted",
  },
  {
    grade: "good",
    key: "3",
    label: "Lembrei",
    className: "border-primary/40 text-primary hover:bg-primary/10",
  },
];

type Phase = "intro" | "reviewing" | "done";

export function ReviewSession({ map, userId, initialStates }: Props) {
  // The newest copy of the map: saving the exam day gives it a new version.
  const latest = useRef(map);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const [exam, setExam] = useState(() => examDateOf(map.nodes));
  const [view, setView] = useState<View>(readView);
  const cards = useMemo(() => buildCards(map.nodes, map.edges), [map.nodes, map.edges]);
  const [states, setStates] = useState(initialStates);
  const [phase, setPhase] = useState<Phase>("intro");
  const [queue, setQueue] = useState<ReviewCard[]>([]);
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState(NOTHING_SEEN);
  const [requeued, setRequeued] = useState<Set<string>>(new Set());
  const [tally, setTally] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0 });

  const now = new Date();
  const planned = statesUntilExam(states, exam, now);
  const summary = summarize(cards, planned, now);
  const pending = buildSession(cards, planned, now, {
    maxNew: newCardsToday(cards, planned, exam, now),
  });
  const examAhead = exam !== null && daysToExam(exam, now) >= 0;
  const current = queue[index];
  const revealed = Boolean(current?.answerIds.every((id) => seen.has(id)));
  const left = current ? current.answerIds.filter((id) => !seen.has(id)) : [];

  const reveal = useCallback(
    (ids: string[]) => setSeen((previous) => new Set([...previous, ...ids])),
    [],
  );

  const chooseView = (next: View) => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Private browsing: the choice holds for this visit.
    }
  };

  const chooseExam = (next: string | null) => {
    const before = exam;
    setExam(next);
    saving.current = saving.current.then(async () => {
      try {
        const owner = { id: map.ownerId, email: map.ownerEmail };
        latest.current = await saveExamDate(latest.current, owner, next);
      } catch (error) {
        setExam(before);
        reportActionError(error, "Não foi possível guardar a data da prova agora.");
      }
    });
  };

  const start = useCallback(
    (which: "pending" | "ahead" | "all" = "pending") => {
      const at = new Date();
      const now = statesUntilExam(states, exam, at);
      const session = buildSession(cards, now, at, {
        everything: which === "all",
        maxNew: which === "pending" ? newCardsToday(cards, now, exam, at) : undefined,
      });
      if (session.length === 0) return;
      // On the map a topic is only asked about after it was uncovered: general ones first.
      const order = new Map(cards.map((card, position) => [card.nodeId, position]));
      if (view === "map") session.sort((a, b) => order.get(a.nodeId)! - order.get(b.nodeId)!);
      setQueue(session);
      setIndex(0);
      setSeen(NOTHING_SEEN);
      setRequeued(new Set());
      setTally({ again: 0, hard: 0, good: 0 });
      setPhase("reviewing");
    },
    [cards, states, exam, view],
  );

  const grade = useCallback(
    (value: Grade) => {
      if (!current || !revealed) return;
      const next = schedule(states.get(current.nodeId), value, new Date());
      setStates((previous) => new Map(previous).set(current.nodeId, next));
      setTally((previous) => ({ ...previous, [value]: previous[value] + 1 }));
      saveReviewState(userId, map.id, current.nodeId, next).catch((error) =>
        reportActionError(error, "Não foi possível salvar seu progresso. Continue revisando."),
      );

      // Forgotten cards come back once at the end of the session for another try.
      let nextQueue = queue;
      if (value === "again" && !requeued.has(current.nodeId)) {
        nextQueue = [...queue, current];
        setQueue(nextQueue);
        setRequeued((previous) => new Set(previous).add(current.nodeId));
      }

      if (index + 1 >= nextQueue.length) {
        setPhase("done");
      } else {
        setIndex(index + 1);
        setSeen(NOTHING_SEEN);
      }
    },
    [current, revealed, states, userId, map.id, queue, requeued, index],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // A focused button, link or date field answers to its own Enter and Space.
      if ((event.key === " " || event.key === "Enter") && onControl(event.target)) return;
      if (phase === "intro" && event.key === "Enter" && pending.length > 0) {
        event.preventDefault();
        start();
      } else if (
        phase === "reviewing" &&
        !revealed &&
        (event.key === " " || event.key === "Enter")
      ) {
        event.preventDefault();
        reveal(view === "map" ? left.slice(0, 1) : left);
      } else if (phase === "reviewing" && revealed) {
        const match = GRADES.find((option) => option.key === event.key);
        if (match) {
          event.preventDefault();
          grade(match.grade);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const backToMap = (
    <Link
      to="/editor/$id"
      params={{ id: map.id }}
      className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted"
    >
      <ArrowLeft size={16} /> Voltar ao mapa
    </Link>
  );

  if (cards.length === 0) {
    return (
      <Panel>
        <GraduationCap className="mx-auto text-muted-foreground" size={36} />
        <h1 className="mt-4 text-xl font-semibold">Ainda não há o que revisar</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Cada tópico que tem subtópicos vira um cartão de revisão. Adicione alguns ramos ao mapa e
          volte aqui.
        </p>
        <div className="mt-6 flex justify-center">{backToMap}</div>
      </Panel>
    );
  }

  if (phase === "intro") {
    return (
      <Panel>
        <GraduationCap className="mx-auto text-primary" size={36} />
        <h1 className="mt-4 text-xl font-semibold">Revisar “{map.title}”</h1>
        <MasteryBar mastered={summary.mastered} total={summary.total} />
        <ExamDate value={exam} onChange={chooseExam} />
        <div
          role="radiogroup"
          aria-label="Como revisar"
          className="mt-4 grid grid-cols-2 gap-2 text-left"
        >
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={view === option.id}
              onClick={() => chooseView(option.id)}
              className={`flex flex-col rounded-2xl border p-3 text-left transition-colors ${
                view === option.id ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <span className={view === option.id ? "text-primary" : "text-muted-foreground"}>
                  {option.icon}
                </span>
                {option.label}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{option.hint}</span>
            </button>
          ))}
        </div>
        {pending.length > 0 ? (
          <>
            <p className="mt-4 text-sm text-muted-foreground">
              {pending.length} {pending.length === 1 ? "cartão" : "cartões"} para{" "}
              {examAhead ? "hoje" : "agora"}
              {summary.unseen > 0 && ` · ${summary.unseen} nunca revisados`}
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              {backToMap}
              <button type="button" onClick={() => start()} className={PRIMARY_BUTTON}>
                Começar revisão
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 text-sm text-muted-foreground">
              {examAhead && summary.unseen > 0
                ? `Meta de hoje cumprida! Faltam ${summary.unseen} ${summary.unseen === 1 ? "cartão novo" : "cartões novos"} até a prova.`
                : "Tudo em dia!"}
              {summary.nextDueAt && ` Próxima revisão ${formatDue(summary.nextDueAt, now)}.`}
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              {backToMap}
              {examAhead && summary.unseen > 0 ? (
                <button type="button" onClick={() => start("ahead")} className={SECONDARY_BUTTON}>
                  Adiantar cartões novos
                </button>
              ) : (
                <button type="button" onClick={() => start("all")} className={SECONDARY_BUTTON}>
                  <RotateCcw size={16} /> Revisar tudo mesmo assim
                </button>
              )}
            </div>
          </>
        )}
      </Panel>
    );
  }

  if (phase === "done") {
    return (
      <Panel>
        <CheckCircle2 className="mx-auto text-primary" size={36} />
        <h1 className="mt-4 text-xl font-semibold">Revisão concluída</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Lembrou {tally.good} · com dificuldade {tally.hard} · não lembrou {tally.again}
        </p>
        <MasteryBar mastered={summary.mastered} total={summary.total} />
        {summary.nextDueAt && (
          <p className="mt-3 text-sm text-muted-foreground">
            Próxima revisão {formatDue(summary.nextDueAt, now)}.
          </p>
        )}
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {backToMap}
          <button type="button" onClick={() => start("all")} className={SECONDARY_BUTTON}>
            <RotateCcw size={16} /> Revisar novamente
          </button>
        </div>
      </Panel>
    );
  }

  /** When the card would come back with each answer, exam included. */
  const daysUntilBack = (value: Grade) => {
    const next = schedule(states.get(current.nodeId), value, now);
    const until = statesUntilExam(new Map([[current.nodeId, next]]), exam, now);
    const back = new Date(until.get(current.nodeId)!.dueAt).getTime();
    return Math.max(10 / 1440, (back - now.getTime()) / 86_400_000);
  };

  const gradeButtons = (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Como foi?">
      {GRADES.map((option) => (
        <button
          key={option.grade}
          type="button"
          onClick={() => grade(option.grade)}
          className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-sm font-medium transition-colors ${option.className}`}
        >
          <span>
            {option.label}{" "}
            <kbd className="ml-1 hidden rounded bg-muted px-1.5 text-xs text-muted-foreground pointer-fine:inline">
              {option.key}
            </kbd>
          </span>
          <span className="mt-0.5 text-xs font-normal text-muted-foreground">
            volta em {formatInterval(daysUntilBack(option.grade))}
          </span>
        </button>
      ))}
    </div>
  );

  const progress = (
    <>
      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>
          Cartão {index + 1} de {queue.length}
        </span>
        <Link to="/editor/$id" params={{ id: map.id }} className="hover:text-foreground">
          Sair da revisão
        </Link>
      </div>
      <div
        className="h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Progresso da revisão"
        aria-valuemin={0}
        aria-valuemax={queue.length}
        aria-valuenow={index}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${(index / queue.length) * 100}%` }}
        />
      </div>
    </>
  );

  if (view === "map") {
    return (
      <div className="absolute inset-0 flex flex-col">
        <div className="min-h-0 flex-1">
          <Suspense fallback={<div className="h-full animate-pulse bg-muted/50" />}>
            <MapReview
              map={map}
              queue={queue}
              index={index}
              seen={seen}
              onReveal={(id) => reveal([id])}
            />
          </Suspense>
        </div>
        <section
          aria-label="Pergunta"
          className="border-t border-border bg-card px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
        >
          <div className="mx-auto flex max-w-2xl flex-col gap-3">
            {progress}
            <div aria-live="polite">
              {current.path.length > 0 && (
                <p className="truncate text-xs text-muted-foreground">{current.path.join(" › ")}</p>
              )}
              <h1 className="text-lg font-semibold leading-snug">{current.prompt}</h1>
              <p className="text-sm text-muted-foreground">
                {revealed
                  ? "Como você se saiu?"
                  : left.length < current.answers.length
                    ? left.length === 1
                      ? "Falta 1 ideia."
                      : `Faltam ${left.length} ideias.`
                    : current.answers.length === 1
                      ? "Que ideia está coberta? Lembre e toque nela."
                      : `Quais são as ${current.answers.length} ideias cobertas? Lembre e toque em cada uma.`}
              </p>
              <ul className="sr-only">
                {current.answers.map((answer, position) =>
                  seen.has(current.answerIds[position]) ? (
                    <li key={current.answerIds[position]}>{answer}</li>
                  ) : null,
                )}
              </ul>
              {revealed && current.note && (
                <p className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap rounded-xl bg-muted/60 px-3 py-2 text-sm">
                  {current.note}
                </p>
              )}
            </div>
            {revealed ? (
              gradeButtons
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => reveal(left.slice(0, 1))}
                  className={`${PRIMARY_BUTTON} min-h-11 flex-1`}
                >
                  <Eye size={16} /> {left.length === 1 ? "Mostrar resposta" : "Mostrar uma"}
                  <kbd className="ml-1 hidden rounded bg-primary-foreground/20 px-1.5 text-xs pointer-fine:inline">
                    Espaço
                  </kbd>
                </button>
                {left.length > 1 && (
                  <button
                    type="button"
                    onClick={() => reveal(left)}
                    className={`${SECONDARY_BUTTON} min-h-11`}
                  >
                    Mostrar todas
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8">
      {progress}

      <section
        aria-live="polite"
        className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8"
      >
        {current.path.length > 0 && (
          <p className="text-xs text-muted-foreground">{current.path.join(" › ")}</p>
        )}
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{current.prompt}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {current.answers.length === 1
            ? "Qual é a ideia ligada a este tópico?"
            : `Quais são os ${current.answers.length} subtópicos?`}{" "}
          Tente lembrar antes de revelar.
        </p>

        {revealed ? (
          <ul className="mt-6 space-y-2">
            {current.answers.map((answer, position) => (
              <li
                key={`${answer}-${position}`}
                className="rounded-xl bg-muted/60 px-4 py-2.5 text-sm text-foreground"
              >
                {answer}
              </li>
            ))}
          </ul>
        ) : null}
        {revealed && current.note && (
          <div className="mt-4 rounded-xl border border-border bg-background px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <StickyNote size={12} /> Suas anotações
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{current.note}</p>
          </div>
        )}
        {revealed ? null : (
          <button
            type="button"
            onClick={() => reveal(left)}
            className={`${PRIMARY_BUTTON} mt-6 w-full`}
          >
            <Eye size={16} /> Mostrar resposta
            <kbd className="ml-1 rounded bg-primary-foreground/20 px-1.5 text-xs">Espaço</kbd>
          </button>
        )}
      </section>

      {revealed && gradeButtons}
    </div>
  );
}

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted";

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-12">
      <div className="rounded-3xl border border-border bg-card p-8 text-center shadow-[var(--shadow-soft)]">
        {children}
      </div>
    </div>
  );
}

function MasteryBar({ mastered, total }: { mastered: number; total: number }) {
  const percent = total === 0 ? 0 : Math.round((mastered / total) * 100);
  return (
    <div className="mx-auto mt-5 max-w-xs text-left">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>Domínio do mapa</span>
        <span className="font-medium text-foreground">{percent}%</span>
      </div>
      <div
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Domínio do mapa"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {mastered} de {total} {total === 1 ? "ramo dominado" : "ramos dominados"}
      </p>
      {mastered < total && (
        <p className="mt-1 text-xs text-muted-foreground">
          Um ramo conta como dominado depois de ser lembrado em revisões de dias diferentes.
        </p>
      )}
    </div>
  );
}
