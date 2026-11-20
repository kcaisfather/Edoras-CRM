"use client";

import { useTranslations } from "next-intl";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { StoreGroup } from "@/lib/domain/individual/store-subscriptions";
import type { StoreSubscription } from "@/lib/domain/individual/types";
import { cn } from "@/lib/utils";
import { formatTimestampDay, formatTimestampDayTime } from "./format";

const GROUP_TONE: Record<StoreGroup, string> = {
  live: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  unbound: "bg-destructive/15 text-destructive",
  refunded: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
};

function StatusCell({ item }: { item: StoreSubscription }) {
  const t = useTranslations("individual.storeSubscriptions");
  return (
    <div className="space-y-1">
      <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", GROUP_TONE[item.group])}>
        {item.group === "unbound" ? t("groups.unbound") : t(`statuses.${item.status}`)}
      </span>
      {item.group === "unbound" ? (
        <span className="block text-xs text-destructive">{t(`unboundReasons.${item.binding === "duplicate" ? "duplicate" : "none"}`)}</span>
      ) : null}
      {item.status === "grace" ? <span className="block text-xs text-amber-700 dark:text-amber-300">{t("graceHint")}</span> : null}
    </div>
  );
}

function StudentCell({ item }: { item: StoreSubscription }) {
  const t = useTranslations("individual.storeSubscriptions");
  const tIndividual = useTranslations("individual");
  if (item.binding === "none") return <span className="text-muted-foreground italic">{t("notBound")}</span>;
  return (
    <>
      <span className="block max-w-48 truncate" title={item.studentName ?? undefined}>
        {item.studentName ?? tIndividual("unknownName")}
      </span>
      {item.binding === "duplicate" ? <span className="block text-xs text-destructive">{t("duplicateOwner")}</span> : null}
    </>
  );
}

function RenewalCell({ item }: { item: StoreSubscription }) {
  const t = useTranslations("individual.storeSubscriptions.renewal");
  if (item.autoRenew === null) return <>{t("unknown")}</>;
  if (item.autoRenew) return <>{t("on")}</>;
  const live = item.status === "active" || item.status === "grace";
  return <span className={cn(live && "text-amber-700 dark:text-amber-300")}>{live ? t("off") : t("offEnded")}</span>;
}

/**
 * Mağaza abonelikleri tablosu (salt okunur; düğme yok). Tek kaydırma kabı (yatay + dikey) klavyeyle odaklanabilir ve
 * adlandırılmış bölgedir; başlık satırı kapta yapışkan kalır — Web ödemeleri tablosuyla aynı kalıp.
 */
export function StoreSubscriptionsTable({ items }: { items: StoreSubscription[] }) {
  const t = useTranslations("individual.storeSubscriptions");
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
            <TableHead scope="col">{t("cols.platform")}</TableHead>
            <TableHead scope="col">{t("cols.student")}</TableHead>
            <TableHead scope="col">{t("cols.product")}</TableHead>
            <TableHead scope="col">{t("cols.status")}</TableHead>
            <TableHead scope="col">{t("cols.renewal")}</TableHead>
            <TableHead scope="col">{t("cols.periodEnd")}</TableHead>
            <TableHead scope="col">{t("cols.createdAt")}</TableHead>
            <TableHead scope="col">{t("cols.syncedAt")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id} className={cn((item.group === "expired" || item.group === "refunded") && "text-muted-foreground")}>
              <TableCell>
                <span className="block">{t(`platformNames.${item.platform}`)}</span>
                {item.sandbox ? (
                  <span
                    className="mt-1 inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                    title={t("sandboxHint")}
                  >
                    {t("sandbox")}
                  </span>
                ) : null}
              </TableCell>
              <TableCell>
                <StudentCell item={item} />
              </TableCell>
              <TableCell>
                <span title={item.productId}>{item.productLabel}</span>
              </TableCell>
              <TableCell>
                <StatusCell item={item} />
              </TableCell>
              <TableCell>
                <RenewalCell item={item} />
              </TableCell>
              <TableCell className="tabular-nums">{item.periodEnd ? formatTimestampDay(item.periodEnd) : "—"}</TableCell>
              <TableCell className="tabular-nums">{formatTimestampDay(item.createdAt)}</TableCell>
              <TableCell className="tabular-nums">{item.syncedAt ? formatTimestampDayTime(item.syncedAt) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </table>
    </div>
  );
}
