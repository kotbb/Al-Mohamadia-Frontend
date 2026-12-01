import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/app/modules/shared/components/error-state";
import { LoadingState } from "@/app/modules/shared/components/loading-state";
import { ResultsUpdate } from "@/app/modules/shared/components/results-update";
import type { LedgerResource } from "../types/personal-ledger.types";

export function PersonalLedgerResourceState({
  resource,
  children,
}: {
  resource: LedgerResource<unknown>;
  children: ReactNode;
}) {
  const t = useTranslations("personalLedger");
  if (resource.loading) return <LoadingState message={t("loading")} />;
  if (resource.error && !resource.hasLoaded)
    return (
      <ErrorState title={t("loadError")} message={resource.error} retryLabel={t("retry")} onRetry={resource.retry} />
    );
  if (!resource.hasLoaded) return children;
  return (
    <div>
      <ResultsUpdate isRefreshing={resource.isRefreshing} error={resource.error} onRetry={resource.retry} />
      <div aria-busy={resource.isRefreshing}>{children}</div>
    </div>
  );
}
