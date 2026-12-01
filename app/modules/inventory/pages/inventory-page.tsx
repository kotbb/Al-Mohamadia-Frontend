"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/app/layout/app-shell";
import { useAuditHistory } from "@/app/modules/audit/hooks/use-audit-history";
import { useInventory } from "@/app/modules/inventory/hooks/use-inventory";
import { InventoryKpiCards } from "@/app/modules/inventory/components/inventory-kpi-cards";
import { StockFilters } from "@/app/modules/inventory/components/stock-filters";
import { StockTable } from "@/app/modules/inventory/components/stock-table";
import { StockAdjustmentModal } from "@/app/modules/inventory/components/stock-adjustment-modal";
import { ReorderThresholdModal } from "@/app/modules/inventory/components/reorder-threshold-modal";
import { CategoryValuationModal } from "@/app/modules/inventory/components/category-valuation-modal";
import { Toast } from "@/app/modules/shared/components/toast";
import { Button } from "@/app/modules/shared/components/button";
import { ErrorState } from "@/app/modules/shared/components/error-state";
import { ResultsUpdate } from "@/app/modules/shared/components/results-update";
import type { StockItem } from "@/app/modules/inventory/types/inventory.types";

export function InventoryPage() {
  const t = useTranslations("inventory");
  const tShared = useTranslations("shared");
  const lastAdjust = useRef<StockItem | null>(null);
  const lastThreshold = useRef<StockItem | null>(null);
  const history = useAuditHistory({
    entityType: "Item",
    defaultAction: "stock_adjusted",
  });
  const itemHistory = useAuditHistory({ entityType: "Item" });

  const {
    items,
    summary,
    meta: stockMeta,
    page: stockPage,
    totalPages: stockTotalPages,
    setPage: setStockPage,
    categoryId,
    setCategoryId,
    statusFilter,
    setStatusFilter,
    searchInput,
    setSearchInput,
    categories,
    listStatus: stockListStatus,
    listError: stockListError,
    hasLoaded,
    isRefreshing,
    actionsDisabled,
    retryStock,
    valuation,
    refresh: refreshStock,
  } = useInventory();

  const [isCategoryValuationOpen, setIsCategoryValuationOpen] = useState(false);
  const [selectedAdjustItem, setSelectedAdjustItem] = useState<StockItem | null>(null);
  const [selectedThresholdItem, setSelectedThresholdItem] = useState<StockItem | null>(null);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string>("");
  const [toastOpen, setToastOpen] = useState(false);
  const [toastVariant, setToastVariant] = useState<"success" | "danger">("success");

  const showToast = (message: string, variant: "success" | "danger" = "success") => {
    setToastMessage(message);
    setToastVariant(variant);
    setToastOpen(true);
  };

  const handleAdjustSuccess = (msg?: string) => {
    refreshStock();
    showToast(msg || t("adjustSuccess"));
  };

  const handleThresholdSuccess = (msg?: string) => {
    refreshStock();
    showToast(msg || t("thresholdSuccess"));
  };

  return (
    <AppShell
      title={t("title")}
      subtitle={t("subtitle")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {history.button}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-10 rounded-lg px-3.5 text-sm inline-flex items-center gap-2"
            onClick={() => setIsCategoryValuationOpen(true)}
          >
            <LayersIcon className="h-4 w-4 shrink-0 text-text-secondary" />
            <span>{t("viewCategoryBreakdown")}</span>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {history.modal}
        {itemHistory.modal}
        {/* KPI Summary Cards */}
        <InventoryKpiCards valuation={valuation} summary={summary} onSelectStatusFilter={setStatusFilter} />

        <div className="flex flex-col gap-4">
          <StockFilters
            searchInput={searchInput}
            onSearchChange={setSearchInput}
            categoryId={categoryId}
            onCategoryChange={setCategoryId}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            categories={categories}
            summary={summary}
          />

          <div>
            {hasLoaded ? <ResultsUpdate isRefreshing={isRefreshing} error={stockListError} onRetry={retryStock} /> : null}
            {!hasLoaded && stockListStatus === "error" ? (
              <ErrorState
                title={tShared("errorTitle")}
                message={stockListError ?? undefined}
                retryLabel={t("retry")}
                onRetry={retryStock}
              />
            ) : (
              <div aria-busy={isRefreshing}>
                <StockTable
                  items={items}
                  isLoading={!hasLoaded && stockListStatus === "loading"}
                  actionsDisabled={actionsDisabled}
                  page={stockPage}
                  totalPages={stockTotalPages}
                  totalCategories={stockMeta.total}
                  onPageChange={setStockPage}
                  onAdjustStock={setSelectedAdjustItem}
                  onUpdateThreshold={setSelectedThresholdItem}
                  onViewAdjustmentsForItem={(item) => itemHistory.openRecord(item.id, item.name)}
                />
              </div>
            )}
          </div>
        </div>

        {/* Modals */}
        <CategoryValuationModal
          isOpen={isCategoryValuationOpen}
          onClose={() => setIsCategoryValuationOpen(false)}
          onRestore={() => setIsCategoryValuationOpen(true)}
          categories={valuation?.categories || []}
        />

        <StockAdjustmentModal
          isOpen={selectedAdjustItem !== null}
          onClose={() => {
            lastAdjust.current = selectedAdjustItem;
            setSelectedAdjustItem(null);
          }}
          onRestore={() => setSelectedAdjustItem(lastAdjust.current)}
          item={selectedAdjustItem}
          onSuccess={handleAdjustSuccess}
        />

        <ReorderThresholdModal
          isOpen={selectedThresholdItem !== null}
          onClose={() => {
            lastThreshold.current = selectedThresholdItem;
            setSelectedThresholdItem(null);
          }}
          onRestore={() => setSelectedThresholdItem(lastThreshold.current)}
          item={selectedThresholdItem}
          onSuccess={handleThresholdSuccess}
        />

        {/* Toast Feedback */}
        <Toast open={toastOpen} message={toastMessage} variant={toastVariant} onClose={() => setToastOpen(false)} />
      </div>
    </AppShell>
  );
}

function LayersIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}
