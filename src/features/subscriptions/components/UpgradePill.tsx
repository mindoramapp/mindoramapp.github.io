// Small standing "Fazer upgrade" button for Free accounts, next to the map name in the editor.
import { Sparkles } from "lucide-react";
import { isFreePlan, useUpgrade } from "../upgrade";
import { useEntitlements } from "../useEntitlements";

export function UpgradePill() {
  const entitlements = useEntitlements((state) => state.entitlements);
  const open = useUpgrade((state) => state.open);
  if (!isFreePlan(entitlements)) return null;

  return (
    <button
      type="button"
      onClick={() => open("general")}
      className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[image:var(--gradient-hero)] px-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 md:inline-flex"
      title="Ver o que o plano pago libera"
    >
      <Sparkles size={13} /> Fazer upgrade
    </button>
  );
}
