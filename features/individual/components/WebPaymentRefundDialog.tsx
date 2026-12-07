"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { WebPayment } from "@/lib/domain/individual/types";
import {
  canKeepAccess,
  defaultRefundKurus,
  kurusToExcel,
  parseRefundAmount,
  refundOutcomeMessage,
  refundableKurus,
} from "@/lib/domain/individual/web-payments";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { useMarkWebPaymentRefunded } from "../mutations";
import { formatKurus, formatTimestampDay } from "./format";

/**
 * İade kaydı (V5 + KI1). İadenin kendisi PayTR panelinden ELLE yapılır; burada iade edilen tutar yazılır. Kalanın tamamı
 * iade edilirse öğrencinin AI Koç dönemi HEMEN kapanır. Daha az bir tutarda, ödeme süren bir hak vermişse ekip "kapansın /
 * açık kalsın" seçer (önceden seçili değil). Dönem kapanacaksa aynı döneme bağlı diğer ödemeler gösterilir. "PayTR'den
 * iade ettim" kutusu işaretlenmeden onay düğmesi açılmaz; ilk odak güvenli seçenekte (İptal). Dönemi mağaza aboneliğine
 * geçmiş ödemede (MS6) erişim değişmez, tutar önerilen iadeyle hazır gelir.
 */
export function WebPaymentRefundDialog({ payment, onClose }: { payment: WebPayment | null; onClose: () => void }) {
  // Her açılışta alanlar baştan kurulsun: içerik ödeme değişince yeniden kurulur.
  return (
    <Dialog open={!!payment} onOpenChange={(open) => !open && onClose()}>
      {payment ? <RefundDialogContent key={payment.orderId} payment={payment} onClose={onClose} /> : null}
    </Dialog>
  );
}

function RefundDialogContent({ payment, onClose }: { payment: WebPayment; onClose: () => void }) {
  const t = useTranslations("individual.webPayments.refund");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const mark = useMarkWebPaymentRefunded();
  const [confirmed, setConfirmed] = useState(false);
  const [amountText, setAmountText] = useState(() => kurusToExcel(defaultRefundKurus(payment)));
  const [access, setAccess] = useState<"close" | "keep" | "">("");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const checkboxId = useId();
  const amountId = useId();
  const amountErrorId = useId();
  const closeId = useId();
  const keepId = useId();

  const rest = refundableKurus(payment);
  const parsed = parseRefundAmount(amountText);
  const amount = parsed !== null && parsed <= rest ? parsed : null;
  const askAccess = canKeepAccess(payment, amount);
  const closes = !askAccess || access === "close";
  const ready = confirmed && amount !== null && (!askAccess || access !== "");

  const submit = () => {
    if (amount === null) return;
    mark.mutate(
      { orderId: payment.orderId, input: { amountKurus: amount, closeAccess: closes, previousKurus: payment.refundedKurus ?? 0 } },
      {
        onSuccess: (result) => {
          const { tone, text } = refundOutcomeMessage(result);
          if (tone === "success") toast.success(text);
          else if (tone === "info") toast.info(text);
          else toast.error(text);
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  };

  return (
    <DialogContent
      className="sm:max-w-lg"
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        cancelRef.current?.focus();
      }}
      onInteractOutside={(e) => mark.isPending && e.preventDefault()}
      onEscapeKeyDown={(e) => mark.isPending && e.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription className="tabular-nums">
          {t("order", { orderId: payment.orderId, payer: payment.payer.name, amount: formatKurus(payment.amountKurus) })}
        </DialogDescription>
      </DialogHeader>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        <li className="font-medium">{t("manual")}</li>
        {payment.refundedKurus ? (
          <li>{t("alreadyPartial", { done: formatKurus(payment.refundedKurus), rest: formatKurus(rest) })}</li>
        ) : null}
        {payment.takeoverAt ? (
          <>
            <li>{t("takeover", { date: formatTimestampDay(payment.takeoverAt) })}</li>
            <li className="font-medium">{t("suggested", { amount: formatKurus(payment.refundSuggestedKurus) })}</li>
          </>
        ) : null}
      </ul>
      <div className="space-y-1.5">
        <Label htmlFor={amountId}>{t("amountLabel")}</Label>
        <Input
          id={amountId}
          inputMode="decimal"
          autoComplete="off"
          className="w-40 tabular-nums"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          disabled={mark.isPending}
          aria-invalid={amount === null}
          aria-describedby={amount === null ? amountErrorId : undefined}
        />
        {amount === null ? (
          <p id={amountErrorId} className="text-xs text-destructive">
            {t("amountInvalid", { rest: formatKurus(rest) })}
          </p>
        ) : null}
      </div>
      {askAccess ? (
        <RadioGroup value={access} onValueChange={(v) => setAccess(v as "close" | "keep")} disabled={mark.isPending} aria-label={t("accessLabel")}>
          <p className="text-sm font-medium">{t("accessLabel")}</p>
          <div className="flex items-center gap-2">
            <RadioGroupItem id={keepId} value="keep" />
            <label htmlFor={keepId} className="text-sm">
              {t("accessKeep")}
            </label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id={closeId} value="close" />
            <label htmlFor={closeId} className="text-sm">
              {t("accessClose")}
            </label>
          </div>
        </RadioGroup>
      ) : null}
      {closes && !payment.takeoverAt ? (
        <ul className="list-disc space-y-2 pl-5 text-sm">
          {payment.hasPeriod ? (
            <>
              <li>
                {t("closesPeriod", {
                  student: payment.accountDeleted ? "—" : (payment.studentName ?? t("unknownStudent")),
                })}
              </li>
              <li className={payment.otherPaidOnPeriod > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>
                {payment.otherPaidOnPeriod > 0 ? t("otherPayments", { count: payment.otherPaidOnPeriod }) : t("noOtherPayments")}
              </li>
            </>
          ) : (
            <li>{t("noPeriod")}</li>
          )}
        </ul>
      ) : null}
      <div className="flex items-center gap-2">
        <Checkbox id={checkboxId} checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} disabled={mark.isPending} />
        <label htmlFor={checkboxId} className="text-sm">
          {t("confirmManual")}
        </label>
      </div>
      <DialogFooter>
        <Button ref={cancelRef} variant="outline" onClick={onClose} disabled={mark.isPending}>
          {tCommon("cancel")}
        </Button>
        <Button variant="destructive" onClick={submit} disabled={!ready || mark.isPending} aria-busy={mark.isPending}>
          {mark.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
          {t("confirm")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
