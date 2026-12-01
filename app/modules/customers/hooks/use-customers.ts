"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlSearch } from "@/app/modules/shared/hooks/use-url-search";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import { isOptionalMobile, normalizeMobile } from "@/app/modules/shared/utils/egyptian-mobile";
import { isSignedMoneyAmount } from "@/app/modules/shared/utils/money-validation";
import { useTranslations } from "next-intl";

import type { DebtFilter, CustomersToastState, CustomersConfirmKind } from "../types/use-customers.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useRef, useCallback, useEffect, useState } from "react";
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  mergeCustomers,
  updateCustomer,
} from "@/app/modules/customers/services/customers.service";
import type { Customer, CustomerListResponse } from "@/app/modules/customers/types/customers.types";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function useCustomers(options?: { initialDebtFilter?: DebtFilter }) {
  const describeError = useApiErrorMessage();
  const shared = useTranslations("shared");
  const account = useTranslations("accountDetails");
  const [page, setPage] = useUrlState("page", 1);
  const [debtFilter, setDebtFilter] = useUrlState<DebtFilter>("hasDebt", options?.initialDebtFilter ?? "all");
  const [searchInput, setSearchInput, debouncedQ] = useUrlSearch("q", "page", SEARCH_DEBOUNCE_MS);
  const [tick, setTick] = useState(0);

  const requestKey = JSON.stringify([debouncedQ, debtFilter, page, tick]);
  const { data, status: listStatus, hasLoaded, isRefreshing, actionsDisabled, error: listError, accept, fail } =
    useListResult<CustomerListResponse>(requestKey);

  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [originalPhone, setOriginalPhone] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formBalance, setFormBalance] = useState("");
  const [originalBalance, setOriginalBalance] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);
  const [mergeOptions, setMergeOptions] = useState<Customer[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const [toast, setToast] = useState<CustomersToastState | null>(null);
  const [confirmKind, setConfirmKind] = useState<CustomersConfirmKind>(null);
  const [confirmCustomer, setConfirmCustomer] = useState<Customer | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const hasDebt = debtFilter === "hasDebt" ? true : undefined;

    listCustomers({ q: debouncedQ || undefined, hasDebt, page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) accept(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) fail(describeError(error, "Request failed"));
      });

    return () => controller.abort();
  }, [debouncedQ, debtFilter, page, accept, fail, describeError]);

  const clearToast = useCallback(() => setToast(null), []);

  const resetForm = useCallback(() => {
    setFormName("");
    setFormPhone("");
    setOriginalPhone("");
    setFormAddress("");
    setFormBalance("");
    setFormError(null);
    setEditingId(null);
  }, []);

  const lastOpenedForm = useRef<Customer | null>(null);
  const openCreate = useCallback(() => {
    lastOpenedForm.current = null;
    resetForm();
    setFormMode("create");
    setIsFormOpen(true);
  }, [resetForm]);

  const openEdit = useCallback((customer: Customer) => {
    lastOpenedForm.current = customer;
    setFormMode("edit");
    setEditingId(customer.id);
    setFormName(customer.name);
    setFormPhone(customer.phone ?? "");
    setOriginalPhone(customer.phone ?? "");
    setFormAddress(customer.address ?? "");
    setFormBalance(String(customer.balance));
    setOriginalBalance(customer.balance);
    setFormError(null);
    setIsFormOpen(true);
  }, []);

  const closeForm = useCallback(() => {
    if (isSaving) return;
    setIsFormOpen(false);
    resetForm();
  }, [isSaving, resetForm]);

  const submitForm = useCallback(async () => {
    const name = formName.trim();
    const phone = normalizeMobile(formPhone);
    if (formPhone !== originalPhone && !isOptionalMobile(formPhone)) {
      setFormError(shared("invalidEgyptianMobile"));
      return;
    }
    if (!name) {
      setFormError(account("nameRequired"));
      return;
    }

    setIsSaving(true);
    setFormError(null);
    setToast(null);
    try {
      const address = formAddress.trim();
      const balanceValue = formMode === "create" && !formBalance.trim() ? undefined : Number(formBalance);
      const balanceChanged = formMode === "create" || balanceValue !== originalBalance;
      if (balanceValue !== undefined && (!formBalance.trim() || !isSignedMoneyAmount(balanceValue))) {
        setFormError(account("invalidBalance"));
        return;
      }
      if (formMode === "create") {
        await createCustomer({
          name,
          phone: formPhone === originalPhone ? undefined : phone || null,
          address: address || undefined,
          ...(balanceChanged && balanceValue !== undefined ? { balance: balanceValue } : {}),
        });
        setToast({ kind: "created", variant: "success" });
      } else if (editingId) {
        await updateCustomer(editingId, {
          name,
          phone: formPhone === originalPhone ? undefined : phone || null,
          address: address,
          ...(balanceChanged && balanceValue !== undefined ? { balance: balanceValue } : {}),
        });
        setToast({ kind: "updated", variant: "success" });
      }
      setIsFormOpen(false);
      resetForm();
      refresh();
    } catch (error: unknown) {
      const message = describeError(error, "Save failed");
      setFormError(message);
    } finally {
      setIsSaving(false);
    }
  }, [
    formMode,
    editingId,
    formName,
    formPhone,
    originalPhone,
    shared,
    account,
    formAddress,
    formBalance,
    originalBalance,
    refresh,
    resetForm,
  ]);

  const lastMergeTarget = useRef<string | undefined>(undefined);
  const openMerge = useCallback(async (preselectedTargetId?: string) => {
    lastMergeTarget.current = preselectedTargetId;
    setMergeError(null);
    setMergeSourceIds([]);
    setMergeTargetId(preselectedTargetId ?? "");
    setIsMergeOpen(true);
    try {
      const result = await listCustomers({ page: 1, limit: 100 });
      setMergeOptions(result.items);
    } catch (error: unknown) {
      const message = describeError(error, "Could not load customers");
      setMergeError(message);
    }
  }, []);

  const closeMerge = useCallback(() => {
    if (isMerging) return;
    setIsMergeOpen(false);
    setMergeTargetId("");
    setMergeSourceIds([]);
    setMergeError(null);
  }, [isMerging]);

  const toggleMergeSource = useCallback((id: string) => {
    setMergeSourceIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }, []);

  const submitMerge = useCallback(
    async (phone?: string | null) => {
      if (!mergeTargetId || mergeSourceIds.length === 0) {
        setMergeError("Select a main customer and at least one duplicate");
        return;
      }
      if (mergeSourceIds.includes(mergeTargetId)) {
        setMergeError("Main customer cannot be in the duplicates list");
        return;
      }

      setIsMerging(true);
      setMergeError(null);
      try {
        await mergeCustomers({
          targetId: mergeTargetId,
          sourceIds: mergeSourceIds,
          phone,
        });
        setToast({ kind: "merged", variant: "success" });
        setIsMergeOpen(false);
        setMergeTargetId("");
        setMergeSourceIds([]);
        refresh();
      } catch (error: unknown) {
        const message = describeError(error, "Merge failed");
        setMergeError(message);
      } finally {
        setIsMerging(false);
      }
    },
    [mergeTargetId, mergeSourceIds, refresh],
  );

  const openDeactivateConfirm = useCallback((customer: Customer) => {
    setConfirmError(null);
    setConfirmCustomer(customer);
    setConfirmKind("deactivate");
  }, []);

  const openActivateConfirm = useCallback((customer: Customer) => {
    setConfirmError(null);
    setConfirmCustomer(customer);
    setConfirmKind("activate");
  }, []);

  const openDeleteConfirm = useCallback((customer: Customer) => {
    setConfirmError(null);
    setConfirmCustomer(customer);
    setConfirmKind("delete");
  }, []);

  const closeConfirm = useCallback(() => {
    if (isConfirming) return;
    setConfirmKind(null);
    setConfirmCustomer(null);
    setConfirmError(null);
  }, [isConfirming]);

  const submitConfirm = useCallback(async () => {
    if (!confirmCustomer || !confirmKind) return;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      if (confirmKind === "delete") {
        await deleteCustomer(confirmCustomer.id);
        setToast({ kind: "deleted", variant: "danger" });
      } else {
        const nextActive = confirmKind === "activate";
        await updateCustomer(confirmCustomer.id, { isActive: nextActive });
        setToast(nextActive ? { kind: "activated", variant: "success" } : { kind: "deactivated", variant: "danger" });
      }
      setConfirmKind(null);
      setConfirmCustomer(null);
      refresh();
    } catch (error: unknown) {
      const message = describeError(error, "Action failed");
      setConfirmError(message);
    } finally {
      setIsConfirming(false);
    }
  }, [confirmCustomer, confirmKind, refresh]);

  const setDebtFilterAndResetPage = useCallback(
    (value: DebtFilter) => {
      setDebtFilter(value);
      setPage(1);
    },
    [setDebtFilter, setPage],
  );

  const customers = data?.items ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return {
    restoreMerge: () => {
      void openMerge(lastMergeTarget.current);
    },
    restoreForm: () => (lastOpenedForm.current ? openEdit(lastOpenedForm.current) : openCreate()),
    customers,
    totalDebt: data?.summary?.totalDebt ?? 0,
    debtorCount: data?.summary?.debtorCount ?? 0,
    page: data?.meta.page ?? page,
    totalPages,
    total,
    setPage,
    debtFilter,
    setDebtFilter: setDebtFilterAndResetPage,
    searchInput,
    setSearchInput,
    listStatus,
    listError,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    refresh,
    formMode,
    isFormOpen,
    openCreate,
    openEdit,
    closeForm,
    formName,
    setFormName,
    formPhone,
    originalPhone,
    setFormPhone,
    formAddress,
    setFormAddress,
    formBalance,
    setFormBalance,
    isSaving,
    formError,
    submitForm,
    isMergeOpen,
    openMerge,
    closeMerge,
    mergeTargetId,
    setMergeTargetId,
    mergeSourceIds,
    toggleMergeSource,
    mergeOptions,
    isMerging,
    mergeError,
    submitMerge,
    toast,
    clearToast,
    confirmKind,
    confirmCustomer,
    isConfirming,
    confirmError,
    openDeactivateConfirm,
    openActivateConfirm,
    openDeleteConfirm,
    closeConfirm,
    submitConfirm,
  };
}
