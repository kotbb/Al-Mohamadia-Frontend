"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";
import type { LedgerResource } from "../types/personal-ledger.types";

export function usePersonalLedgerResource<T>(
  load: (signal: AbortSignal) => Promise<T | undefined>,
  delay = 0,
  enabled = true,
  retainFor?: string,
): LedgerResource<T> {
  const t = useTranslations("personalLedger");
  const errorMessage = useApiErrorMessage();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    data: T | null;
    error: string | null;
    load?: typeof load;
    revision?: number;
    scope?: string;
  }>({
    data: null,
    error: null,
  });
  const fallback = t("loadError");

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      load(controller.signal)
        .then((data) => {
          if (!controller.signal.aborted && data !== undefined)
            setState({ data, error: null, load, revision, scope: retainFor });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message = errorMessage(error, fallback);
          setState((previous) => ({
            data: retainFor !== undefined && previous.scope === retainFor ? previous.data : null,
            error: message,
            load,
            revision,
            scope: retainFor,
          }));
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load, delay, revision, errorMessage, fallback, enabled, retainFor]);

  const retry = useCallback(() => setRevision((value) => value + 1), []);
  const sameScope = state.scope === retainFor;
  const current = sameScope && state.load === load && state.revision === revision;
  const hasLoaded = sameScope && retainFor !== undefined && state.data !== null;
  const error = current ? state.error : null;
  return {
    data: current || hasLoaded ? state.data : null,
    loading: !hasLoaded && !current,
    hasLoaded,
    isRefreshing: hasLoaded && !current,
    actionsDisabled: !current || error !== null,
    error,
    retry,
  };
}
