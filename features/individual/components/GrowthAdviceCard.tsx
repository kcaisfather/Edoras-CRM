"use client";

import { useTranslations } from "next-intl";
import { NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { missingDayArms, type GrowthAdvice, type GrowthBoard } from "@/lib/domain/individual/growth";
import type { DecisionDraft } from "./GrowthDecisionDialog";
import { formatPercent, formatTimestampDayTime, formatWholeLira } from "./format";

/** Olasılık hiçbir zaman "%0" ya da "%100" yazılmaz: örnekleme sonucu kesinlik değildir. */
export const formatProbability = (p: number): string => formatPercent(Math.min(0.99, Math.max(0.01, p)));

/** Tek cümlelik öneri ve ne kadar emin olunduğu. */
export function useAdviceText(board: GrowthBoard) {
  const t = useTranslations("individual.growth.advice");
  const nameOf = (armId: string) => board.ads.find((r) => r.arm.id === armId)?.arm.name ?? "—";
  return (advice: GrowthAdvice): { title: string; detail: string | null } => {
    switch (advice.kind) {
      case "noAds":
        return { title: t("noAds"), detail: null };
      case "overCap":
        return {
          title: t("overCap", { total: formatWholeLira(advice.totalKurus), cap: formatWholeLira(advice.capKurus) }),
          detail: t("overCapDetail", { limit: formatWholeLira(board.totalCapKurus) }),
        };
      case "collect":
        return { title: t("collect", { needed: advice.needed }), detail: t("collectDetail", { seen: advice.seen }) };
      case "single":
        return { title: t("single"), detail: t("singleDetail") };
      case "keep":
        return { title: t("keep"), detail: t("keepDetail", { name: nameOf(advice.armId), probability: formatProbability(advice.probabilityBest) }) };
      case "change": {
        const name = nameOf(advice.armId);
        const probability =
          advice.probabilityBest === null ? null : t("probability", { probability: formatProbability(advice.probabilityBest) });
        return {
          title:
            advice.verdict === "stop"
              ? t("stop", { name })
              : t("change", { name, from: formatWholeLira(advice.fromKurus), to: formatWholeLira(advice.toKurus) }),
          detail: [probability, advice.verdict === "stop" ? null : t(advice.clear ? "clear" : "unclear")].filter(Boolean).join(" "),
        };
      }
    }
  };
}

export function GrowthAdviceCard({ board, onDecide }: { board: GrowthBoard; onDecide: (draft: DecisionDraft) => void }) {
  const t = useTranslations("individual.growth.advice");
  const tSync = useTranslations("individual.growth.sync");
  const { advice } = board;
  const { title, detail } = useAdviceText(board)(advice);
  const missing = missingDayArms(board.ads, board.today);
  const actionable = advice.kind === "change" || advice.kind === "overCap";

  return (
    <section aria-labelledby="growth-advice-title" className="space-y-3 rounded-2xl border border-border/60 bg-card/60 p-5">
      <h2 id="growth-advice-title" className="text-sm font-medium text-muted-foreground">
        {t("title")}
      </h2>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl space-y-1">
          <p className="text-lg font-semibold">{title}</p>
          {detail ? <p className="text-sm">{detail}</p> : null}
        </div>
        {actionable ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onDecide({ armId: advice.kind === "change" ? advice.armId : null, title, fromModel: true })}
          >
            <NotebookPen />
            {t("writeDecision")}
          </Button>
        ) : null}
      </div>
      {missing.length > 0 ? (
        <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
          {t("missingDays", { names: missing.map((r) => r.arm.name).join(", ") })}
        </p>
      ) : null}
      {board.sync?.issues.map(({ network, kind, okAt }) => (
        <p key={network} role="status" className="text-sm text-amber-700 dark:text-amber-300">
          {tSync(`issues.${kind}`, { network: tSync(`networks.${network}`) })}
          {okAt ? ` ${tSync("lastRead", { at: formatTimestampDayTime(okAt) })}` : null}
        </p>
      ))}
      <p className="text-xs text-muted-foreground">{t("bestNote")}</p>
    </section>
  );
}
