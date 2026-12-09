import { describe, expect, it } from "vitest";
import {
  isFreePlan,
  planBenefits,
  priceLine,
  upgradeCopy,
  upgradeOffer,
  type Entitlements,
  type Plan,
  type PlanLimits,
} from "@/features/subscriptions";

const limits = (overrides: Partial<PlanLimits>): PlanLimits => ({
  max_maps: 5,
  max_nodes_per_map: 100,
  max_folders: 2,
  max_review_maps: 1,
  ai_credits_monthly: 0,
  export_formats: ["png", "svg"],
  watermark: false,
  high_res_export: false,
  version_history_days: 0,
  share_permissions: ["view"],
  collaboration: false,
  all_templates: false,
  ...overrides,
});

const plan = (overrides: Partial<Plan>): Plan => ({
  id: "free",
  name: "Free",
  price_cents: 0,
  currency: "BRL",
  sort_order: 0,
  billing_period_days: 30,
  limits: limits({}),
  ...overrides,
});

const student = limits({
  max_maps: 30,
  max_nodes_per_map: 300,
  max_folders: 15,
  max_review_maps: null,
});
const PLANS: Plan[] = [
  plan({}),
  plan({ id: "plus", name: "Estudante", price_cents: 990, sort_order: 1, limits: student }),
  plan({
    id: "plus_semester",
    name: "Estudante semestral",
    price_cents: 4990,
    sort_order: 2,
    billing_period_days: 183,
    limits: student,
  }),
  plan({
    id: "pro",
    name: "Pro",
    price_cents: 1990,
    sort_order: 3,
    limits: limits({
      max_maps: null,
      max_nodes_per_map: 1000,
      max_folders: null,
      max_review_maps: null,
    }),
  }),
];

describe("upgradeOffer", () => {
  it("offers the cheapest monthly paid plan to Free, with its semester version", () => {
    const offer = upgradeOffer(PLANS, "free");
    expect(offer?.plan.id).toBe("plus");
    expect(offer?.longer?.id).toBe("plus_semester");
  });

  it("offers the next plan up to a paying account, and nothing above the top", () => {
    expect(upgradeOffer(PLANS, "plus")?.plan.id).toBe("pro");
    expect(upgradeOffer(PLANS, "plus")?.longer).toBeNull();
    expect(upgradeOffer(PLANS, "pro")).toBeNull();
  });
});

describe("planBenefits and priceLine", () => {
  it("describes the student plan in plain words", () => {
    expect(planBenefits(PLANS[1])).toEqual([
      "Até 30 mapas",
      "Até 300 ideias por mapa",
      "Revisão com cartões em todos os mapas",
      "Até 15 pastas",
    ]);
    expect(planBenefits(PLANS[3])[0]).toBe("Mapas sem limite");
  });

  it("formats monthly and semester prices", () => {
    expect(priceLine(PLANS[1]).replace(/\s/g, " ")).toBe("R$ 9,90 por mês");
    expect(priceLine(PLANS[2]).replace(/\s/g, " ")).toBe("R$ 49,90 por 6 meses");
  });
});

describe("upgradeCopy", () => {
  it("names the limit that was hit", () => {
    expect(upgradeCopy("max_maps", 5, "Estudante").title).toBe("Você usou os 5 mapas do seu plano");
    expect(upgradeCopy("max_nodes_per_map", 100, "Estudante").title).toBe(
      "Este mapa chegou a 100 ideias",
    );
    expect(upgradeCopy("general", null, "Estudante").body).toContain("Estudante");
    expect(upgradeCopy("max_nodes_per_map", 1000, "Pro").title).toBe(
      "Este mapa chegou a 1.000 ideias",
    );
  });
});

describe("isFreePlan", () => {
  const base = {
    plan: { id: "free", name: "Free", price_cents: 0, currency: "BRL" },
    limits: limits({}),
    unlimited: false,
    subscription: null,
    usage: { maps: 1, folders: 0 },
  } as Entitlements;

  it("is true only for free, limited accounts", () => {
    expect(isFreePlan(base)).toBe(true);
    expect(isFreePlan({ ...base, unlimited: true })).toBe(false);
    expect(
      isFreePlan({
        ...base,
        plan: { id: "plus", name: "Estudante", price_cents: 990, currency: "BRL" },
      }),
    ).toBe(false);
    expect(isFreePlan(null)).toBe(false);
  });
});
