"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorCode, apiErrorFieldDetail } from "@/lib/api/errors";
import {
  accountIdConfirmText,
  deleteConfirmationMatches,
  type IndividualUserCard,
} from "@/lib/domain/individual/user-lookup";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { useDeleteIndividualUser } from "../mutations";

/**
 * "Hesabı sil" onayı (G9 CG4). Yönetici telefonun son 4 hanesini (telefon yoksa e-postanın tamamını) yazar; düğme ancak
 * yazılan eşleşince açılır (sunucu DB'deki bilgiyle yeniden denetler). Panel etkin AI Koç hakkı için uyarı döndürürse
 * (409 INDIVIDUAL_ACTIVE_SUBSCRIPTION) metni gösterilir ve düğme "Yine de sil" olur (`acknowledgeSubscription: true`).
 * İlk odak güvenli seçenekte (İptal); istek sürerken pencere kapanmaz.
 */
export function IndividualUserDeleteDialog({
  card,
  onClose,
  onDeleted,
}: {
  card: IndividualUserCard | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  // Her açılışta alan boş başlasın: içerik hesap değişince yeniden kurulur.
  return (
    <Dialog open={!!card} onOpenChange={(open) => !open && onClose()}>
      {card ? <DeleteDialogContent key={card.userId} card={card} onClose={onClose} onDeleted={onDeleted} /> : null}
    </Dialog>
  );
}

function DeleteDialogContent({ card, onClose, onDeleted }: { card: IndividualUserCard; onClose: () => void; onDeleted: () => void }) {
  const t = useTranslations("individual.users.delete");
  const tUsers = useTranslations("individual.users");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const remove = useDeleteIndividualUser();
  const [typed, setTyped] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const errorId = useId();

  const contact = { phone: card.phone, email: card.email };
  const matches = deleteConfirmationMatches(contact, card.userId, typed);
  const confirmLabel =
    card.deletion.confirm === "phone_last4"
      ? t("confirmPhone")
      : card.deletion.confirm === "email"
        ? t("confirmEmail")
        : t("confirmAccountId", { id: accountIdConfirmText(card.userId) });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!matches || remove.isPending) return;
    setError(null);
    const acknowledgeSubscription = warning !== null;
    remove.mutate(
      { userId: card.userId, confirm: typed, acknowledgeSubscription },
      {
        onSuccess: () => {
          toast.success(t("deleted"));
          onDeleted();
        },
        onError: (err) => {
          const code = apiErrorCode(err);
          if (code === "INDIVIDUAL_ACTIVE_SUBSCRIPTION") {
            setWarning(apiErrorFieldDetail(err) ?? errorText(err));
            return;
          }
          if (code === "CONFIG_MISSING") setError(t("notConfigured"));
          else setError(apiErrorFieldDetail(err) ?? errorText(err));
        },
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
      onInteractOutside={(e) => remove.isPending && e.preventDefault()}
      onEscapeKeyDown={(e) => remove.isPending && e.preventDefault()}
    >
      <form onSubmit={submit} className="grid gap-4">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription", { name: card.fullName ?? tUsers("unknownName") })}</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li className="font-medium">{t("permanent")}</li>
          <li>{t("keptRecords")}</li>
        </ul>

        {warning ? (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{t("activeSubscriptionTitle")}</AlertTitle>
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor={inputId}>{confirmLabel}</Label>
          <Input
            id={inputId}
            name="confirm"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              if (error) setError(null);
            }}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode={card.deletion.confirm === "phone_last4" ? "numeric" : undefined}
            maxLength={254}
            disabled={remove.isPending}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
          {error ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button ref={cancelRef} type="button" variant="outline" onClick={onClose} disabled={remove.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={!matches || remove.isPending} aria-busy={remove.isPending}>
            {remove.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {warning ? t("confirmAnyway") : t("confirm")}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
