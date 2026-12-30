"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GrowthBoard, GrowthDecision, GrowthDecisionStatus } from "@/lib/domain/individual/growth";
import { cn } from "@/lib/utils";
import { GrowthDecisionCloseDialog } from "./GrowthDecisionDialog";
import { formatTimestampDay } from "./format";

const STATUS_TONE: Record<GrowthDecisionStatus, string> = {
  open: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  applied: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  rejected: "bg-muted text-muted-foreground",
};

/** Karar günlüğü, en yeni üstte: karar, beklenti, sonuç. */
export function GrowthDecisionsSection({ board, onAdd }: { board: GrowthBoard; onAdd: () => void }) {
  const t = useTranslations("individual.growth.decisions");
  const [closing, setClosing] = useState<GrowthDecision | null>(null);
  const names = new Map(board.ads.map((r) => [r.arm.id, r.arm.name]));

  return (
    <section aria-labelledby="growth-decisions-title" className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="growth-decisions-title" className="text-base font-semibold">
            {t("title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
        </div>
        <Button size="sm" variant="outline" onClick={onAdd}>
          <Plus />
          {t("add")}
        </Button>
      </div>
      {board.decisions.length === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card/60">
          {board.decisions.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="min-w-0 max-w-3xl space-y-1 [overflow-wrap:anywhere]">
                <p className="font-medium">{d.title}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    formatTimestampDay(d.createdAt),
                    d.armId ? (names.get(d.armId) ?? "—") : t("general"),
                    d.createdByName,
                    d.fromModel ? t("fromModel") : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {d.expectation ? <p className="whitespace-pre-line text-sm">{t("expectation", { text: d.expectation })}</p> : null}
                {d.outcome ? <p className="whitespace-pre-line text-sm">{t("outcome", { text: d.outcome })}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_TONE[d.status])}>
                  {t(`statuses.${d.status}`)}
                </span>
                <Button size="sm" variant="outline" onClick={() => setClosing(d)} aria-label={`${t(d.status === "open" ? "close" : "editOutcome")}: ${d.title}`}>
                  {t(d.status === "open" ? "close" : "editOutcome")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {closing ? <GrowthDecisionCloseDialog decision={closing} onClose={() => setClosing(null)} /> : null}
    </section>
  );
}
