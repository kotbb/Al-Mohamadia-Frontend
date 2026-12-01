"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlAccountFilter } from "@/app/modules/shared/hooks/use-url-account-filter";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import type {
  PaymentStatusFilterOption,
  PaymentMethodFilterOption,
  PaymentPeriodFilterOption,
  PaymentsToastState,
} from "../types/use-payments.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { getCustomer, listCustomers } from "@/app/modules/customers/services/customers.service";
import type { Customer } from "@/app/modules/customers/types/customers.types";
import { todayIsoDate } from "@/app/modules/invoices/utils/format-invoice-date";
import { cancelPayment, listPayments } from "@/app/modules/payments/services/payments.service";
import type { Payment, PaymentListResponse } from "@/app/modules/payments/types/payments.types";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function usePayments() {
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

  // Customer filter state
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useUrlAccountFilter("customerId", getCustomer);
  const selectedAccountId = selectedCustomer?.id;
  const [customerSuggestions, setCustomerSuggestions] = useState<Customer[]>([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);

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
    useListResult<PaymentListResponse>(requestKey);

  // Cancel flow
  const [confirmPayment, setConfirmPayment] = useState<Payment | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [toast, setToast] = useState<PaymentsToastState | null>(null);

  // Debounce customer autocomplete search
  useEffect(() => {
    if (!customerSearch.trim() || selectedCustomer) {
      setCustomerSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearchingCustomers(true);
      listCustomers({ q: customerSearch.trim(), isActive: true, page: 1, limit: 5 }, controller.signal)
        .then((res) => {
          setCustomerSuggestions(res.items);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCustomerSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsSearchingCustomers(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [customerSearch, selectedCustomer]);

  const refresh = useCallback(() => {
    setTick((prev) => prev + 1);
  }, []);

  // Fetch payments list
  useEffect(() => {
    const controller = new AbortController();

    listPayments(
      {
        type: "all",
        customerId: selectedAccountId,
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
        if (!controller.signal.aborted) fail(describeError(error, "Failed to load payments"));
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

  function selectCustomer(customer: Customer) {
    setSelectedCustomer({ id: customer.id, name: customer.name });
    setCustomerSearch(customer.name);
    setCustomerSuggestions([]);
    setPage(1);
  }

  function clearCustomer() {
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerSuggestions([]);
    setPage(1);
  }

  function openCancelConfirm(payment: Payment) {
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
      await cancelPayment(confirmPayment.id);
      setConfirmPayment(null);
      setToast({ kind: "cancelled", variant: "success" });
      refresh();
    } catch (err: unknown) {
      const message = describeError(err, "Failed to cancel payment");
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
    customerSearch,
    setCustomerSearch,
    selectedCustomer,
    selectCustomer,
    clearCustomer,
    customerSuggestions,
    isSearchingCustomers,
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
