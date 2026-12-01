"use client";

import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";
import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useCallback, useEffect, useState } from "react";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";
import { getDashboard } from "@/app/modules/dashboard/services/dashboard.service";
import type { DashboardResponse, SalesInvoicePeriod } from "@/app/modules/dashboard/types/dashboard.types";
import { todayIsoDate } from "@/app/modules/invoices/utils/format-invoice-date";

export function useDashboard() {
  const describeError = useApiErrorMessage();
  const [period, setPeriod] = useUrlState<SalesInvoicePeriod | "custom">("period", "month", [
    "day",
    "week",
    "month",
    "year",
    "custom",
  ]);
  const [periodDate, setPeriodDate] = useUrlState("date", todayIsoDate());
  const [customRange, setCustomRange] = useUrlState("", () => {
    const today = todayIsoDate();
    return { from: `${today.slice(0, 7)}-01`, to: today };
  });
  const [tick, setTick] = useState(0);
  const date = period === "custom" ? undefined : periodDate;
  const from = period === "custom" ? customRange.from : undefined;
  const to = period === "custom" ? customRange.to : undefined;
  const { data, status, error, isRefreshing, actionsDisabled, accept, fail } = useListResult<DashboardResponse>(
    JSON.stringify([period, date, from, to, tick]),
  );

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getDashboard(period === "custom" ? { from, to } : { period, date }, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) accept(response);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) fail(describeError(err, "Failed to load dashboard"));
      });

    return () => controller.abort();
  }, [period, date, from, to, describeError, accept, fail]);

  return {
    data,
    status,
    error,
    period,
    setPeriod,
    periodDate,
    customRange,
    setCustomRange: (from: string, to: string) => setCustomRange({ from, to }),
    setPeriodDate,
    isRefreshing,
    actionsDisabled,
    refresh,
  };
}
