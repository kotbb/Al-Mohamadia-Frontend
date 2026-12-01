import { useTranslations } from "next-intl";
import { Button } from "./button";

interface ResultsUpdateProps {
  isRefreshing: boolean;
  error: string | null;
  onRetry: () => void;
}

export function ResultsUpdate({ isRefreshing, error, onRetry }: ResultsUpdateProps) {
  const t = useTranslations("shared");

  return (
    <div className="flex min-h-11 items-center text-sm text-text-secondary sm:min-h-9">
      <div className="flex items-center gap-2" role="status">
        {isRefreshing ? (
          <>
            <span
              aria-hidden="true"
              className="size-4 rounded-full border-2 border-border border-t-primary motion-safe:animate-spin"
            />
            {t("updating")}
          </>
        ) : null}
      </div>
      {error !== null ? (
        <div className="flex flex-wrap items-center gap-x-2 text-danger">
          <span role="alert">{error}</span>
          <Button variant="ghost" size="sm" onClick={onRetry}>{t("retry")}</Button>
        </div>
      ) : null}
    </div>
  );
}
