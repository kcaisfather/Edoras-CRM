"use client";

import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonthPicker, useMonthParam } from "@/features/costs";
import { apiErrorCode } from "@/lib/api/errors";
import {
  aiCoachItems,
  aiCoachTotalUsd,
  formatAiCostUsd,
  type AiCoachItemKey,
  type AiCostPerson,
  type AiCostReport,
} from "@/lib/domain/individual/ai-cost";
import { cn } from "@/lib/utils";
import { useAiCost } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatTimestampDay } from "./format";

const TABLE_CLASS = "[&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";
const REGION_CLASS = "overflow-x-auto rounded-2xl border border-border/60 bg-card/60";

/**
 * Bireysel → Yapay zekâ maliyeti (B2C görev 96): AI Koç fiyatının alt sınırı. Seçili ay (URL `?month=`) için toplamlar
 * ve kişi başı maliyet, en pahalı üstte. Kaynaklar Soru Çözücü + AI Koç'un dört kalemi (panel 463, grill AK37): üstte dört
 * kart (adet + tutar), tabloda tek "AI Koç" sütunu, üzerine gelince kalem dökümü. Okulun ödediği öğrenci işaretli. Yalnız ADMIN.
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

const COACH_ITEM_LABEL: Record<AiCoachItemKey, string> = {
  build: "coachBuild",
  message: "coachMessage",
  chat: "coachChat",
  weekly: "coachWeekly",
};
const COACH_ITEM_COUNT: Record<AiCoachItemKey, string> = {
  build: "coachBuildCount",
  message: "coachMessageCount",
  chat: "coachChatCount",
  weekly: "coachWeeklyCount",
};

const TILE_CLASS = "rounded-2xl border border-border/60 bg-card/60 px-4 py-3";

function Totals({ totals }: { totals: AiCostReport["totals"] }) {
  const t = useTranslations("individual.aiCost");
  const tiles = [
    { label: t("totalCost"), value: formatAiCostUsd(totals.costUsd), hint: t("peopleCount", { count: totals.people }) },
    { label: t("perPerson"), value: formatAiCostUsd(totals.perPersonUsd), hint: t("perPersonHint") },
    { label: t("perPhoto"), value: formatAiCostUsd(totals.perPhotoUsd), hint: t("photoCount", { count: totals.photos }) },
    { label: t("perMessage"), value: formatAiCostUsd(totals.perMessageUsd), hint: t("messageCount", { count: totals.followups }) },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className={TILE_CLASS}>
            <dt className="text-sm text-muted-foreground">{tile.label}</dt>
            <dd className="text-2xl font-bold tracking-tight tabular-nums">{tile.value}</dd>
            <dd className="text-xs text-muted-foreground">{tile.hint}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="ai-cost-coach" className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="ai-cost-coach" className="text-sm font-semibold">
            {t("coachTitle", { amount: formatAiCostUsd(aiCoachTotalUsd(totals)) })}
          </h2>
          {totals.schoolCoachPeople > 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("coachSchoolShare", {
                amount: formatAiCostUsd(totals.schoolCoachCostUsd),
                count: totals.schoolCoachPeople,
              })}
            </p>
          ) : null}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {aiCoachItems(totals).map((item) => (
            <div key={item.key} className={TILE_CLASS}>
              <dt className="text-sm text-muted-foreground">{t(COACH_ITEM_LABEL[item.key])}</dt>
              <dd className="text-2xl font-bold tracking-tight tabular-nums">{formatAiCostUsd(item.costUsd)}</dd>
              <dd className="text-xs text-muted-foreground">{t(COACH_ITEM_COUNT[item.key], { count: item.count })}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

/** Kişinin AI Koç tutarı; üzerine gelince dört kalem (adet + tutar). Hiç kullanmadıysa çizgi. */
function CoachCell({ person }: { person: AiCostPerson }) {
  const t = useTranslations("individual.aiCost");
  const items = aiCoachItems(person);
  if (items.every((item) => item.count === 0)) return <span className="text-muted-foreground">—</span>;
  return (
    <InfoTip
      align="end"
      label={t("coachBreakdownLabel")}
      trigger={<span className="tabular-nums">{formatAiCostUsd(aiCoachTotalUsd(person))}</span>}
    >
      <span className="block space-y-1">
        {items.map((item) => (
          <span key={item.key} className="flex justify-between gap-3 tabular-nums">
            <span>
              {t(COACH_ITEM_LABEL[item.key])} · {t(COACH_ITEM_COUNT[item.key], { count: item.count })}
            </span>
            <span>{formatAiCostUsd(item.costUsd)}</span>
          </span>
        ))}
      </span>
    </InfoTip>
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
              <TableHead className="text-right">{t("colCost")}</TableHead>
              <TableHead className="text-right">{t("colLast")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.people.map((person) => (
              <TableRow key={person.userId ?? person.studentId}>
                <TableCell className="font-medium">{person.fullName ?? t("noName")}</TableCell>
                <TableCell className="text-muted-foreground">
                  {person.individual ? t("accountIndividual") : t("accountSchool")}
                  {person.schoolCoach ? <span className="block text-xs">{t("accountSchoolCoach")}</span> : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{person.photos}</TableCell>
                <TableCell className="text-right tabular-nums">{person.followups}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAiCostUsd(person.perPhotoUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatAiCostUsd(person.perMessageUsd)}</TableCell>
                <TableCell className="text-right">
                  <CoachCell person={person} />
                </TableCell>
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
