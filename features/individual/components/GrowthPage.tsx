"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { PeriodPicker } from "@/components/period-picker";
import { QueryErrorState } from "@/components/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorCode } from "@/lib/api/errors";
import { cn } from "@/lib/utils";
import { useGrowthBoard, useGrowthReport } from "../queries";
import { GrowthAdviceCard } from "./GrowthAdviceCard";
import { GrowthAdsSection } from "./GrowthAdsSection";
import { GrowthDecisionDialog, type DecisionDraft } from "./GrowthDecisionDialog";
import { GrowthDecisionsSection } from "./GrowthDecisionsSection";
import { GrowthFunnelSection, GrowthSourcesSection } from "./GrowthFunnelSections";
import { IndividualAccessGuard } from "./IndividualAccessGuard";

/**
 * Bireysel → Büyüme (30.12): ne yapmalı, kayıt hunisi, kaynaklar, reklamlar, karar günlüğü. Yalnız toplu sayı; öğrenci
 * adı ya da iletişim bilgisi yoktur. Yalnız ADMIN. useSearchParams (dönem seçici) kullanır: sayfası <Suspense> ile sarılı.
 */
export function GrowthPage() {
  return (
    <IndividualAccessGuard>
      <GrowthContent />
    </IndividualAccessGuard>
  );
}

function GrowthContent() {
  const t = useTranslations("individual.growth");
  const report = useGrowthReport();
  const board = useGrowthBoard();
  const [draft, setDraft] = useState<DecisionDraft | null>(null);
  const notInstalled = board.isError && apiErrorCode(board.error) === "CONFIG_MISSING";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      {board.isLoading ? (
        <Skeleton className="h-32 w-full rounded-2xl" />
      ) : notInstalled ? (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>{t("notInstalledTitle")}</AlertTitle>
          <AlertDescription>{t("notInstalled")}</AlertDescription>
        </Alert>
      ) : board.data ? (
        <GrowthAdviceCard board={board.data} onDecide={setDraft} />
      ) : (
        <QueryErrorState onRetry={() => void board.refetch()} />
      )}

      <div className="space-y-3">
        <PeriodPicker defaultPeriod="month" />
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {t("scopeNote")}
        </p>
        {report.data && !report.data.installSourcesReady ? (
          <p role="status" className="text-xs text-muted-foreground">
            {t("installMissing")}
          </p>
        ) : null}
      </div>

      {report.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : report.isError || !report.data ? (
        <QueryErrorState onRetry={() => void report.refetch()} />
      ) : (
        <div className={cn("space-y-6", report.isFetching && "opacity-60 transition-opacity")}>
          <GrowthFunnelSection report={report.data} />
          <GrowthSourcesSection rows={report.data.sources} />
        </div>
      )}

      {board.data ? (
        <>
          <GrowthAdsSection board={board.data} onDecide={setDraft} />
          <GrowthDecisionsSection board={board.data} onAdd={() => setDraft({ armId: null, title: "", fromModel: false })} />
          {draft ? <GrowthDecisionDialog draft={draft} ads={board.data.ads} onClose={() => setDraft(null)} /> : null}
        </>
      ) : null}
    </div>
  );
}
