"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlAccountFilter } from "@/app/modules/shared/hooks/use-url-account-filter";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import type {
  PaymentStatusFilterOption,
  PaymentMethodFilterOption,
  PaymentPeriodFilterOption,
  SupplierPaymentsToastState,
} from "../types/use-supplier-payments.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { getSupplier, listSuppliers } from "@/app/modules/suppliers/services/suppliers.service";
import type { Supplier } from "@/app/modules/suppliers/types/suppliers.types";
import { todayIsoDate } from "@/app/modules/invoices/utils/format-invoice-date";
import {
  cancelSupplierPayment,
  listSupplierPayments,
} from "@/app/modules/supplier-payments/services/supplier-payments.service";
import type {
  SupplierPayment,
  SupplierPaymentListResponse,
} from "@/app/modules/supplier-payments/types/supplier-payments.types";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function useSupplierPayments() {
  const describeError = useApiErrorMessage();
  const [page, setPage] = useUrlState("page", 1);

  const [statusFilter, setStatusFilter] = useUrlState<PaymentStatusFilterOption>("status", "all", [
    "all",
    "active",
    "reversed",
  ]);
  const [methodFilter, setMethodFilter] = useUrlState<PaymentMethodFilterOption>("method", "all");
  const [periodFilter, setPeriodFilter] = useUrlState<PaymentPeriodFilterOption>("period", "off", [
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

  // Supplier filter state
  const [supplierSearch, setSupplierSearch] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useUrlAccountFilter("supplierId", getSupplier);
  const selectedAccountId = selectedSupplier?.id;
  const [supplierSuggestions, setSupplierSuggestions] = useState<Supplier[]>([]);
  const [isSearchingSuppliers, setIsSearchingSuppliers] = useState(false);

  const [tick, setTick] = useState(0);

  const requestKey = JSON.stringify([
    selectedAccountId,
    statusFilter,
    methodFilter,
    periodFilter,
    periodDate,
    customRange,
    page,
    tick,
  ]);
  const { data, status: listStatus, hasLoaded, isRefreshing, actionsDisabled, error: listError, accept, fail } =
    useListResult<SupplierPaymentListResponse>(requestKey);

  // Cancel flow
  const [confirmPayment, setConfirmPayment] = useState<SupplierPayment | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [toast, setToast] = useState<SupplierPaymentsToastState | null>(null);

  // Debounce supplier autocomplete search
  useEffect(() => {
    if (!supplierSearch.trim() || selectedSupplier) {
      setSupplierSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearchingSuppliers(true);
      listSuppliers({ q: supplierSearch.trim(), isActive: true, page: 1, limit: 5 }, controller.signal)
        .then((res) => {
          setSupplierSuggestions(res.items);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSupplierSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsSearchingSuppliers(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [supplierSearch, selectedSupplier]);

  const refresh = useCallback(() => {
    setTick((prev) => prev + 1);
  }, []);

  // Fetch supplier payments list
  useEffect(() => {
    const controller = new AbortController();

    listSupplierPayments(
      {
        type: "all",
        supplierId: selectedAccountId,
        status: statusFilter,
        method: methodFilter === "all" ? undefined : methodFilter,
        period: periodFilter !== "off" && periodFilter !== "custom" ? periodFilter : undefined,
        date: periodFilter !== "off" && periodFilter !== "custom" ? periodDate : undefined,
        from: periodFilter === "custom" ? customRange.from : undefined,
        to: periodFilter === "custom" ? customRange.to : undefined,
        page,
        limit: PAGE_SIZE,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) accept(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) fail(describeError(error, "Failed to load supplier payments"));
      });

    return () => controller.abort();
  }, [
    selectedAccountId,
    statusFilter,
    methodFilter,
    periodFilter,
    periodDate,
    customRange,
    page,
    accept,
    fail,
    describeError,
  ]);

  const payments = data?.items ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function selectSupplier(supplier: Supplier) {
    setSelectedSupplier({ id: supplier.id, name: supplier.name });
    setSupplierSearch(supplier.name);
    setSupplierSuggestions([]);
    setPage(1);
  }

  function clearSupplier() {
    setSelectedSupplier(null);
    setSupplierSearch("");
    setSupplierSuggestions([]);
    setPage(1);
  }

  function openCancelConfirm(payment: SupplierPayment) {
    setConfirmPayment(payment);
    setCancelError(null);
  }

  function closeCancelConfirm() {
    if (isCancelling) return;
    setConfirmPayment(null);
    setCancelError(null);
  }

  async function submitCancel() {
    if (!confirmPayment) return;
    setIsCancelling(true);
    setCancelError(null);

    try {
      await cancelSupplierPayment(confirmPayment.id);
      setConfirmPayment(null);
      setToast({ kind: "cancelled", variant: "success" });
      refresh();
    } catch (err: unknown) {
      const message = describeError(err, "Failed to cancel supplier payment");
      setCancelError(message);
    } finally {
      setIsCancelling(false);
    }
  }

  function clearToast() {
    setToast(null);
  }

  return {
    payments,
    total,
    summaryTotal: data?.summary?.totalAmount ?? 0,
    page: data?.meta.page ?? page,
    setPage,
    totalPages,
    statusFilter,
    setStatusFilter: (val: PaymentStatusFilterOption) => {
      setStatusFilter(val);
      setPage(1);
    },
    methodFilter,
    setMethodFilter: (val: PaymentMethodFilterOption) => {
      setMethodFilter(val);
      setPage(1);
    },
    periodFilter,
    setPeriodFilter: (val: PaymentPeriodFilterOption) => {
      setPeriodFilter(val);
      setPage(1);
    },
    periodDate,
    customRange,
    setCustomRange: (from: string, to: string) => {
      setCustomRange({ from, to });
      setPage(1);
    },
    setPeriodDate: (val: string) => {
      setPeriodDate(val);
      setPage(1);
    },
    supplierSearch,
    setSupplierSearch,
    selectedSupplier,
    selectSupplier,
    clearSupplier,
    supplierSuggestions,
    isSearchingSuppliers,
    listStatus,
    listError,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    refresh,
    confirmPayment,
    isCancelling,
    cancelError,
    openCancelConfirm,
    closeCancelConfirm,
    submitCancel,
    toast,
    clearToast,
  };
}
