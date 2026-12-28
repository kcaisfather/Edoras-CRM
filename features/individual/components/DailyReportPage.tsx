"use client";

import { Fragment, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Info } from "lucide-react";
import { PeriodPicker } from "@/components/period-picker";
import { QueryErrorState } from "@/components/query-error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isHeardFrom } from "@/lib/domain/individual/campaign-codes";
import { DAILY_METRICS, type DailyRow } from "@/lib/domain/individual/daily-report";
import { DOWNLOAD_STORES, downloadTotal, type DownloadStore } from "@/lib/domain/individual/store-downloads";
import { cn } from "@/lib/utils";
import { useDailyReport, useDailySignups, useStoreDownloads } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatIsoDay, formatTimestampDayTime } from "./format";

/**
 * Bireysel → Günlük rapor (28.12): gün gün kayıt, kullanım ve AI Koç sayıları; kayıt olan güne basınca o gün kayıt olanlar.
 * Yalnız ADMIN. useSearchParams (dönem seçici) kullanır: sayfası <Suspense> ile sarılı.
 */
export function DailyReportPage() {
  return (
    <IndividualAccessGuard>
      <DailyReportContent />
    </IndividualAccessGuard>
  );
}

function DailyReportContent() {
  const t = useTranslations("individual.dailyReport");
  const q = useDailyReport();
  const data = q.data;
  const downloads = useStoreDownloads();
  const downloadDays = new Map(downloads.data?.days.map((d) => [d.day, d]));
  const downloadProblems = downloads.isError
    ? [t("downloads.unavailable")]
    : DOWNLOAD_STORES.flatMap((s) => {
        const state = downloads.data?.[s];
        return state && state !== "ok" ? [`${t(`cols.${s}`)}: ${t(`downloads.${state}`)}`] : [];
      });
  const [openDay, setOpenDay] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <PeriodPicker defaultPeriod="month" />
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("scopeNote")}
      </p>
      {downloadProblems.map((text) => (
        <p key={text} role="status" className="text-xs text-muted-foreground">
          {text}
        </p>
      ))}
      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : q.isError || !data ? (
        <QueryErrorState onRetry={() => void q.refetch()} />
      ) : (
        <div
          role="region"
          aria-label={t("title")}
          tabIndex={0}
          className={cn(
            "overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            q.isFetching && "opacity-60 transition-opacity"
          )}
        >
          <Table className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40">
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.day")}</TableHead>
                {DOWNLOAD_STORES.map((s) => (
                  <TableHead key={s} className="text-right">
                    {t(`cols.${s}`)}
                  </TableHead>
                ))}
                {DAILY_METRICS.map((m) => (
                  <TableHead key={m} className="text-right">
                    {t(`cols.${m}`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <DayRows
                  key={row.day}
                  row={row}
                  downloads={downloadDays.get(row.day)}
                  open={openDay === row.day}
                  onToggle={() => setOpenDay((d) => (d === row.day ? null : row.day))}
                />
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">{t("total")}</TableCell>
                {DOWNLOAD_STORES.map((s) => (
                  <TableCell key={s} className="text-right font-semibold tabular-nums">
                    {(downloads.data ? downloadTotal(downloads.data, s) : null) ?? "—"}
                  </TableCell>
                ))}
                {DAILY_METRICS.map((m) => (
                  <TableCell key={m} className="text-right font-semibold tabular-nums">
                    {data.totals[m]}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </div>
  );
}

function DownloadCell({ value }: { value: number | null | undefined }) {
  return <TableCell className={cn("text-right tabular-nums", value ? "font-medium" : "text-muted-foreground")}>{value ?? "—"}</TableCell>;
}

function DayRows({
  row,
  downloads,
  open,
  onToggle,
}: {
  row: DailyRow;
  downloads: Record<DownloadStore, number | null> | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = `daily-signups-${row.day}`;
  const label = formatIsoDay(row.day);
  return (
    <Fragment>
      <TableRow>
        <TableCell className="font-medium tabular-nums">
          {row.signups > 0 ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              className="inline-flex min-h-8 items-center gap-1 rounded-md hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <ChevronRight className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-90")} aria-hidden />
              {label}
            </button>
          ) : (
            <span className="pl-5">{label}</span>
          )}
        </TableCell>
        {DOWNLOAD_STORES.map((s) => (
          <DownloadCell key={s} value={downloads?.[s]} />
        ))}
        {DAILY_METRICS.map((m) => (
          <TableCell key={m} className={cn("text-right tabular-nums", row[m] === 0 ? "text-muted-foreground" : "font-medium")}>
            {row[m]}
          </TableCell>
        ))}
      </TableRow>
      {open ? (
        <TableRow id={panelId}>
          <TableCell colSpan={DAILY_METRICS.length + DOWNLOAD_STORES.length + 1} className="bg-muted/20">
            <DaySignups day={row.day} />
          </TableCell>
        </TableRow>
      ) : null}
    </Fragment>
  );
}

function DaySignups({ day }: { day: string }) {
  const t = useTranslations("individual.dailyReport");
  const tHeard = useTranslations("individual.heardFrom");
  const q = useDailySignups(day);
  if (q.isLoading) return <Skeleton className="h-16 w-full rounded-xl" />;
  if (q.isError || !q.data) return <QueryErrorState onRetry={() => void q.refetch()} />;
  if (q.data.length === 0) return <p className="py-2 text-sm text-muted-foreground">{t("signupsEmpty")}</p>;
  return (
    <ul className="divide-y divide-border/60">
      {q.data.map((s) => {
        const details = [
          s.gradeLevel === null ? null : s.gradeLevel > 12 ? t("graduate") : t("grade", { grade: s.gradeLevel }),
          s.field,
          s.city,
          s.heardFrom && isHeardFrom(s.heardFrom) ? t("heardFrom", { source: tHeard(s.heardFrom) }) : null,
        ].filter(Boolean);
        return (
          <li key={s.userId} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-sm">
            <span className="font-medium">{s.name ?? t("unknownName")}</span>
            <span className="text-muted-foreground">{details.join(" · ")}</span>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{formatTimestampDayTime(s.at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
