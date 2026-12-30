"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, NotebookPen, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { suggestedChange, type GrowthAdRow, type GrowthArmRecord, type GrowthBoard } from "@/lib/domain/individual/growth";
import { needsManualDays } from "@/lib/domain/individual/growth-sync";
import { cn } from "@/lib/utils";
import { useAdviceText } from "./GrowthAdviceCard";
import { GrowthArmDialog } from "./GrowthArmDialog";
import { GrowthDaysDialog } from "./GrowthDaysDialog";
import type { DecisionDraft } from "./GrowthDecisionDialog";
import { GROWTH_REGION, GROWTH_TABLE } from "./GrowthFunnelSections";
import { formatIsoDay, formatKurus, formatTimestampDayTime, formatWholeLira } from "./format";

const COUNT = new Intl.NumberFormat("tr-TR");

/** Reklamlar: harcama, tıklama, kayıt, tahmini maliyet aralığı ve önerilen bütçe; reklam ve gün girişi pencereleri. */
export function GrowthAdsSection({ board, onDecide }: { board: GrowthBoard; onDecide: (draft: DecisionDraft) => void }) {
  const t = useTranslations("individual.growth.ads");
  const tSync = useTranslations("individual.growth.sync");
  const [editing, setEditing] = useState<GrowthArmRecord | "new" | null>(null);
  const [daysFor, setDaysFor] = useState<string | null>(null);
  const overCap = board.activeBudgetKurus > board.totalCapKurus;
  const manual = board.ads.filter((r) => needsManualDays(r.arm, board.sync));
  // Otomatik okuma kurulmadıysa ya da durumu bilinmiyorsa susmak yerine söylenir; okunamayan ağ öneri kutusundadır.
  const freshness = !board.sync
    ? tSync("notReady")
    : board.sync.readAt
      ? tSync("fresh", { at: formatTimestampDayTime(board.sync.readAt) })
      : board.sync.issues.length === 0
        ? tSync("waiting")
        : null;

  return (
    <section aria-labelledby="growth-ads-title" className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="growth-ads-title" className="text-base font-semibold">
            {t("title")}
          </h2>
          <p className={cn("text-xs", overCap ? "text-destructive" : "text-muted-foreground")}>
            {t("hint", {
              days: board.windowDays,
              total: formatWholeLira(board.activeBudgetKurus),
              cap: formatWholeLira(board.totalCapKurus),
            })}
          </p>
          {freshness ? <p className="text-xs text-muted-foreground">{freshness}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Etkinler üstte sıralıdır: girilecek günü olan bir reklam yoksa düğme çıkmaz. */}
          {manual[0]?.arm.active ? (
            <Button size="sm" variant="outline" onClick={() => setDaysFor(manual[0].arm.id)}>
              <CalendarPlus />
              {t("addDays")}
            </Button>
          ) : null}
          <Button size="sm" variant={board.sync ? "outline" : "default"} onClick={() => setEditing("new")}>
            <Plus />
            {t("add")}
          </Button>
        </div>
      </div>

      {board.ads.length === 0 ? (
        <p className="rounded-2xl border border-border/60 py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div role="region" aria-labelledby="growth-ads-title" tabIndex={0} className={GROWTH_REGION}>
          <Table className={cn(GROWTH_TABLE, "[&_td]:align-top")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.ad")}</TableHead>
                {(["spend", "clicks", "costPerClick", "signups", "costPerSignup", "budget", "actions"] as const).map((c) => (
                  <TableHead key={c} className="text-right">
                    {t(`cols.${c}`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {board.ads.map((row) => (
                <AdRow key={row.arm.id} row={row} board={board} onEdit={setEditing} onDays={setDaysFor} onDecide={onDecide} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing ? <GrowthArmDialog arm={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      {daysFor ? <GrowthDaysDialog initialArmId={daysFor} ads={manual} today={board.today} onClose={() => setDaysFor(null)} /> : null}
    </section>
  );
}

function AdRow({
  row,
  board,
  onEdit,
  onDays,
  onDecide,
}: {
  row: GrowthAdRow;
  board: GrowthBoard;
  onEdit: (arm: GrowthArmRecord) => void;
  onDays: (armId: string) => void;
  onDecide: (draft: DecisionDraft) => void;
}) {
  const t = useTranslations("individual.growth.ads");
  const tAdvice = useTranslations("individual.growth.advice");
  const adviceText = useAdviceText(board);
  const { arm, result } = row;
  const signups = row.exactSignups + row.probableSignups;
  const student = arm.audience === "student";
  const change = suggestedChange(arm, result);
  const verdict = change?.verdict ?? (board.phase === "collecting" ? "wait" : "keep");
  const costPerSignup = result?.costPerSignupKurus;
  const muted = "block text-xs text-muted-foreground";
  const tags = [...new Set([...(arm.tag ? [arm.tag] : []), ...arm.linkTags])].join(", ");

  const decide = () => {
    if (!change) return;
    const { title } = adviceText({
      kind: "change",
      verdict: change.verdict,
      armId: arm.id,
      fromKurus: arm.dailyBudgetKurus,
      toKurus: change.toKurus,
      probabilityBest: null,
      clear: false,
    });
    onDecide({ armId: arm.id, title, fromModel: true });
  };

  return (
    <TableRow className={cn(!arm.active && "text-muted-foreground")}>
      <TableCell>
        <span className="block max-w-56 truncate font-medium" title={arm.name}>
          {arm.name}
        </span>
        <span className={muted}>
          {[t(`channels.${arm.channel}`), student ? null : t("institution"), arm.active ? null : t("closed")].filter(Boolean).join(" · ")}
        </span>
        <span className={cn(muted, "max-w-56 truncate font-mono")} title={tags || undefined}>
          {tags || t("noTag")}
        </span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatKurus(row.spendKurus)}
        <span className={muted}>{row.lastDay ? t("lastDay", { day: formatIsoDay(row.lastDay) }) : t("noDays")}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{COUNT.format(row.clicks)}</TableCell>
      <TableCell className="text-right tabular-nums">{row.clicks > 0 ? formatKurus(row.spendKurus / row.clicks) : "—"}</TableCell>
      <TableCell className="text-right tabular-nums">
        {student || signups > 0 ? signups : "—"}
        {signups > 0 ? (
          <span className={muted}>
            {t("exactCount", { count: row.exactSignups })} · {t("probableCount", { count: row.probableSignups })}
          </span>
        ) : null}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {!student || !costPerSignup ? (
          "—"
        ) : signups === 0 ? (
          <span className="text-xs text-muted-foreground">{t("noSignups")}</span>
        ) : (
          `${formatWholeLira(costPerSignup.low)} – ${formatWholeLira(costPerSignup.high)}`
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {!arm.active ? (
          "—"
        ) : (
          <>
            {formatWholeLira(arm.dailyBudgetKurus)}
            {change ? <span className="font-semibold"> → {formatWholeLira(change.toKurus)}</span> : null}
            {student ? <span className={cn(muted, change && "font-medium text-foreground")}>{t(`verdicts.${verdict}`)}</span> : null}
          </>
        )}
      </TableCell>
      <TableCell className="text-right">
        <span className="inline-flex gap-1">
          {change ? (
            <Button size="icon" variant="ghost" onClick={decide} aria-label={`${tAdvice("writeDecision")}: ${arm.name}`} title={tAdvice("writeDecision")}>
              <NotebookPen />
            </Button>
          ) : null}
          {needsManualDays(arm, board.sync) ? (
            <Button size="icon" variant="ghost" onClick={() => onDays(arm.id)} aria-label={`${t("addDays")}: ${arm.name}`} title={t("addDays")}>
              <CalendarPlus />
            </Button>
          ) : null}
          <Button size="icon" variant="ghost" onClick={() => onEdit(arm)} aria-label={`${t("edit")}: ${arm.name}`} title={t("edit")}>
            <Pencil />
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}
