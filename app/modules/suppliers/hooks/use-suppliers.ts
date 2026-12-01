"use client";

import { useListResult } from "@/app/modules/shared/hooks/use-list-result";
import { useUrlSearch } from "@/app/modules/shared/hooks/use-url-search";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";

import { isOptionalMobile, normalizeMobile } from "@/app/modules/shared/utils/egyptian-mobile";
import { isSignedMoneyAmount } from "@/app/modules/shared/utils/money-validation";
import { useTranslations } from "next-intl";

import type { DebtFilter, SuppliersToastState, SuppliersConfirmKind } from "../types/use-suppliers.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useRef, useCallback, useEffect, useState } from "react";
import {
  createSupplier,
  deleteSupplier,
  listSuppliers,
  mergeSuppliers,
  updateSupplier,
} from "@/app/modules/suppliers/services/suppliers.service";
import type { Supplier, SupplierListResponse } from "@/app/modules/suppliers/types/suppliers.types";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

export function useSuppliers() {
  const describeError = useApiErrorMessage();
  const shared = useTranslations("shared");
  const account = useTranslations("accountDetails");
  const [page, setPage] = useUrlState("page", 1);
  const [debtFilter, setDebtFilter] = useUrlState<DebtFilter>("hasDebt", "all");
  const [searchInput, setSearchInput, debouncedQ] = useUrlSearch("q", "page", SEARCH_DEBOUNCE_MS);
  const [tick, setTick] = useState(0);

  const requestKey = JSON.stringify([debouncedQ, debtFilter, page, tick]);
  const { data, status: listStatus, hasLoaded, isRefreshing, actionsDisabled, error: listError, accept, fail } =
    useListResult<SupplierListResponse>(requestKey);

  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [originalPhone, setOriginalPhone] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formAmountOwed, setFormAmountOwed] = useState("");
  const [originalBalance, setOriginalBalance] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);
  const [mergeOptions, setMergeOptions] = useState<Supplier[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const [toast, setToast] = useState<SuppliersToastState | null>(null);
  const [confirmKind, setConfirmKind] = useState<SuppliersConfirmKind>(null);
  const [confirmSupplier, setConfirmSupplier] = useState<Supplier | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const hasDebt = debtFilter === "hasDebt" ? true : undefined;

    listSuppliers(
      {
        q: debouncedQ || undefined,
        hasDebt,
        page,
        limit: PAGE_SIZE,
      },
      controller.signal,
    )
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
    setFormAmountOwed("");
    setFormError(null);
    setEditingId(null);
  }, []);

  const lastOpenedForm = useRef<Supplier | null>(null);
  const openCreate = useCallback(() => {
    lastOpenedForm.current = null;
    resetForm();
    setFormMode("create");
    setIsFormOpen(true);
  }, [resetForm]);

  const openEdit = useCallback((supplier: Supplier) => {
    lastOpenedForm.current = supplier;
    setFormMode("edit");
    setEditingId(supplier.id);
    setFormName(supplier.name);
    setFormPhone(supplier.phone ?? "");
    setOriginalPhone(supplier.phone ?? "");
    setFormAddress(supplier.address ?? "");
    setFormAmountOwed(String(supplier.amountOwed));
    setOriginalBalance(supplier.amountOwed);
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
      const balanceValue = formMode === "create" && !formAmountOwed.trim() ? undefined : Number(formAmountOwed);
      const balanceChanged = formMode === "create" || balanceValue !== originalBalance;
      if (balanceValue !== undefined && (!formAmountOwed.trim() || !isSignedMoneyAmount(balanceValue))) {
        setFormError(account("invalidBalance"));
        return;
      }
      if (formMode === "create") {
        await createSupplier({
          name,
          phone: formPhone === originalPhone ? undefined : phone || null,
          address: address || undefined,
          ...(balanceChanged && balanceValue !== undefined ? { amountOwed: balanceValue } : {}),
        });
        setToast({ kind: "created", variant: "success" });
      } else if (editingId) {
        await updateSupplier(editingId, {
          name,
          phone: formPhone === originalPhone ? undefined : phone || null,
          address: address,
          ...(balanceChanged && balanceValue !== undefined ? { amountOwed: balanceValue } : {}),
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
    formAmountOwed,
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
      const result = await listSuppliers({ page: 1, limit: 100 });
      setMergeOptions(result.items);
    } catch (error: unknown) {
      const message = describeError(error, "Could not load suppliers");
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
        setMergeError("Select a main supplier and at least one duplicate");
        return;
      }
      if (mergeSourceIds.includes(mergeTargetId)) {
        setMergeError("Main supplier cannot be in the duplicates list");
        return;
      }

      setIsMerging(true);
      setMergeError(null);
      try {
        await mergeSuppliers({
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

  const openDeactivateConfirm = useCallback((supplier: Supplier) => {
    setConfirmError(null);
    setConfirmSupplier(supplier);
    setConfirmKind("deactivate");
  }, []);

  const openActivateConfirm = useCallback((supplier: Supplier) => {
    setConfirmError(null);
    setConfirmSupplier(supplier);
    setConfirmKind("activate");
  }, []);

  const openDeleteConfirm = useCallback((supplier: Supplier) => {
    setConfirmError(null);
    setConfirmSupplier(supplier);
    setConfirmKind("delete");
  }, []);

  const closeConfirm = useCallback(() => {
    if (isConfirming) return;
    setConfirmKind(null);
    setConfirmSupplier(null);
    setConfirmError(null);
  }, [isConfirming]);

  const submitConfirm = useCallback(async () => {
    if (!confirmSupplier || !confirmKind) return;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      if (confirmKind === "delete") {
        await deleteSupplier(confirmSupplier.id);
        setToast({ kind: "deleted", variant: "danger" });
      } else {
        const nextActive = confirmKind === "activate";
        await updateSupplier(confirmSupplier.id, { isActive: nextActive });
        setToast(nextActive ? { kind: "activated", variant: "success" } : { kind: "deactivated", variant: "danger" });
      }
      setConfirmKind(null);
      setConfirmSupplier(null);
      refresh();
    } catch (error: unknown) {
      const message = describeError(error, "Action failed");
      setConfirmError(message);
    } finally {
      setIsConfirming(false);
    }
  }, [confirmSupplier, confirmKind, refresh]);

  const setDebtFilterAndResetPage = useCallback(
    (value: DebtFilter) => {
      setDebtFilter(value);
      setPage(1);
    },
    [setDebtFilter, setPage],
  );

  const suppliers = data?.items ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return {
    restoreMerge: () => {
      void openMerge(lastMergeTarget.current);
    },
    restoreForm: () => (lastOpenedForm.current ? openEdit(lastOpenedForm.current) : openCreate()),
    suppliers,
    totalOwed: data?.summary?.totalOwed ?? 0,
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
    formAmountOwed,
    setFormAmountOwed,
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
    confirmSupplier,
    isConfirming,
    confirmError,
    openDeactivateConfirm,
    openActivateConfirm,
    openDeleteConfirm,
    closeConfirm,
    submitConfirm,
  };
}
