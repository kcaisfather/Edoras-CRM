"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { WebPayment } from "@/lib/domain/individual/types";
import { refundOutcomeMessage } from "@/lib/domain/individual/web-payments";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { useMarkWebPaymentRefunded } from "../mutations";
import { formatKurus, formatTimestampDay } from "./format";

/**
 * "İade edildi olarak işaretle" onayı (V5). İadenin kendisi PayTR panelinden ELLE yapılır; işaret öğrencinin AI Koç
 * dönemini HEMEN kapatır ve aynı döneme bağlı diğer ödemelerin süresi de biter — sayıları burada gösterilir. "Parayı
 * PayTR'den iade ettim" kutusu işaretlenmeden onay düğmesi açılmaz; ilk odak güvenli seçenekte (İptal). Dönemi mağaza
 * aboneliğine geçmiş ödemede (MS6) dönem zaten kapalıdır: erişim değişmez, önerilen (kısmi olabilen) iade tutarı yazılır.
 */
export function WebPaymentRefundDialog({ payment, onClose }: { payment: WebPayment | null; onClose: () => void }) {
  // Her açılışta kutu boş başlasın: içerik ödeme değişince yeniden kurulur.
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
  const cancelRef = useRef<HTMLButtonElement>(null);
  const checkboxId = useId();

  const submit = () => {
    mark.mutate(payment.orderId, {
      onSuccess: (result) => {
        const { tone, text } = refundOutcomeMessage(result);
        if (tone === "success") toast.success(text);
        else if (tone === "info") toast.info(text);
        else toast.error(text);
        onClose();
      },
      onError: (e) => toast.error(errorText(e)),
    });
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
        {payment.takeoverAt ? (
          <>
            <li>{t("takeover", { date: formatTimestampDay(payment.takeoverAt) })}</li>
            <li className="font-medium">{t("suggested", { amount: formatKurus(payment.refundSuggestedKurus) })}</li>
          </>
        ) : payment.hasPeriod ? (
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
        <Button variant="destructive" onClick={submit} disabled={!confirmed || mark.isPending} aria-busy={mark.isPending}>
          {mark.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
          {t("confirm")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
