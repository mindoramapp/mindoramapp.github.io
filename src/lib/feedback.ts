// Consistent user feedback for failed actions: plan-limit refusals become a friendly warning with
// the actual limit; anything else is logged and shown as a generic, non-technical error.
import { toast } from "sonner";
import { asPlanLimitError, limitOf, useEntitlements, useUpgrade } from "@/features/subscriptions";

/**
 * True when the database doesn't have a function/table the app calls — i.e. a migration in
 * supabase/migrations wasn't applied yet (PostgREST PGRST202/PGRST205, Postgres 42883/42P01).
 */
export const isMissingDatabaseObject = (error: unknown) => {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return ["PGRST202", "PGRST204", "PGRST205", "42883", "42P01", "42703"].includes(code);
};

export const reportActionError = (error: unknown, fallbackMessage: string) => {
  const planLimit = asPlanLimitError(error);
  if (planLimit) {
    const entitlements = useEntitlements.getState().entitlements;
    const limit = entitlements ? limitOf(entitlements, planLimit.limitKey) : null;
    // A limit is the best moment to show what the paid plan gives, so it opens the upgrade
    // window instead of a passing warning.
    useUpgrade.getState().open(planLimit.limitKey, limit);
    return;
  }

  console.error(fallbackMessage, error);
  toast.error(fallbackMessage);
};

/** Runs an async UI action, routing any failure through `reportActionError`. */
export const runAction = async (action: () => Promise<void>, fallbackMessage: string) => {
  try {
    await action();
  } catch (error) {
    reportActionError(error, fallbackMessage);
  }
};
