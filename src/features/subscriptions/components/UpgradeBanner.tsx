// Free accounts see, above their maps, how many free maps they used (one segment per map) and a
// standing invitation to upgrade. Paid accounts don't see it.
import { Sparkles } from "lucide-react";
import { usageOf } from "../entitlements";
import { isFreePlan, useUpgrade } from "../upgrade";
import { useEntitlements } from "../useEntitlements";

export function UpgradeBanner() {
  const entitlements = useEntitlements((state) => state.entitlements);
  const open = useUpgrade((state) => state.open);
  if (!entitlements || !isFreePlan(entitlements)) return null;

  const maps = usageOf(entitlements, "max_maps");
  if (maps.limit === null) return null;
  const segments = Math.min(Math.max(maps.limit, 1), 12);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-soft)] sm:flex-row sm:items-center">
      <span className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-[image:var(--gradient-hero)] text-primary-foreground sm:grid">
        <Sparkles size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {maps.reached
            ? "Você usou todos os mapas grátis. Assine para continuar criando."
            : "Faça upgrade e estude sem limite de mapas"}
        </p>
        <div className="mt-1.5 flex items-center gap-2">
          <div
            className="flex gap-1"
            role="progressbar"
            aria-label="Mapas grátis usados"
            aria-valuemin={0}
            aria-valuemax={maps.limit}
            aria-valuenow={maps.used}
          >
            {Array.from({ length: segments }, (_, index) => (
              <span
                key={index}
                className={`h-1 w-6 rounded-full ${
                  index < maps.used
                    ? maps.reached
                      ? "bg-destructive"
                      : "bg-primary"
                    : "bg-muted-foreground/20"
                }`}
              />
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {maps.used} de {maps.limit} mapas grátis usados
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => open(maps.reached ? "max_maps" : "general", maps.limit)}
        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[image:var(--gradient-hero)] px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 pointer-coarse:min-h-11"
      >
        <Sparkles size={15} /> Fazer upgrade
      </button>
    </div>
  );
}
