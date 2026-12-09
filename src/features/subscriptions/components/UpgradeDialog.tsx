// One upgrade window for the whole app: opened by limits, by the "Fazer upgrade" buttons and by
// the weekly "almost at the limit" reminder. Shows what the next plan gives and its price.
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchPlans } from "../api";
import type { Plan } from "../types";
import { useEntitlements } from "../useEntitlements";
import { planBenefits, priceLine, upgradeCopy, upgradeOffer, useUpgrade } from "../upgrade";

let plansPromise: Promise<Plan[]> | null = null;
const loadPlans = () => {
  plansPromise ??= fetchPlans().catch((error) => {
    plansPromise = null;
    throw error;
  });
  return plansPromise;
};

export function UpgradeDialog() {
  const { reason, limit, close } = useUpgrade();
  const entitlements = useEntitlements((state) => state.entitlements);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!reason || plans) return;
    loadPlans()
      .then(setPlans)
      .catch(() => setPlans([]));
  }, [reason, plans]);

  const offer = plans ? upgradeOffer(plans, entitlements?.plan.id) : null;
  // Plans loaded but nothing to offer: either the account is already on the top plan, or the
  // plans could not be loaded (empty list). Neither may leave the window loading forever.
  const onTopPlan = Boolean(plans?.length) && !offer;
  const plansFailed = plans !== null && plans.length === 0;
  const planName = offer?.plan.name ?? "plano Estudante";
  const copy = onTopPlan
    ? {
        title: upgradeCopy(reason ?? "general", limit, planName).title,
        body: "Você já está no plano mais completo. Para abrir espaço, apague ideias ou mapas que não usa mais.",
      }
    : upgradeCopy(reason ?? "general", limit, planName);
  const saving =
    offer?.longer && offer.plan.price_cents > 0
      ? Math.round(
          (1 -
            offer.longer.price_cents /
              (offer.plan.price_cents * (offer.longer.billing_period_days / 30.5))) *
            100,
        )
      : 0;

  const goToPlans = () => {
    close();
    void navigate({ to: "/plans" });
  };

  return (
    <Dialog open={reason !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md overflow-hidden rounded-3xl p-0">
        <div className="relative bg-[image:var(--gradient-hero)] px-6 pb-6 pt-7 text-primary-foreground">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/20 backdrop-blur">
            <Sparkles size={24} />
          </span>
          <DialogHeader className="mt-4 space-y-1.5 text-left">
            <DialogTitle className="text-xl font-bold leading-snug text-primary-foreground">
              {copy.title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-primary-foreground/85">
              {copy.body}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-5 px-6 pb-6 pt-5">
          {offer ? (
            <>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  No {offer.plan.name} você tem
                </p>
                <ul className="mt-3 space-y-2.5">
                  {planBenefits(offer.plan).map((benefit) => (
                    <li key={benefit} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
                        <Check size={13} strokeWidth={3} />
                      </span>
                      {benefit}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-border bg-muted/50 px-4 py-3">
                <p className="text-sm">
                  <span className="text-lg font-bold">{priceLine(offer.plan)}</span>
                </p>
                {offer.longer && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    ou {priceLine(offer.longer)}
                    {saving > 0 ? `, ${saving}% mais barato` : ""}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pagamento por Pix, sem cartão e sem renovação automática.
                </p>
              </div>
            </>
          ) : plansFailed ? (
            <p className="text-sm text-muted-foreground">
              Não deu para carregar os planos agora. Veja os detalhes na página de planos.
            </p>
          ) : onTopPlan ? null : (
            <div className="h-40 animate-pulse rounded-2xl bg-muted" aria-hidden />
          )}

          <div className="flex flex-col gap-2">
            {onTopPlan ? (
              <button
                type="button"
                onClick={close}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-5 text-sm font-semibold hover:bg-muted"
              >
                Entendi
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={goToPlans}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[image:var(--gradient-hero)] px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Sparkles size={16} /> {plansFailed ? "Ver planos" : "Fazer upgrade"}
                </button>
                <button
                  type="button"
                  onClick={close}
                  className="min-h-10 rounded-xl px-5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Agora não
                </button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
