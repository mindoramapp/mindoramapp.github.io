// Smart contextual hints that appear based on what the user is doing
import { useCallback, useEffect, useRef, useState } from "react";
import { Lightbulb, X } from "lucide-react";
// window.setTimeout returns number in browsers, not NodeJS Timeout
type TimerId = ReturnType<typeof window.setTimeout>;
import { cn } from "@/lib/utils";
import { isOnboardingDone } from "@/lib/onboarding";

const TIPS_KEY = "mm_tips_v2_";

function getShownTips(userId: string): Set<string> {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(TIPS_KEY + userId) || "[]"));
  } catch {
    return new Set();
  }
}

function markTipShown(userId: string, tipId: string) {
  const shown = getShownTips(userId);
  shown.add(tipId);
  localStorage.setItem(TIPS_KEY + userId, JSON.stringify([...shown]));
}

interface TipDef {
  id: string;
  message: string;
  condition: (s: { nodeCount: number; graphEdgeCount: number }) => boolean;
  delayMs?: number;
}

const TIP_DEFS: TipDef[] = [
  {
    id: "first-child",
    message:
      "Selecione o balão e pressione Tab (ou toque em “+ Filho”) para criar a primeira ideia.",
    condition: ({ nodeCount }) => nodeCount <= 1,
    delayMs: 4000,
  },
  {
    id: "connect-ideas",
    message: "Ideias relacionadas em ramos diferentes? Ligue-as com o botão Conectar da barra.",
    condition: ({ nodeCount, graphEdgeCount }) => nodeCount >= 4 && graphEdgeCount === 0,
    delayMs: 3000,
  },
  {
    id: "organize",
    message: "Use o botão Organizar para reorganizar todos os balões automaticamente!",
    condition: ({ nodeCount }) => nodeCount >= 7,
    delayMs: 2000,
  },
  {
    id: "context-menu",
    message: "Clique com o botão direito em qualquer balão para ver mais ações rápidas.",
    condition: ({ nodeCount }) => nodeCount >= 3,
    delayMs: 5000,
  },
];

interface Props {
  userId: string;
  nodeCount: number;
  graphEdgeCount: number;
  /** While true (e.g. connect mode), no new tip is scheduled. */
  paused?: boolean;
}

export function ContextualTip({ userId, nodeCount, graphEdgeCount, paused = false }: Props) {
  const [activeTip, setActiveTip] = useState<TipDef | null>(null);
  const [visible, setVisible] = useState(false);
  const dismissTimerRef = useRef<number | null>(null);
  // One tip per visit to the editor is enough; the rest wait for the next visit.
  const shownThisVisit = useRef(false);

  const dismiss = useCallback(
    (tipId: string) => {
      markTipShown(userId, tipId);
      setVisible(false);
      window.setTimeout(() => setActiveTip(null), 350);
    },
    [userId],
  );

  // Find the next applicable tip whenever state changes
  useEffect(() => {
    if (activeTip) return; // Don't change tip while one is showing
    // The welcome tour already covers the basics; tips only start after it.
    if (paused || shownThisVisit.current || !isOnboardingDone(userId)) return;

    const shown = getShownTips(userId);
    const tip = TIP_DEFS.find(
      (t) => !shown.has(t.id) && t.condition({ nodeCount, graphEdgeCount }),
    );
    if (!tip) return;

    const delay = tip.delayMs ?? 3000;
    const appearTimer = window.setTimeout(() => {
      shownThisVisit.current = true;
      setActiveTip(tip);
      setVisible(true);
    }, delay);

    return () => window.clearTimeout(appearTimer);
  }, [userId, nodeCount, graphEdgeCount, activeTip, paused]);

  // Auto-dismiss after 12 seconds
  useEffect(() => {
    if (!activeTip || !visible) return;

    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = window.setTimeout(() => {
      dismiss(activeTip.id);
    }, 12000);

    return () => {
      if (dismissTimerRef.current) window.clearTimeout(dismissTimerRef.current);
    };
  }, [activeTip, visible, dismiss]);

  if (!activeTip) return null;

  return (
    <div
      className={cn(
        "absolute bottom-24 left-1/2 z-10 w-max max-w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2",
        "flex items-center gap-3 rounded-2xl border border-border/80 bg-card/96 px-4 py-3",
        "shadow-[var(--shadow-soft)]",
        "transition duration-350",
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
      )}
      role="status"
      aria-live="polite"
    >
      <Lightbulb size={15} className="shrink-0 text-amber-500" />
      <p className="max-w-[300px] text-xs leading-relaxed text-muted-foreground">
        {activeTip.message}
      </p>
      <button
        type="button"
        onClick={() => dismiss(activeTip.id)}
        className="shrink-0 rounded-full p-1 pointer-coarse:p-3.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label="Fechar dica"
      >
        <X size={12} />
      </button>
    </div>
  );
}
