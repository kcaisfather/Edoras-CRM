"use client";

import { useId, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, Info } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { VisionListPagination } from "@/components/ui/vision-list-pagination";
import { apiErrorCode } from "@/lib/api/errors";
import {
  DEFAULT_STORE_GROUP,
  STORE_GROUP_FILTERS,
  STORE_PLATFORM_FILTERS,
  parseStoreSubscriptionQuery,
  type StoreGroupFilter,
  type StorePlatformFilter,
  type StoreSubscriptionQuery,
} from "@/lib/domain/individual/store-subscriptions";
import { useUrlParamsSetter } from "@/lib/hooks/use-url-param";
import { cn } from "@/lib/utils";
import { useStoreSubscriptions } from "../queries";
import { StoreSubscriptionsTable } from "./StoreSubscriptionsTable";

/** URL parametreleri (Web ödemeleri sekmesinin `month` / `state` parametreleriyle çakışmasın diye ayrı adlar). */
const PARAM = { group: "sgroup", platform: "platform", sandbox: "sandbox", page: "spage" } as const;

/** URL → sorgu; bozuk değer varsayılana düşer (paylaşılan bağlantı bozuk olsa da ekran açılır). */
function useStoreQuery(): StoreSubscriptionQuery {
  const searchParams = useSearchParams();
  const group = searchParams.get(PARAM.group) ?? "";
  const platform = searchParams.get(PARAM.platform) ?? "";
  const sandbox = searchParams.get(PARAM.sandbox) ?? "";
  const page = searchParams.get(PARAM.page) ?? "";
  return useMemo(() => {
    const params = new URLSearchParams({ group, platform, sandbox, page });
    return (
      parseStoreSubscriptionQuery(params) ??
      parseStoreSubscriptionQuery(new URLSearchParams({ group, platform, sandbox })) ??
      { group: DEFAULT_STORE_GROUP, platform: "all", includeSandbox: false, page: 0 }
    );
  }, [group, platform, sandbox, page]);
}

/**
 * Bireysel → Web ödemeleri → "Mağaza abonelikleri" sekmesi (MS8, MC1–MC3): App Store / Google Play'den alınan AI Koç
 * abonelikleri, SALT OKUNUR. Durum grubu + platform + deneme ortamı süzgeci ve sayfa URL'de, süzme sunucuda; süzgeç
 * değişince ilk sayfaya dönülür. Etkin ama hesaba bağlı olmayan abonelik varsa (para alınıyor, erişim yok) üstte uyarı.
 * Panel migration 421 uygulanmadan "henüz kurulmadı" görünür. Excel yok (MC3).
 */
export function StoreSubscriptionsTab() {
  const t = useTranslations("individual.storeSubscriptions");
  const query = useStoreQuery();
  const setParams = useUrlParamsSetter();
  const q = useStoreSubscriptions(query);
  const sandboxId = useId();
  const data = q.data;
  const notInstalled = q.isError && apiErrorCode(q.error) === "CONFIG_MISSING";

  /** Süzgeç değişince sayfa sıfırlanır (aynı geçişte; ardışık setter'lar birbirini ezer). */
  const setFilter = (updates: Partial<Record<keyof typeof PARAM, string>>) =>
    setParams({
      ...Object.fromEntries(Object.entries(updates).map(([k, v]) => [PARAM[k as keyof typeof PARAM], v])),
      [PARAM.page]: null,
    });

  const total = data ? data.counts[data.query.group] : 0;
  const pageSize = data?.pageSize ?? 1;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const unbound = data?.counts.unbound ?? 0;
  const pagination =
    data && (totalPages > 1 || data.query.page > 0) ? (
      <VisionListPagination
        currentPage={data.query.page}
        totalPages={Math.max(totalPages, data.query.page + 1)}
        onPageChange={(next) => setParams({ [PARAM.page]: next ? String(next) : null })}
        from={Math.min(data.query.page * pageSize + 1, total)}
        to={Math.min((data.query.page + 1) * pageSize, total)}
        total={total}
        renderShowing={(a, b, c) => t("pagination.showing", { from: a, to: b, total: c })}
        previousLabel={t("pagination.previous")}
        nextLabel={t("pagination.next")}
      />
    ) : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("description")}</p>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SegmentedControl<StoreGroupFilter>
          aria-label={t("groupsLabel")}
          value={query.group}
          onValueChange={(group) => setFilter({ group: group === DEFAULT_STORE_GROUP ? "" : group })}
          className="max-w-full overflow-x-auto"
          options={STORE_GROUP_FILTERS.map((g) => ({
            value: g,
            label: data ? `${t(`groups.${g}`)} (${data.counts[g]})` : t(`groups.${g}`),
          }))}
        />
        <SegmentedControl<StorePlatformFilter>
          aria-label={t("platformLabel")}
          value={query.platform}
          onValueChange={(platform) => setFilter({ platform: platform === "all" ? "" : platform })}
          className="max-w-full overflow-x-auto"
          options={STORE_PLATFORM_FILTERS.map((p) => ({ value: p, label: t(`platforms.${p}`) }))}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id={sandboxId}
            checked={query.includeSandbox}
            onCheckedChange={(v) => setFilter({ sandbox: v === true ? "1" : "" })}
          />
          <label htmlFor={sandboxId} className="text-sm" title={t("sandboxHint")}>
            {t("showSandbox")}
          </label>
        </div>
      </div>

      {unbound > 0 ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{t("unboundNote", { count: unbound })}</AlertDescription>
        </Alert>
      ) : null}

      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : notInstalled ? (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>{t("notInstalledTitle")}</AlertTitle>
          <AlertDescription>{t("notInstalled")}</AlertDescription>
        </Alert>
      ) : q.isError || !data ? (
        <QueryErrorState onRetry={() => void q.refetch()} />
      ) : data.items.length === 0 ? (
        // Sayfa aralık dışına düştüyse (sayılar değişti) geri dönülebilsin diye sayfalama kalır.
        <div className="space-y-2">
          <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          {pagination}
        </div>
      ) : (
        <div className={cn("space-y-2", q.isFetching && "opacity-60 transition-opacity")}>
          <p className="text-sm text-muted-foreground tabular-nums">{t("summary", { count: total })}</p>
          <StoreSubscriptionsTable items={data.items} />
          {pagination}
        </div>
      )}
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("note")}
      </p>
    </div>
  );
}
