"use client";

import { useCallback, useState } from "react";

interface ListRequest {
  key: string;
  scope: string;
}

interface ListResultState<T> {
  request: ListRequest;
  data: T | null;
  error: string | null;
  status: "loading" | "success" | "error";
}

/** Keep the last successful snapshot while a replacement is loading or has failed. */
export function useListResult<T>(requestKey: string, scopeKey = "") {
  const [state, setState] = useState<ListResultState<T>>(() => ({
    request: { key: requestKey, scope: scopeKey },
    data: null,
    error: null,
    status: "loading",
  }));
  const request = state.request;
  if (request.key !== requestKey || request.scope !== scopeKey) {
    setState({
      request: { key: requestKey, scope: scopeKey },
      data: request.scope === scopeKey ? state.data : null,
      error: null,
      status: "loading",
    });
  }

  const accept = useCallback((data: T) => {
    setState((current) => current.request === request
      ? { ...current, data, error: null, status: "success" }
      : current);
  }, [request]);
  const fail = useCallback((error: string) => {
    setState((current) => current.request === request
      ? { ...current, error, status: "error" }
      : current);
  }, [request]);

  const hasLoaded = state.data !== null;
  return {
    data: state.data,
    status: state.status,
    hasLoaded,
    isRefreshing: hasLoaded && state.status === "loading",
    actionsDisabled: state.status !== "success",
    error: state.error,
    accept,
    fail,
  };
}
