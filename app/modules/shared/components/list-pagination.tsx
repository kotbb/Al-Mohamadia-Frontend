"use client";

import { useTranslations } from "next-intl";
import { Button } from "./button";

interface ListPaginationProps {
  page: number;
  totalPages: number;
  pageLabel?: string;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}

export function ListPagination({
  page,
  totalPages,
  pageLabel,
  disabled = false,
  onPageChange,
}: ListPaginationProps) {
  const t = useTranslations("shared");

  if (totalPages <= 1) return null;

  return (
    <nav aria-label={t("pagination")} className="flex items-center justify-center gap-3">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {t("prevPage")}
      </Button>
      <span className="text-sm text-text-secondary" aria-live="polite">
        {pageLabel ?? t("pageOf", { page, totalPages })}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        {t("nextPage")}
      </Button>
    </nav>
  );
}
