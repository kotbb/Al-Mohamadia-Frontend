"use client";

import { useUrlState } from "@/app/modules/shared/hooks/use-url-state";
import { useListResult } from "@/app/modules/shared/hooks/use-list-result";

import type { ItemsPageFilters, UseItemsPageResult } from "../types/use-items-page.types";
import { useApiErrorMessage } from "@/lib/api/use-api-error-message";

import { useCallback, useEffect, useMemo, useState } from "react";
import { listCategories } from "@/app/modules/items/services/categories.service";
import { listItems } from "@/app/modules/items/services/items.service";
import type { Category, Item } from "@/app/modules/items/types/items.types";

const CATEGORIES_PER_PAGE = 5;
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_ITEMS: Item[] = [];

export function useItemsPage(): UseItemsPageResult {
  const describeError = useApiErrorMessage();
  const [tick, setTick] = useState(0);
  const { data, status, hasLoaded, isRefreshing, actionsDisabled, error, accept, fail } =
    useListResult<{ categories: Category[]; items: Item[] }>(String(tick));
  const categories = data?.categories ?? EMPTY_CATEGORIES;
  const items = data?.items ?? EMPTY_ITEMS;
  const [requestedPage, setPage] = useUrlState("page", 1);

  const [filters, setFilters] = useUrlState<ItemsPageFilters>("", {
    search: "",
    categoryId: "",
    isActive: "all",
  });

  const refresh = useCallback(() => {
    setTick((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([listCategories(controller.signal), listItems(undefined, controller.signal)])
      .then(([categoryList, itemList]) => {
        if (controller.signal.aborted) return;
        accept({
          categories: categoryList.filter((category) => !category.isDeleted),
          items: itemList.filter((item) => !item.isDeleted),
        });
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        fail(describeError(loadError, "Request failed"));
      });

    return () => controller.abort();
  }, [accept, describeError, fail]);

  const filteredItems = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return items.filter((item) => {
      if (filters.categoryId && item.category.id !== filters.categoryId) {
        return false;
      }
      if (filters.isActive === "active" && !item.isActive) return false;
      if (filters.isActive === "inactive" && item.isActive) return false;
      if (!search) return true;
      return item.name.toLowerCase().includes(search);
    });
  }, [items, filters]);

  const groupedItems = useMemo(() => {
    const categoryMap = new Map(categories.map((category) => [category.id, category]));
    // The categories API supplies oldest-first creation order with ID ties.
    const categoryOrder = new Map(categories.map((category, index) => [category.id, index]));
    const groups = new Map<string, Item[]>();

    for (const item of filteredItems) {
      const categoryId = item.category.id;
      const existing = groups.get(categoryId) ?? [];
      existing.push(item);
      groups.set(categoryId, existing);
    }

    return Array.from(groups.entries())
      .map(([categoryId, groupItems]) => {
        const category =
          categoryMap.get(categoryId) ??
          ({
            id: categoryId,
            name: groupItems[0]?.category.name ?? categoryId,
            isActive: true,
            isDeleted: false,
          } satisfies Category);
        return { category, items: groupItems };
      })
      .sort(
        (a, b) =>
          (categoryOrder.get(a.category.id) ?? Number.MAX_SAFE_INTEGER) -
            (categoryOrder.get(b.category.id) ?? Number.MAX_SAFE_INTEGER) || a.category.id.localeCompare(b.category.id),
      );
  }, [categories, filteredItems]);

  const setSearch = useCallback(
    (value: string) => {
      setPage(1);
      setFilters((current) => ({ ...current, search: value }));
    },
    [setFilters, setPage],
  );

  const setCategoryId = useCallback(
    (value: string) => {
      setPage(1);
      setFilters((current) => ({ ...current, categoryId: value }));
    },
    [setFilters, setPage],
  );

  const setIsActive = useCallback(
    (value: ItemsPageFilters["isActive"]) => {
      setPage(1);
      setFilters((current) => ({ ...current, isActive: value }));
    },
    [setFilters, setPage],
  );

  const totalPages = Math.max(1, Math.ceil(groupedItems.length / CATEGORIES_PER_PAGE));
  const page = Math.max(1, Math.min(requestedPage, totalPages));

  return {
    categories,
    totalItems: items.length,
    groupedItems: groupedItems.slice((page - 1) * CATEGORIES_PER_PAGE, page * CATEGORIES_PER_PAGE),
    page,
    totalPages,
    setPage,
    status,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    error,
    refresh,
    filters,
    setSearch,
    setCategoryId,
    setIsActive,
  };
}
