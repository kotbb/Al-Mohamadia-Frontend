"use client";

import { useUrlSearch } from "@/app/modules/shared/hooks/use-url-search";
import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";
import { useListResult } from "@/app/modules/shared/hooks/use-list-result";

import type { AsyncStatus } from "../types/use-inventory.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useState } from "react";
import { getInventoryValuation, getStockList } from "@/app/modules/inventory/services/inventory.service";
import type {
  InventoryValuation,
  ListStockFilters,
  StockListMeta,
  StockListResponse,
  StockListSummary,
  StockStatusFilter,
} from "@/app/modules/inventory/types/inventory.types";
import { listCategories } from "@/app/modules/items/services/categories.service";
import type { Category } from "@/app/modules/items/types/items.types";

const PAGE_SIZE = 5;
const SEARCH_DEBOUNCE_MS = 300;
const INITIAL_SUMMARY: StockListSummary = {
  totalItems: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
  normalStockCount: 0,
};
const INITIAL_META: StockListMeta = {
  page: 1,
  limit: PAGE_SIZE,
  total: 0,
  paginationMode: "categories",
  totalItems: 0,
  totalPages: 1,
};

export function useInventory() {
  const describeError = useApiErrorMessage();
  const [requestedPage, setPage] = useUrlState("page", 1);
  const [categoryId, setCategoryId] = useUrlState<string>("categoryId", "");
  const [statusFilter, setStatusFilter] = useUrlState<StockStatusFilter>("stockStatus", "all");
  const [searchInput, setSearchInput, debouncedSearch] = useUrlSearch("q", "page", SEARCH_DEBOUNCE_MS);

  const [stockRevision, setStockRevision] = useState(0);
  const requestKey = JSON.stringify([requestedPage, categoryId, statusFilter, debouncedSearch, stockRevision]);
  const { data, status: listStatus, hasLoaded, isRefreshing, actionsDisabled, error: listError, accept, fail } =
    useListResult<StockListResponse>(requestKey);

  // Valuation state
  const [valuation, setValuation] = useState<InventoryValuation | null>(null);
  const [valuationStatus, setValuationStatus] = useState<AsyncStatus>("loading");
  const [valuationError, setValuationError] = useState<string | null>(null);
  const [valuationRevision, setValuationRevision] = useState(0);

  // Categories list for dropdown
  const [categories, setCategories] = useState<Category[]>([]);

  // Load categories
  useEffect(() => {
    const controller = new AbortController();
    listCategories(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCategories(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Fetch valuation
  useEffect(() => {
    const controller = new AbortController();
    setValuationStatus("loading");
    setValuationError(null);

    getInventoryValuation(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setValuation(data);
        setValuationStatus("success");
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setValuationStatus("error");
        setValuationError(describeError(err, "Failed to load valuation"));
      });

    return () => controller.abort();
  }, [describeError, valuationRevision]);

  // Fetch stock list
  useEffect(() => {
    const controller = new AbortController();

    const filters: ListStockFilters = {
      page: requestedPage,
      limit: PAGE_SIZE,
      paginationMode: "categories",
    };

    if (categoryId) {
      filters.categoryId = categoryId;
    }

    if (statusFilter !== "all") {
      filters.stockStatus = statusFilter;
    }

    if (debouncedSearch) {
      filters.q = debouncedSearch;
    }

    getStockList(filters, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const responseTotalPages = Math.max(1, res.meta.totalPages ?? Math.ceil(res.meta.total / res.meta.limit));
        const responsePage = Math.min(requestedPage, responseTotalPages);
        if (requestedPage !== responsePage) {
          setPage((current) => (current === requestedPage ? responsePage : current));
          // An out-of-range response cannot replace rows from a valid page.
          if (res.meta.total > 0) return;
        }
        accept({ ...res, meta: { ...res.meta, page: responsePage } });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        fail(describeError(err, "Failed to load stock list"));
      });

    return () => controller.abort();
  }, [requestedPage, categoryId, statusFilter, debouncedSearch, setPage, describeError, accept, fail]);

  const retryStock = useCallback(() => {
    setStockRevision((value) => value + 1);
  }, []);

  const refresh = useCallback(() => {
    retryStock();
    setValuationRevision((value) => value + 1);
  }, [retryStock]);

  const meta = data?.meta ?? INITIAL_META;
  const totalPages = Math.max(1, meta.totalPages ?? Math.ceil(meta.total / meta.limit));

  return {
    items: data?.items ?? [],
    summary: data?.summary ?? INITIAL_SUMMARY,
    meta,
    page: meta.page,
    totalPages,
    setPage,

    categoryId,
    setCategoryId: (id: string) => {
      setCategoryId(id);
      setPage(1);
    },

    statusFilter,
    setStatusFilter: (sf: StockStatusFilter) => {
      setStatusFilter(sf);
      setPage(1);
    },

    searchInput,
    setSearchInput,

    categories,

    listStatus,
    listError,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    retryStock,

    valuation,
    valuationStatus,
    valuationError,

    refresh,
  };
}
