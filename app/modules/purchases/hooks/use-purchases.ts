"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlSearch } from "@/app/modules/shared/hooks/use-url-search";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import type {
  PurchaseStatusFilterOption,
  PurchasePeriodFilterOption,
  PurchasesToastState,
  UsePurchasesOptions,
} from "../types/use-purchases.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { todayIsoDate } from "@/app/modules/invoices/utils/format-invoice-date";
import { cancelPurchase, listPurchases } from "@/app/modules/purchases/services/purchases.service";
import type {
  ListPurchasesFilters,
  PurchaseInvoice,
  PurchaseInvoiceListResponse,
} from "@/app/modules/purchases/types/purchases.types";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function usePurchases(options?: UsePurchasesOptions) {
  const describeError = useApiErrorMessage();
  const [page, setPage] = useUrlState(options?.supplierId ? "purchasePage" : "page", 1);
  const pageSize = options?.pageSize ?? PAGE_SIZE;

  const [statusFilter, setStatusFilter] = useUrlState<PurchaseStatusFilterOption>("status", "all", [
    "all",
    "saved",
    "cancelled",
  ]);
  const [supplierIdFilter, setSupplierIdFilter] = useUrlState<string>("supplierId", options?.supplierId ?? "");
  const [periodFilter, setPeriodFilter] = useUrlState<PurchasePeriodFilterOption>("period", "off", [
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
  const [searchInput, setSearchInput, debouncedSearch] = useUrlSearch(
    "q",
    options?.supplierId ? "purchasePage" : "page",
    SEARCH_DEBOUNCE_MS,
  );

  const [tick, setTick] = useState(0);

  const requestKey = JSON.stringify([
    page,
    pageSize,
    statusFilter,
    supplierIdFilter,
    periodFilter,
    periodDate,
    customRange,
    debouncedSearch,
    options?.supplierId,
    tick,
  ]);
  const { data, status: listStatus, hasLoaded, isRefreshing, actionsDisabled, error: listError, accept, fail } =
    useListResult<PurchaseInvoiceListResponse>(requestKey, options?.supplierId);

  // Cancel invoice state
  const [confirmPurchase, setConfirmPurchase] = useState<PurchaseInvoice | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [toast, setToast] = useState<PurchasesToastState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  // Fetch purchases
  useEffect(() => {
    const controller = new AbortController();

    const filters: ListPurchasesFilters = {
      page,
      limit: pageSize,
    };

    if (options?.supplierId) {
      filters.supplierId = options.supplierId;
    } else if (supplierIdFilter) {
      filters.supplierId = supplierIdFilter;
    }

    if (statusFilter !== "all") {
      filters.status = statusFilter;
    }

    if (periodFilter === "custom") {
      filters.from = customRange.from;
      filters.to = customRange.to;
    } else if (periodFilter !== "off") {
      filters.period = periodFilter;
      filters.date = periodDate;
    }

    if (debouncedSearch) {
      filters.q = debouncedSearch;
    }

    listPurchases(filters, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) accept(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) fail(describeError(error, "Failed to load purchases"));
      });

    return () => controller.abort();
  }, [
    page,
    pageSize,
    statusFilter,
    supplierIdFilter,
    periodFilter,
    periodDate,
    customRange,
    debouncedSearch,
    options?.supplierId,
    accept,
    fail,
    describeError,
  ]);

  function openCancelConfirm(purchase: PurchaseInvoice) {
    setConfirmPurchase(purchase);
    setConfirmError(null);
  }

  function closeCancelConfirm() {
    setConfirmPurchase(null);
    setConfirmError(null);
    setIsConfirming(false);
  }

  async function submitCancel(onSuccess?: () => void) {
    if (!confirmPurchase) return;
    setIsConfirming(true);
    setConfirmError(null);

    try {
      await cancelPurchase(confirmPurchase.id);
      closeCancelConfirm();
      setToast({ kind: "cancelled", variant: "success" });
      refresh();
      onSuccess?.();
    } catch (e: unknown) {
      setConfirmError(describeError(e, "Failed to cancel purchase"));
    } finally {
      setIsConfirming(false);
    }
  }

  function showToast(next: PurchasesToastState) {
    setToast(next);
  }

  function clearToast() {
    setToast(null);
  }

  function clearActionError() {
    setActionError(null);
  }

  const purchases = data?.items ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    purchases,
    total,
    summaryTotalAmount: data?.summary?.totalAmount ?? 0,
    page: data?.meta.page ?? page,
    totalPages,
    setPage,

    statusFilter,
    setStatusFilter: (s: PurchaseStatusFilterOption) => {
      setStatusFilter(s);
      setPage(1);
    },
    supplierIdFilter,
    setSupplierIdFilter: (s: string) => {
      setSupplierIdFilter(s);
      setPage(1);
    },
    periodFilter,
    setPeriodFilter: (p: PurchasePeriodFilterOption) => {
      setPeriodFilter(p);
      setPage(1);
    },
    periodDate,
    customRange,
    setCustomRange: (from: string, to: string) => {
      setCustomRange({ from, to });
      setPage(1);
    },
    setPeriodDate: (d: string) => {
      setPeriodDate(d);
      setPage(1);
    },
    searchInput,
    setSearchInput,

    listStatus,
    listError,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    refresh,

    confirmPurchase,
    openCancelConfirm,
    closeCancelConfirm,
    submitCancel,
    isConfirming,
    confirmError,

    toast,
    showToast,
    clearToast,
    actionError,
    clearActionError,
  };
}
