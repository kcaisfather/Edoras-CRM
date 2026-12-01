"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Info } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonthPicker, useMonthParam } from "@/features/costs";
import { apiErrorCode } from "@/lib/api/errors";
import {
  SCHOOL_AI_COACH_EXCEL_HEADER,
  SCHOOL_AI_COACH_MIN_BILLED,
  SCHOOL_AI_COACH_PRICE_KURUS,
  schoolAiCoachExcelRows,
  schoolAiCoachExportFilename,
  type SchoolAiCoachReport,
} from "@/lib/domain/individual/school-ai-coach";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/utils/csv";
import { useSchoolAiCoach } from "../queries";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatKurus } from "./format";

const TABLE_CLASS = "[&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40";
const REGION_CLASS = "overflow-x-auto rounded-2xl border border-border/60 bg-card/60";

/**
 * Bireysel → Kurum öder AI Koç (B2C görev 92, Edoras 448): seçili İstanbul ayında (URL `?month=`) AI Koç'u kurumun
 * ödediği okullar. Kurum başına sayılan öğrenci (o ay en az bir gün hakkı açık olan), faturalanacak öğrenci (en az 50),
 * tutar (× 200 TL) ve modülün ŞU ANKİ durumu; toplam satırı + Excel dosyası (ekrandaki tablo). Fatura ELLE kesilir;
 * ekran salt okunur. Yalnız ADMIN. 448 uygulanmadan "henüz kurulmadı" görünür.
 */
export function SchoolAiCoachPage() {
  return (
    <IndividualAccessGuard>
      <SchoolAiCoachContent />
    </IndividualAccessGuard>
  );
}

function SchoolAiCoachContent() {
  const t = useTranslations("individual.schoolAiCoach");
  const [month, setMonth] = useMonthParam();
  const q = useSchoolAiCoach(month);
  const data = q.data;
  const notInstalled = q.isError && apiErrorCode(q.error) === "CONFIG_MISSING";

  const download = () => {
    if (!data) return;
    downloadCsv(schoolAiCoachExportFilename(data.month), [...SCHOOL_AI_COACH_EXCEL_HEADER], schoolAiCoachExcelRows(data, t("noName")));
    toast.success(t("exported"));
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("rule", { min: SCHOOL_AI_COACH_MIN_BILLED, price: formatKurus(SCHOOL_AI_COACH_PRICE_KURUS) })}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker id="school-ai-coach-month" value={month} onChange={setMonth} />
        <Button size="sm" variant="outline" onClick={download} disabled={!data || data.items.length === 0 || q.isFetching} className="shrink-0">
          <Download />
          {t("export")}
        </Button>
      </div>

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
          <Totals report={data} />
          {data.items.length === 0 ? (
            <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <InstitutionsTable report={data} />
          )}
        </div>
      )}
    </div>
  );
}

function Totals({ report }: { report: SchoolAiCoachReport }) {
  const t = useTranslations("individual.schoolAiCoach");
  const tiles = [
    { label: t("totalAmount"), value: formatKurus(report.totals.amountKurus) },
    { label: t("totalBilled"), value: String(report.totals.billed) },
    { label: t("totalCounted"), value: String(report.totals.counted) },
    { label: t("totalInstitutions"), value: String(report.totals.institutions) },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-2xl border border-border/60 bg-card/60 px-4 py-3">
          <dt className="text-sm text-muted-foreground">{tile.label}</dt>
          <dd className="text-2xl font-bold tracking-tight tabular-nums">{tile.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function InstitutionsTable({ report }: { report: SchoolAiCoachReport }) {
  const t = useTranslations("individual.schoolAiCoach");
  return (
    <div className={REGION_CLASS}>
      <Table className={TABLE_CLASS}>
        <TableHeader>
          <TableRow>
            <TableHead>{t("colInstitution")}</TableHead>
            <TableHead className="text-right">{t("colCounted")}</TableHead>
            <TableHead className="text-right">{t("colBilled")}</TableHead>
            <TableHead className="text-right">{t("colAmount")}</TableHead>
            <TableHead>{t("colModule")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.items.map((item) => (
            <TableRow key={item.institutionId}>
              <TableCell className="font-medium">{item.name ?? t("noName")}</TableCell>
              <TableCell className="text-right tabular-nums">{item.counted}</TableCell>
              <TableCell className="text-right tabular-nums">
                {item.billed}
                {item.billed > item.counted ? <span className="ml-1 text-xs text-muted-foreground">{t("minApplied")}</span> : null}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">{formatKurus(item.amountKurus)}</TableCell>
              <TableCell>
                <span
                  className={
                    item.moduleOn
                      ? "rounded bg-primary/10 px-1.5 text-[11px] font-semibold text-primary"
                      : "rounded border border-border px-1.5 text-[11px] font-semibold text-muted-foreground"
                  }
                >
                  {item.moduleOn ? t("moduleOn") : t("moduleOff")}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">{t("totalRow")}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{report.totals.counted}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{report.totals.billed}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{formatKurus(report.totals.amountKurus)}</TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
