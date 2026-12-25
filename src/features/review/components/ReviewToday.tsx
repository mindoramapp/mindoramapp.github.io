// "Para revisar hoje" on the start screen: what is due in every map, one tap from the review.
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarClock, CheckCircle2, GraduationCap } from "lucide-react";
import type { MindMap } from "@/store/maps";
import { loadAllReviewStates } from "../api";
import { examLabel } from "../exam";
import { formatDue } from "../format";
import type { ReviewState } from "../scheduler";
import { reviewToday } from "../today";

const SHOWN = 3;
const SECONDS_PER_CARD = 20;

const cardsLabel = (count: number) => `${count} ${count === 1 ? "cartão" : "cartões"}`;

export function ReviewToday({ maps, userId }: { maps: MindMap[]; userId: string }) {
  const [states, setStates] = useState<Map<string, Map<string, ReviewState>> | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadAllReviewStates(userId)
      .then((loaded) => !cancelled && setStates(loaded))
      // Without this list the library still works; each map keeps its own "Revisar".
      .catch((error) => console.error("Falha ao carregar as revisões de hoje", error));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const today = useMemo(() => states && reviewToday(maps, states, new Date()), [maps, states]);
  if (!today) return null;

  if (today.maps.length === 0) {
    if (!today.nextDueAt) return null;
    return (
      <p className="mx-auto flex w-full max-w-2xl items-center justify-center gap-2 px-4 pb-4 text-sm text-muted-foreground">
        <CheckCircle2 size={16} className="shrink-0 text-primary" />
        Revisões em dia. A próxima é {formatDue(today.nextDueAt, new Date())}.
      </p>
    );
  }

  const minutes = Math.max(1, Math.round((today.total * SECONDS_PER_CARD) / 60));
  const shown = all ? today.maps : today.maps.slice(0, SHOWN);

  return (
    <section
      aria-labelledby="revisar-hoje"
      className="relative mx-auto mb-4 w-full max-w-2xl px-4 text-left"
    >
      <div className="rounded-2xl border border-primary/30 bg-card p-4 shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="revisar-hoje" className="flex items-center gap-2 font-semibold">
            <GraduationCap size={18} className="self-center text-primary" /> Para revisar hoje
          </h2>
          <p className="text-sm text-muted-foreground">
            {cardsLabel(today.total)} · cerca de {minutes} min
          </p>
        </div>
        <ul className="mt-3 space-y-2">
          {shown.map((map) => (
            <li key={map.id}>
              <Link
                to="/review/$id"
                params={{ id: map.id }}
                className="group flex min-h-11 items-center gap-3 rounded-xl bg-muted/50 px-3 py-2 transition-colors hover:bg-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{map.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {cardsLabel(map.count)}
                    {map.examIn !== null && (
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <CalendarClock size={12} /> {examLabel(map.examIn)}
                      </span>
                    )}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">
                  Revisar
                  <ArrowRight
                    size={15}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {today.maps.length > SHOWN && (
          <button
            type="button"
            onClick={() => setAll((open) => !open)}
            aria-expanded={all}
            className="mt-2 min-h-9 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
          >
            {all ? "Mostrar menos" : `Mostrar mais ${today.maps.length - SHOWN}`}
          </button>
        )}
      </div>
    </section>
  );
}
