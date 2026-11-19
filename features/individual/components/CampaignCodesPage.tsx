"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Lock, Plus, RotateCcw } from "lucide-react";
import { QueryErrorState } from "@/components/query-error-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorCode } from "@/lib/api/errors";
import type { CampaignCodeStatus } from "@/lib/domain/individual/campaign-codes";
import type { CampaignCode } from "@/lib/domain/individual/types";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { cn } from "@/lib/utils";
import { useSetCampaignCodeDisabled } from "../mutations";
import { useCampaignCodes } from "../queries";
import { CampaignCodeDialog } from "./CampaignCodeDialog";
import { IndividualAccessGuard } from "./IndividualAccessGuard";
import { formatIsoDay, formatTimestampDay } from "./format";

const STATUS_TONE: Record<CampaignCodeStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  disabled: "bg-muted text-muted-foreground",
  expired: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

function StatusPill({ status }: { status: CampaignCodeStatus }) {
  const t = useTranslations("individual.campaignCodes.status");
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[status])}>{t(status)}</span>;
}

/**
 * Bireysel → Kampanya kodları (B2C görev 93, KA12). Liste en yeni üstte; kod başına kayıt sayısı (getiren = bu kod). Kod
 * silinmez: "Kapat" / "Yeniden aç". Yalnız ADMIN (menü, sayfa kapısı ve uçlar).
 */
export function CampaignCodesPage() {
  return (
    <IndividualAccessGuard>
      <CampaignCodesContent />
    </IndividualAccessGuard>
  );
}

function CampaignCodesContent() {
  const t = useTranslations("individual.campaignCodes");
  const tOwner = useTranslations("individual.ownerTypes");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const q = useCampaignCodes();
  const toggle = useSetCampaignCodeDisabled();
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [closing, setClosing] = useState<CampaignCode | null>(null);
  const items = q.data ?? [];

  const openForm = () => {
    setFormKey((k) => k + 1);
    setFormOpen(true);
  };

  const setDisabled = (code: CampaignCode, disabled: boolean) => {
    toggle.mutate(
      { id: code.id, disabled },
      {
        onSuccess: () => {
          toast.success(t(disabled ? "closed" : "reopened"));
          setClosing(null);
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 id="campaign-codes-title" className="text-2xl font-bold tracking-tight">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <Button size="sm" onClick={openForm} className="shrink-0">
          <Plus />
          {t("createNew")}
        </Button>
      </div>

      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : q.isError ? (
        <div className="space-y-2">
          <QueryErrorState onRetry={() => void q.refetch()} />
          {apiErrorCode(q.error) === "CONFIG_MISSING" ? <p className="text-xs text-muted-foreground">{t("migrationNote")}</p> : null}
        </div>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        // Dar ekranda yatay kaydırılır; klavyeyle de kaydırılabilsin diye bölge odaklanabilir.
        <div
          role="region"
          aria-labelledby="campaign-codes-title"
          tabIndex={0}
          className="overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Table className="[&_td]:whitespace-nowrap [&_th]:whitespace-nowrap [&_thead_tr]:bg-muted/40">
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.code")}</TableHead>
                <TableHead>{t("cols.name")}</TableHead>
                <TableHead>{t("cols.owner")}</TableHead>
                <TableHead>{t("cols.lastValidDay")}</TableHead>
                <TableHead>{t("cols.status")}</TableHead>
                <TableHead className="text-right">{t("cols.signups")}</TableHead>
                <TableHead>{t("cols.createdAt")}</TableHead>
                <TableHead className="text-right">{t("cols.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((code) => (
                <TableRow key={code.id} className={cn(code.status !== "active" && "text-muted-foreground")}>
                  <TableCell className="font-mono font-semibold text-foreground">{code.code}</TableCell>
                  <TableCell className="max-w-64 truncate" title={code.name}>
                    {code.name}
                  </TableCell>
                  <TableCell>
                    <span className="block max-w-56 truncate" title={code.ownerName}>
                      {code.ownerName}
                    </span>
                    <span className="text-xs text-muted-foreground">{tOwner(code.ownerType)}</span>
                  </TableCell>
                  <TableCell>{code.lastValidDay ? formatIsoDay(code.lastValidDay) : t("noExpiry")}</TableCell>
                  <TableCell>
                    <StatusPill status={code.status} />
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums text-foreground">{code.signups}</TableCell>
                  <TableCell>{formatTimestampDay(code.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    {code.disabledAt ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDisabled(code, false)}
                        disabled={toggle.isPending}
                        aria-label={`${t("reopen")}: ${code.code}`}
                      >
                        <RotateCcw />
                        {t("reopen")}
                      </Button>
                    ) : (
                      <Button size="sm" variant="destructive-outline" onClick={() => setClosing(code)} aria-label={`${t("close")}: ${code.code}`}>
                        <Lock />
                        {t("close")}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("signupsNote")}</p>

      <CampaignCodeDialog key={formKey} open={formOpen} onOpenChange={setFormOpen} />

      <Dialog open={!!closing} onOpenChange={(o) => !o && !toggle.isPending && setClosing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("closeConfirmTitle")}</DialogTitle>
            <DialogDescription>{closing ? t("closeConfirm", { code: closing.code }) : ""}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(null)} disabled={toggle.isPending}>
              {tCommon("cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => closing && setDisabled(closing, true)}
              disabled={toggle.isPending}
              aria-busy={toggle.isPending}
            >
              {toggle.isPending ? <Loader2 className="animate-spin" /> : <Lock />}
              {t("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
