"use client";

import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonthPicker, useMonthParam } from "@/features/costs";
import { apiErrorCode } from "@/lib/api/errors";
import { formatAiCostUsd, type AiCostReport } from "@/lib/domain/individual/ai-cost";
import { cn } from "@/lib/utils";
import { useAiCost } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatTimestampDay } from "./format";

const TABLE_CLASS = "[&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";
const REGION_CLASS = "overflow-x-auto rounded-2xl border border-border/60 bg-card/60";

/**
 * Bireysel → Yapay zekâ maliyeti (B2C görev 96): AI Koç fiyatının alt sınırı. Seçili ay (URL `?month=`) için toplamlar
 * ve kişi başı maliyet, en pahalı üstte. Kaynaklar Soru Çözücü + AI Koç plan metni (koç payı ayrı sütunda). Yalnız ADMIN.
 */
export function AiCostPage() {
  return (
    <IndividualAccessGuard>
      <AiCostContent />
    </IndividualAccessGuard>
  );
}

function AiCostContent() {
  const t = useTranslations("individual.aiCost");
  const [month, setMonth] = useMonthParam();
  const q = useAiCost(month);
  const data = q.data;
  const notInstalled = q.isError && apiErrorCode(q.error) === "CONFIG_MISSING";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("scopeNote")}
      </p>
      <MonthPicker id="ai-cost-month" value={month} onChange={setMonth} />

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
      ) : (
        <div className={cn("space-y-4", q.isFetching && "opacity-60 transition-opacity")}>
          <Totals totals={data.totals} />
          {data.people.length === 0 ? (
            <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <PeopleTable report={data} />
          )}
        </div>
      )}
    </div>
  );
}

function Totals({ totals }: { totals: AiCostReport["totals"] }) {
  const t = useTranslations("individual.aiCost");
  const tiles = [
    { label: t("totalCost"), value: formatAiCostUsd(totals.costUsd), hint: t("peopleCount", { count: totals.people }) },
    { label: t("perPerson"), value: formatAiCostUsd(totals.perPersonUsd), hint: t("perPersonHint") },
    { label: t("perPhoto"), value: formatAiCostUsd(totals.perPhotoUsd), hint: t("photoCount", { count: totals.photos }) },
    { label: t("perMessage"), value: formatAiCostUsd(totals.perMessageUsd), hint: t("messageCount", { count: totals.followups }) },
    { label: t("coachCost"), value: formatAiCostUsd(totals.coachCostUsd), hint: t("coachCount", { count: totals.coachMessages }) },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-2xl border border-border/60 bg-card/60 px-4 py-3">
          <dt className="text-sm text-muted-foreground">{tile.label}</dt>
          <dd className="text-2xl font-bold tracking-tight tabular-nums">{tile.value}</dd>
          <dd className="text-xs text-muted-foreground">{tile.hint}</dd>
        </div>
      ))}
    </dl>
  );
}

function PeopleTable({ report }: { report: AiCostReport }) {
  const t = useTranslations("individual.aiCost");
  const hidden = report.totals.people - report.people.length;
  return (
    <div className="space-y-2">
      <div className={REGION_CLASS}>
        <Table className={TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colName")}</TableHead>
              <TableHead>{t("colAccount")}</TableHead>
              <TableHead className="text-right">{t("colPhotos")}</TableHead>
              <TableHead className="text-right">{t("colMessages")}</TableHead>
              <TableHead className="text-right">{t("colPerPhoto")}</TableHead>
              <TableHead className="text-right">{t("colPerMessage")}</TableHead>
              <TableHead className="text-right">{t("colCoach")}</TableHead>
              <TableHead className="text-right">{t("colCoachCost")}</TableHead>
              <TableHead className="text-right">{t("colCost")}</TableHead>
              <TableHead className="text-right">{t("colLast")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.people.map((person) => (
              <TableRow key={person.userId ?? person.studentId}>
                <TableCell className="font-medium">{person.fullName ?? t("noName")}</TableCell>
                <TableCell className="text-muted-foreground">{person.individual ? t("accountIndividual") : t("accountSchool")}</TableCell>
                <TableCell className="text-right tabular-nums">{person.photos}</TableCell>
                <TableCell className="text-right tabular-nums">{person.followups}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAiCostUsd(person.perPhotoUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAiCostUsd(person.perMessageUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{person.coachMessages}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAiCostUsd(person.coachCostUsd)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatAiCostUsd(person.costUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatTimestampDay(person.lastAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hidden > 0 ? <p className="text-xs text-muted-foreground">{t("truncated", { shown: report.people.length, hidden })}</p> : null}
    </div>
  );
}
