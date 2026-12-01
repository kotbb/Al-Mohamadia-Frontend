"use client";

import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";
import { useListResult } from "@/app/modules/shared/hooks/use-list-result";

import type { ListStatus, UseAuditLogsOptions } from "../types/use-audit-logs.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { listAuditLogs } from "@/app/modules/audit/services/audit.service";
import type { AuditLogListResponse } from "@/app/modules/audit/types/audit.types";
import { actionsForViewer } from "@/app/modules/audit/utils/audit-catalog";

const PAGE_SIZE = 10;

export function useAuditLogs({ lockedEntityType, entityId, initialAction = "" }: UseAuditLogsOptions = {}) {
  const describeError = useApiErrorMessage();
  const scope = entityId || lockedEntityType ? "audit" : "";
  const { user, isSuperAdmin } = useAuth();
  const [page, setPage] = useUrlState(scope ? "auditPage" : "page", 1);

  const [userId, setUserIdState] = useUrlState(scope ? "auditUserId" : "userId", "");
  const [action, setActionState] = useUrlState(scope ? "auditAction" : "action", initialAction);
  const [entityTypeFilter, setEntityTypeState] = useUrlState(
    scope ? "auditEntityType" : "entityType",
    lockedEntityType ?? "",
  );
  const entityType = lockedEntityType ?? entityTypeFilter;
  const [from, setFromState] = useUrlState(scope ? "auditFrom" : "from", "");
  const [to, setToState] = useUrlState(scope ? "auditTo" : "to", "");

  const [tick, setTick] = useState(0);

  const dateOrderInvalid = Boolean(from && to && from > to);
  const requestKey = JSON.stringify([userId, action, entityType, from, to, page, tick]);
  const scopeKey = JSON.stringify([user?.id, lockedEntityType, entityId, initialAction, isSuperAdmin]);
  const { data, status, hasLoaded, isRefreshing, actionsDisabled, error, accept, fail } =
    useListResult<AuditLogListResponse>(requestKey, scopeKey);
  const totalPages = Math.max(1, Math.ceil((data?.meta.total ?? 0) / PAGE_SIZE));
  const listStatus: ListStatus = hasLoaded || dateOrderInvalid ? "success" : status;

  const resetPage = useCallback(() => {
    setPage(1);
  }, [setPage]);

  const setUserId = useCallback(
    (value: string) => {
      setUserIdState(value);
      resetPage();
    },
    [resetPage, setUserIdState],
  );

  const setAction = useCallback(
    (value: string) => {
      setActionState(value);
      resetPage();
    },
    [resetPage, setActionState],
  );

  const setEntityType = useCallback(
    (value: string) => {
      if (lockedEntityType) return;
      setEntityTypeState(value);
      setActionState((current) => {
        if (!current || !value) return current;
        return actionsForViewer(value, isSuperAdmin).includes(current) ? current : "";
      });
      resetPage();
    },
    [isSuperAdmin, lockedEntityType, resetPage, setActionState, setEntityTypeState],
  );

  const setFrom = useCallback(
    (value: string) => {
      setFromState(value);
      if (value && to && value > to) return;
      resetPage();
    },
    [resetPage, to, setFromState],
  );

  const setTo = useCallback(
    (value: string) => {
      setToState(value);
      if (from && value && from > value) return;
      resetPage();
    },
    [from, resetPage, setToState],
  );

  const refresh = useCallback(() => {
    setTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (dateOrderInvalid) return;

    const controller = new AbortController();

    listAuditLogs(
      {
        userId: userId || undefined,
        action: action || undefined,
        entityType: entityType || undefined,
        entityId: entityId || undefined,
        from: from || undefined,
        to: to || undefined,
        page,
        limit: PAGE_SIZE,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) accept(result);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        fail(describeError(err, "Failed to load audit logs"));
      });

    return () => controller.abort();
  }, [userId, action, entityType, entityId, from, to, page, dateOrderInvalid, accept, fail, describeError]);

  const hasActiveFilters = Boolean(userId || action || entityId || (!lockedEntityType && entityType) || from || to);

  return {
    logs: data?.items ?? [],
    page: data?.meta.page ?? page,
    setPage,
    totalPages,
    userId,
    setUserId,
    action,
    setAction,
    entityType,
    setEntityType,
    entityTypeLocked: Boolean(lockedEntityType),
    from,
    setFrom,
    to,
    setTo,
    dateOrderInvalid,
    listStatus,
    listError: dateOrderInvalid ? null : error,
    hasLoaded,
    isRefreshing: !dateOrderInvalid && isRefreshing,
    actionsDisabled: dateOrderInvalid || actionsDisabled,
    refresh,
    hasActiveFilters,
  };
}
