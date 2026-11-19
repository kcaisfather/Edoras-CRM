"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Info } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { MonthPicker, useMonthParam } from "@/features/costs";
import { apiErrorCode } from "@/lib/api/errors";
import type { WebPayment } from "@/lib/domain/individual/types";
import { WEB_PAYMENT_FILTERS, filterWebPayments, isWebPaymentFilter, type WebPaymentFilter } from "@/lib/domain/individual/web-payments";
import { useUrlParam } from "@/lib/hooks/use-url-param";
import { cn } from "@/lib/utils";
import { useWebPayments } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { WebPaymentRefundDialog } from "./WebPaymentRefundDialog";
import { WebPaymentsExportButton } from "./WebPaymentsExportButton";
import { WebPaymentsTable } from "./WebPaymentsTable";
import { formatKurus } from "./format";

/**
 * Bireysel → Web ödemeleri (B2C ödeme grill'i OD4 + V5): AI Koç'un uygulama dışı ödeme sayfasından gelen ödenmiş ve iade
 * edilmiş ödemeler. Ay (ödenme anının İstanbul ayı) + durum süzgeci URL'de; muhasebe dosyası (Excel) süzülmüş listeyi
 * indirir; ödenmiş satırda "İade edildi olarak işaretle". Yalnız ADMIN (menü, sayfa kapısı ve uçlar). Panel migration 420
 * uygulanmadan "henüz kurulmadı" görünür. useSearchParams kullanır: sayfası <Suspense> ile sarılı.
 */
export function WebPaymentsPage() {
  return (
    <IndividualAccessGuard>
      <WebPaymentsContent />
    </IndividualAccessGuard>
  );
}

function WebPaymentsContent() {
  const t = useTranslations("individual.webPayments");
  const [month, setMonth] = useMonthParam();
  const [rawFilter, setFilter] = useUrlParam("state", "all");
  const filter: WebPaymentFilter = isWebPaymentFilter(rawFilter) ? rawFilter : "all";
  const q = useWebPayments(month);
  const [refunding, setRefunding] = useState<WebPayment | null>(null);
  const data = q.data;

  const items = useMemo(() => (data ? filterWebPayments(data.items, filter) : []), [data, filter]);
  const totals = useMemo(
    () => ({
      amount: items.reduce((sum, p) => sum + p.amountKurus, 0),
      paid: items.reduce((sum, p) => sum + (p.paidTotalKurus ?? 0), 0),
    }),
    [items]
  );
  const notInstalled = q.isError && apiErrorCode(q.error) === "CONFIG_MISSING";
  const needsRefund = data?.counts.needs_refund ?? 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 id="web-payments-title" className="text-2xl font-bold tracking-tight">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <MonthPicker id="web-payments-month" value={month} onChange={setMonth} />
          <SegmentedControl
            aria-label={t("filtersLabel")}
            value={filter}
            onValueChange={setFilter}
            className="max-w-full overflow-x-auto"
            options={WEB_PAYMENT_FILTERS.map((f) => ({
              value: f,
              label: data ? `${t(`filters.${f}`)} (${data.counts[f]})` : t(`filters.${f}`),
            }))}
          />
        </div>
        <WebPaymentsExportButton month={month} filter={filter} disabled={!data || items.length === 0 || q.isError} />
      </div>

      {needsRefund > 0 ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{t("needsRefundNote", { count: needsRefund })}</AlertDescription>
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
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className={cn("space-y-2", q.isFetching && "opacity-60 transition-opacity")}>
          <p className="text-sm text-muted-foreground tabular-nums">
            {t("summary", { count: items.length, amount: formatKurus(totals.amount), paid: formatKurus(totals.paid) })}
          </p>
          <WebPaymentsTable items={items} onRefund={setRefunding} />
        </div>
      )}
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("exportNote")}
      </p>

      <WebPaymentRefundDialog payment={refunding} onClose={() => setRefunding(null)} />
    </div>
  );
}
