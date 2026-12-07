"use client";

import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { WebPayment } from "@/lib/domain/individual/types";
import { isNoGrantOutcome, webPaymentProductLabel, type WebPaymentState } from "@/lib/domain/individual/web-payments";
import { cn } from "@/lib/utils";
import { formatKurus, formatTimestampDay, formatTimestampDayTime } from "./format";

const STATE_TONE: Record<WebPaymentState, string> = {
  granted: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  needs_refund: "bg-destructive/15 text-destructive",
  refunded: "bg-muted text-muted-foreground",
};

function StatePill({ state }: { state: WebPaymentState }) {
  const t = useTranslations("individual.webPayments.states");
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", STATE_TONE[state])}>{t(state)}</span>;
}

function StatusCell({ payment }: { payment: WebPayment }) {
  const t = useTranslations("individual.webPayments");
  return (
    <div className="space-y-1">
      <StatePill state={payment.state} />
      {payment.state === "needs_refund" ? (
        <span className="block text-xs text-destructive">
          {payment.takeoverAt
            ? t("outcomes.store_takeover", {
                date: formatTimestampDay(payment.takeoverAt),
                amount: formatKurus(payment.refundSuggestedKurus),
              })
            : isNoGrantOutcome(payment.settleOutcome)
              ? t(`outcomes.${payment.settleOutcome}`)
              : t("outcomes.unknown")}
        </span>
      ) : null}
      {payment.refundedKurus ? (
        <span className="block text-xs font-medium tabular-nums">
          {payment.state === "refunded"
            ? t("refundedAmount", { amount: formatKurus(payment.refundedKurus) })
            : t("partialAmount", { amount: formatKurus(payment.refundedKurus) })}
        </span>
      ) : null}
      {payment.refundedAt ? (
        <span className="block text-xs text-muted-foreground">
          {t("refundedOn", { date: formatTimestampDay(payment.refundedAt), by: payment.refundedBy ?? "—" })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Web ödemeleri tablosu. Tek kaydırma kabı (yatay + dikey) klavyeyle odaklanabilir ve adlandırılmış bölgedir; başlık
 * satırı kapta yapışkan kalır (uzun ayda sütun adları kaybolmasın).
 */
export function WebPaymentsTable({ items, onRefund }: { items: WebPayment[]; onRefund: (payment: WebPayment) => void }) {
  const t = useTranslations("individual.webPayments");
  const tIndividual = useTranslations("individual");
  return (
    <div
      role="region"
      aria-label={t("tableLabel")}
      tabIndex={0}
      className="max-h-[70vh] overflow-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <table className="w-full caption-bottom text-sm [&_td]:align-top [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
        <TableHeader className="sticky top-0 z-10 bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("cols.paidAt")}</TableHead>
            <TableHead>{t("cols.orderId")}</TableHead>
            <TableHead>{t("cols.payer")}</TableHead>
            <TableHead>{t("cols.student")}</TableHead>
            <TableHead>{t("cols.product")}</TableHead>
            <TableHead className="text-right">{t("cols.amount")}</TableHead>
            <TableHead className="text-right">{t("cols.paidTotal")}</TableHead>
            <TableHead>{t("cols.period")}</TableHead>
            <TableHead>{t("cols.status")}</TableHead>
            <TableHead className="text-right">{t("cols.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((p) => {
            const paidDiffers = p.paidTotalKurus !== null && p.paidTotalKurus !== p.amountKurus;
            return (
              <TableRow key={p.orderId} className={cn(p.state === "refunded" && "text-muted-foreground")}>
                <TableCell className="tabular-nums">{formatTimestampDayTime(p.paidAt)}</TableCell>
                <TableCell className="font-mono text-xs">{p.orderId}</TableCell>
                <TableCell>
                  <span className="block max-w-56 truncate font-medium text-foreground" title={p.payer.name}>
                    {p.payer.name}
                  </span>
                  <span className="block max-w-56 truncate text-xs text-muted-foreground" title={p.payer.email}>
                    {p.payer.email}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">{p.payer.phone}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.payer.city} / {p.payer.district}
                  </span>
                </TableCell>
                <TableCell>
                  {p.accountDeleted ? (
                    <span className="text-muted-foreground italic">{t("accountDeleted")}</span>
                  ) : (
                    <span className="block max-w-48 truncate" title={p.studentName ?? undefined}>
                      {p.studentName ?? tIndividual("unknownName")}
                    </span>
                  )}
                </TableCell>
                <TableCell>{webPaymentProductLabel(p.months)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatKurus(p.amountKurus)}</TableCell>
                <TableCell
                  className={cn("text-right tabular-nums", paidDiffers && "font-medium text-amber-700 dark:text-amber-300")}
                  title={paidDiffers ? t("paidTotalDiffers") : undefined}
                >
                  {formatKurus(p.paidTotalKurus)}
                </TableCell>
                <TableCell className="tabular-nums">
                  {p.periodStart && p.periodEnd ? `${formatTimestampDay(p.periodStart)} – ${formatTimestampDay(p.periodEnd)}` : t("noPeriod")}
                </TableCell>
                <TableCell>
                  <StatusCell payment={p} />
                </TableCell>
                <TableCell className="text-right">
                  {p.status === "paid" ? (
                    <Button size="sm" variant="destructive-outline" onClick={() => onRefund(p)} aria-label={`${t("markRefunded")}: ${p.orderId}`}>
                      <Undo2 />
                      {t("markRefunded")}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </table>
    </div>
  );
}
