"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlSearch } from "@/app/modules/shared/hooks/use-url-search";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import type { StatusFilter, PeriodFilter, InvoicesToastState } from "../types/use-invoices.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { cancelSalesInvoice, listSalesInvoices } from "@/app/modules/invoices/services/invoices.service";
import type { SalesInvoice, SalesInvoiceListResponse } from "@/app/modules/invoices/types/invoices.types";
import { todayIsoDate } from "@/app/modules/invoices/utils/format-invoice-date";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function useInvoices(options?: { customerId?: string; pageSize?: number }) {
  const customerId = options?.customerId;
  const pageSize = options?.pageSize ?? PAGE_SIZE;
  const describeError = useApiErrorMessage();
  const [page, setPage] = useUrlState(customerId ? "invoicePage" : "page", 1);
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("status", "all", ["all", "saved", "cancelled"]);
  const [periodFilter, setPeriodFilter] = useUrlState<PeriodFilter>("period", "off", [
    "off",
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
  const [searchInput, setSearchInput, debouncedQ] = useUrlSearch(
    "q",
    customerId ? "invoicePage" : "page",
    SEARCH_DEBOUNCE_MS,
  );
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState<InvoicesToastState | null>(null);
  const [confirmInvoice, setConfirmInvoice] = useState<SalesInvoice | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const requestKey = JSON.stringify([
    customerId,
    pageSize,
    debouncedQ,
    statusFilter,
    periodFilter,
    periodDate,
    customRange.from,
    customRange.to,
    page,
    tick,
  ]);
  const { data, status: listStatus, hasLoaded, actionsDisabled, isRefreshing, error: listError, accept, fail } =
    useListResult<SalesInvoiceListResponse>(requestKey, customerId);

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listSalesInvoices(
      {
        customerId,
        q: debouncedQ || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
        period: periodFilter !== "off" && periodFilter !== "custom" ? periodFilter : undefined,
        date: periodFilter !== "off" && periodFilter !== "custom" ? periodDate : undefined,
        from: periodFilter === "custom" ? customRange.from : undefined,
        to: periodFilter === "custom" ? customRange.to : undefined,
        page,
        limit: pageSize,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) accept(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) fail(describeError(error, "Failed to load invoices"));
      });

    return () => controller.abort();
  }, [
    customerId,
    pageSize,
    debouncedQ,
    statusFilter,
    periodFilter,
    periodDate,
    customRange,
    page,
    accept,
    fail,
    describeError,
  ]);

  const totalPages = Math.max(1, Math.ceil((data?.meta.total ?? 0) / pageSize));

  function clearToast() {
    setToast(null);
  }

  function openCancelConfirm(invoice: SalesInvoice) {
    setConfirmInvoice(invoice);
    setConfirmError(null);
  }

  function closeCancelConfirm() {
    if (isConfirming) return;
    setConfirmInvoice(null);
    setConfirmError(null);
  }

  async function submitCancel(onSuccess?: () => void) {
    if (!confirmInvoice) return;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      await cancelSalesInvoice(confirmInvoice.id);
      setConfirmInvoice(null);
      setToast({ kind: "cancelled", variant: "success" });
      refresh();
      onSuccess?.();
    } catch (error: unknown) {
      const message = describeError(error, "Cancel failed");
      setConfirmError(message);
    } finally {
      setIsConfirming(false);
    }
  }

  return {
    invoices: data?.items ?? [],
    summaryTotalAmount: data?.summary?.totalAmount ?? 0,
    page,
    resolvedPage: data?.meta.page ?? page,
    totalPages,
    setPage,
    statusFilter,
    setStatusFilter: (value: StatusFilter) => {
      setStatusFilter(value);
      setPage(1);
    },
    periodFilter,
    setPeriodFilter: (value: PeriodFilter) => {
      setPeriodFilter(value);
      setPage(1);
    },
    periodDate,
    customRange,
    setCustomRange: (from: string, to: string) => {
      setCustomRange({ from, to });
      setPage(1);
    },
    setPeriodDate: (value: string) => {
      setPeriodDate(value);
      setPage(1);
    },
    searchInput,
    setSearchInput,
    listStatus,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    listError,
    refresh,
    toast,
    clearToast,
    showToast: (t: InvoicesToastState) => setToast(t),
    confirmInvoice,
    openCancelConfirm,
    closeCancelConfirm,
    submitCancel,
    isConfirming,
    confirmError,
  };
}
