// The upgrade funnel: what to offer, why, and when to remind. Inspired by how MindMeister turns
// limits into one clear invitation (a window with the benefits and the price) instead of an error.
import { create } from "zustand";
import { formatPrice } from "./entitlements";
import type { Entitlements, Plan } from "./types";

/** Why the upgrade window opened; each reason has its own title. */
export type UpgradeReason =
  "general" | "max_maps" | "max_nodes_per_map" | "max_folders" | "review" | "near_limit";

interface UpgradeState {
  reason: UpgradeReason | null;
  /** The limit that was hit, when there is one (e.g. 5 maps). */
  limit: number | null;
  open: (reason?: UpgradeReason, limit?: number | null) => void;
  close: () => void;
}

export const useUpgrade = create<UpgradeState>((set) => ({
  reason: null,
  limit: null,
  open: (reason = "general", limit = null) => set({ reason, limit }),
  close: () => set({ reason: null, limit: null }),
}));

/** Free accounts (not superadmins) are the ones the funnel talks to. */
export const isFreePlan = (entitlements: Entitlements | null) =>
  Boolean(entitlements && !entitlements.unlimited && entitlements.plan.price_cents === 0);

const isMonthly = (plan: Plan) => plan.billing_period_days <= 31;

/**
 * The plan to offer: the cheapest monthly paid plan above the current one, plus the longer
 * version of that same offer (same limits, e.g. the semester plan) to show as the cheaper deal.
 */
export function upgradeOffer(
  plans: Plan[],
  currentPlanId: string | undefined,
): { plan: Plan; longer: Plan | null } | null {
  const sorted = [...plans].sort((a, b) => a.sort_order - b.sort_order);
  const current = sorted.find((plan) => plan.id === currentPlanId);
  const currentOrder = current?.sort_order ?? -Infinity;
  const plan = sorted.find(
    (entry) =>
      entry.price_cents > 0 &&
      isMonthly(entry) &&
      entry.sort_order > currentOrder &&
      entry.id !== currentPlanId,
  );
  if (!plan) return null;
  const longer =
    sorted.find(
      (entry) =>
        entry.id !== plan.id &&
        !isMonthly(entry) &&
        JSON.stringify(entry.limits) === JSON.stringify(plan.limits),
    ) ?? null;
  return { plan, longer };
}

const amount = (value: number | null | undefined, one: string, many: string) =>
  value === null || value === undefined
    ? `${many[0].toUpperCase()}${many.slice(1)} sem limite`
    : `Até ${value.toLocaleString("pt-BR")} ${value === 1 ? one : many}`;

/** Short, concrete lines for what the offered plan gives. */
export function planBenefits(plan: Plan): string[] {
  const limits = plan.limits;
  const review =
    limits.max_review_maps === undefined || limits.max_review_maps === null
      ? "Revisão com cartões em todos os mapas"
      : `Revisão com cartões em ${limits.max_review_maps} mapas`;
  return [
    amount(limits.max_maps, "mapa", "mapas"),
    `${amount(limits.max_nodes_per_map, "ideia", "ideias")} por mapa`,
    review,
    amount(limits.max_folders, "pasta", "pastas"),
  ];
}

/** Price line: "R$ 9,90 por mês" (or per period for other plans). */
export function priceLine(plan: Plan): string {
  const price = formatPrice(plan);
  if (isMonthly(plan)) return `${price} por mês`;
  const months = Math.round(plan.billing_period_days / 30.5);
  return `${price} por ${months} meses`;
}

export function upgradeCopy(
  reason: UpgradeReason,
  limit: number | null,
  planName: string,
): { title: string; body: string } {
  switch (reason) {
    case "max_maps":
      return {
        title: limit
          ? `Você usou os ${limit.toLocaleString("pt-BR")} mapas do seu plano`
          : "Você chegou ao limite de mapas",
        body: `Seus mapas continuam aqui. Com o ${planName} você cria muito mais e estuda sem parar.`,
      };
    case "max_nodes_per_map":
      return {
        title: limit
          ? `Este mapa chegou a ${limit.toLocaleString("pt-BR")} ideias`
          : "Este mapa chegou ao limite de ideias",
        body: `Nada foi apagado. Com o ${planName} o mapa cresce junto com a matéria.`,
      };
    case "max_folders":
      return {
        title: limit
          ? `Você usou as ${limit.toLocaleString("pt-BR")} pastas do seu plano`
          : "Você chegou ao limite de pastas",
        body: `Suas pastas continuam aqui. Com o ${planName} você separa cada matéria na sua pasta.`,
      };
    case "review":
      return {
        title: "No Free, a Revisão vale para 1 mapa",
        body: `Com o ${planName} você revisa todos os mapas com cartões, no dia certo de cada um.`,
      };
    case "near_limit":
      return {
        title: limit
          ? `Falta 1 mapa para o limite de ${limit.toLocaleString("pt-BR")}`
          : "Você está perto do limite",
        body: `Assine o ${planName} antes de travar no meio do estudo.`,
      };
    default:
      return {
        title: "Estude sem limites",
        body: `O ${planName} libera mais mapas, mais ideias por mapa e a Revisão em todos eles.`,
      };
  }
}

const NUDGE_KEY = "mindora-upgrade-nudge";
const NUDGE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

/** True when the "almost at the limit" reminder hasn't been shown in the last week. */
export function shouldNudge(now = Date.now()): boolean {
  try {
    const last = Number(window.localStorage.getItem(NUDGE_KEY) || 0);
    return !last || now - last >= NUDGE_EVERY_MS;
  } catch {
    return false;
  }
}

export function markNudged(now = Date.now()) {
  try {
    window.localStorage.setItem(NUDGE_KEY, String(now));
  } catch {
    // Blocked storage: the reminder may show again, which is harmless.
  }
}
