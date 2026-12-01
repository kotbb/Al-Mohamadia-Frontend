"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { cancelPayment, listPayments } from "@/app/modules/payments/services/payments.service";
import type { Payment, PaymentListResponse } from "@/app/modules/payments/types/payments.types";

const PAGE_SIZE = 10;

export function useCustomerPayments(customerId: string) {
  const describeError = useApiErrorMessage();
  const [page, setPage] = useUrlState("paymentPage", 1);
  const [tick, setTick] = useState(0);

  const requestKey = JSON.stringify([customerId, page, tick]);
  const { data, status, hasLoaded, isRefreshing, actionsDisabled, error, accept, fail } =
    useListResult<PaymentListResponse>(requestKey, customerId);

  const [confirmPayment, setConfirmPayment] = useState<Payment | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!customerId) return;

    const controller = new AbortController();

    listPayments(
      {
        customerId,
        status: "all",
        type: "all",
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
  }, [customerId, page, accept, fail, describeError]);

  const payments = data?.items ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function openCancelConfirm(payment: Payment) {
    setConfirmPayment(payment);
    setCancelError(null);
  }

  function closeCancelConfirm() {
    if (isCancelling) return;
    setConfirmPayment(null);
    setCancelError(null);
  }

  async function submitCancel(onSuccess?: () => void) {
    if (!confirmPayment) return;
    setIsCancelling(true);
    setCancelError(null);

    try {
      await cancelPayment(confirmPayment.id);
      setConfirmPayment(null);
      refresh();
      onSuccess?.();
    } catch (err: unknown) {
      const message = describeError(err, "Failed to cancel payment");
      setCancelError(message);
    } finally {
      setIsCancelling(false);
    }
  }

  return {
    payments,
    total,
    page: data?.meta.page ?? page,
    setPage,
    totalPages,
    status,
    error,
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
  };
}
