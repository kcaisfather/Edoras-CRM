"use client";

import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { PeriodPicker } from "@/components/period-picker";
import { QueryErrorState } from "@/components/query-error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorCode } from "@/lib/api/errors";
import { REFERRAL_SOURCES } from "@/lib/domain/individual/campaign-codes";
import type { ChannelReport } from "@/lib/domain/individual/types";
import { cn } from "@/lib/utils";
import { useChannelReport } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatIsoDay } from "./format";

const PERCENT = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 0 });
const share = (count: number, total: number) => (total > 0 ? PERCENT.format(count / total) : "—");

const TABLE_CLASS = "[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";
const REGION_CLASS =
  "overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/**
 * Bireysel → Kanal raporu (B2C görev 93): seçili aralıkta kayıtları kim getirdi (kaynak × getiren × sayı, çoktan aza) ve
 * "Nereden duydun?" dağılımı. Yalnız sayılar — öğrenci adı / telefonu yok; gelir payı hesaplanmaz (KA4). Varsayılan son
 * 30 gün. Yalnız ADMIN. useSearchParams (dönem seçici) kullanır: sayfası <Suspense> ile sarılı.
 */
export function ChannelReportPage() {
  return (
    <IndividualAccessGuard>
      <ChannelReportContent />
    </IndividualAccessGuard>
  );
}

function ChannelReportContent() {
  const t = useTranslations("individual.channelReport");
  const q = useChannelReport();
  const data = q.data;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <PeriodPicker defaultPeriod="month" />
        {data ? (
          <p className="text-sm text-muted-foreground tabular-nums">
            {t("range", { from: formatIsoDay(data.range.from), to: formatIsoDay(data.range.to) })}
          </p>
        ) : null}
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("scopeNote")}
      </p>

      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : q.isError || !data ? (
        <div className="space-y-2">
          <QueryErrorState onRetry={() => void q.refetch()} />
          {apiErrorCode(q.error) === "CONFIG_MISSING" ? (
            <p className="text-xs text-muted-foreground">{t("migrationNote")}</p>
          ) : null}
        </div>
      ) : (
        <div className={cn("grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]", q.isFetching && "opacity-60 transition-opacity")}>
          <ReferralsSection data={data} />
          <HeardFromSection data={data} />
        </div>
      )}
    </div>
  );
}

function ReferralsSection({ data }: { data: ChannelReport }) {
  const t = useTranslations("individual.channelReport");
  const tSource = useTranslations("individual.sources");
  const tOwner = useTranslations("individual.ownerTypes");
  const tIndividual = useTranslations("individual");
  return (
    <section className="space-y-2" aria-labelledby="channel-referrals-title">
      <div>
        <h2 id="channel-referrals-title" className="text-base font-semibold">
          {t("referralsTitle")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("referralsHint")}</p>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          {REFERRAL_SOURCES.map((s) => `${tSource(s)}: ${data.sourceTotals[s]}`).join(" · ")}
        </p>
      </div>
      {data.referrals.length === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("referralsEmpty")}</p>
      ) : (
        <div role="region" aria-labelledby="channel-referrals-title" tabIndex={0} className={REGION_CLASS}>
          <Table className={TABLE_CLASS}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.source")}</TableHead>
                <TableHead>{t("cols.referrer")}</TableHead>
                <TableHead className="text-right">{t("cols.count")}</TableHead>
                <TableHead className="text-right">{t("share")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.referrals.map((item) => (
                <TableRow key={`${item.source}:${item.id}`}>
                  <TableCell className="text-muted-foreground">{tSource(item.source)}</TableCell>
                  <TableCell>
                    <span className="block max-w-72 truncate font-medium" title={item.name ?? undefined}>
                      {item.name ?? tIndividual("unknownName")}
                    </span>
                    {item.source === "campaign" ? (
                      <span className="block max-w-72 truncate text-xs text-muted-foreground">
                        <span className="font-mono">{item.code ?? "—"}</span>
                        {item.ownerName ? ` · ${item.ownerName}` : ""}
                        {item.ownerType ? ` · ${tOwner(item.ownerType)}` : ""}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{item.count}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{share(item.count, data.referralTotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold">
                  {t("total")}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{data.referralTotal}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </section>
  );
}

function HeardFromSection({ data }: { data: ChannelReport }) {
  const t = useTranslations("individual.channelReport");
  const tHeard = useTranslations("individual.heardFrom");
  return (
    <section className="space-y-2" aria-labelledby="channel-heard-title">
      <div>
        <h2 id="channel-heard-title" className="text-base font-semibold">
          {t("heardFromTitle")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("heardFromHint")}</p>
      </div>
      {data.heardFromTotal === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("heardFromEmpty")}</p>
      ) : (
        <div role="region" aria-labelledby="channel-heard-title" tabIndex={0} className={REGION_CLASS}>
          <Table className={TABLE_CLASS}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.answer")}</TableHead>
                <TableHead className="text-right">{t("cols.count")}</TableHead>
                <TableHead className="text-right">{t("share")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.heardFrom.map((item) => (
                <TableRow key={item.value} className={cn(item.count === 0 && "text-muted-foreground")}>
                  <TableCell>{tHeard(item.value)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{item.count}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{share(item.count, data.heardFromTotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">{t("total")}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{data.heardFromTotal}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </section>
  );
}
