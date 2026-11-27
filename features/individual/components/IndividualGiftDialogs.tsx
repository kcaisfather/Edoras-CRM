"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Gift, Loader2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { apiErrorCode, apiErrorFieldDetail } from "@/lib/api/errors";
import {
  GIFT_MAX_DAYS,
  GIFT_MIN_DAYS,
  GIFT_NOTE_MAX,
  GIFT_PRESET_DAYS,
  giftNoteProblem,
  parseGiftDays,
} from "@/lib/domain/individual/gifts";
import type { IndividualUserCard, UserSubscription } from "@/lib/domain/individual/user-lookup";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { useGrantGift, useRevokeGift } from "../mutations";
import { formatTimestampDay } from "./format";

const TEXTAREA_CLASS =
  "flex min-h-[72px] w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 md:text-sm";

type DayChoice = "7" | "30" | "90" | "custom";

/** Not kutusu (iki pencerede ortak): zorunlu, sayaç + hata. */
function NoteField({
  value,
  onChange,
  error,
  disabled,
  hint,
}: {
  value: string;
  onChange: (v: string) => void;
  error: string | null;
  disabled: boolean;
  hint: string;
}) {
  const t = useTranslations("individual.users.gift");
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{t("noteLabel")}</Label>
      <textarea
        id={id}
        className={TEXTAREA_CLASS}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={GIFT_NOTE_MAX}
        disabled={disabled}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {hint} · {t("noteCount", { count: value.trim().length, max: GIFT_NOTE_MAX })}
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useNoteError() {
  const t = useTranslations("individual.users.gift");
  return (note: string): string | null => {
    const problem = giftNoteProblem(note);
    return problem === "required" ? t("noteRequired") : problem === "too_long" ? t("noteTooLong", { max: GIFT_NOTE_MAX }) : null;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Hediye ver
// ---------------------------------------------------------------------------------------------------------------------

export function GiftGrantDialog({ card, onClose }: { card: IndividualUserCard | null; onClose: () => void }) {
  return (
    <Dialog open={!!card} onOpenChange={(open) => !open && onClose()}>
      {card ? <GrantContent key={card.userId} card={card} onClose={onClose} /> : null}
    </Dialog>
  );
}

function GrantContent({ card, onClose }: { card: IndividualUserCard; onClose: () => void }) {
  const t = useTranslations("individual.users.gift");
  const tUsers = useTranslations("individual.users");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const noteError = useNoteError();
  const grant = useGrantGift();
  const [choice, setChoice] = useState<DayChoice>("7");
  const [customDays, setCustomDays] = useState("");
  const [note, setNote] = useState("");
  const [daysError, setDaysError] = useState<string | null>(null);
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const daysId = useId();
  const daysErrorId = `${daysId}-error`;
  const liveGift = card.subscriptions.find((s) => s.platform === "gift" && s.status === "active") ?? null;

  const days = choice === "custom" ? parseGiftDays(customDays) : Number(choice);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const dErr = days === null ? t("daysRange", { min: GIFT_MIN_DAYS, max: GIFT_MAX_DAYS }) : null;
    const nErr = noteError(note);
    setDaysError(dErr);
    setNoteErr(nErr);
    if (dErr || nErr || days === null) return;
    grant.mutate(
      { userId: card.userId, days, note: note.trim() },
      {
        onSuccess: (result) => {
          if (result.outcome === "paid_active") {
            toast.error(t("paidActive"));
            return;
          }
          const date = result.periodEnd ? formatTimestampDay(result.periodEnd) : "—";
          toast.success(result.outcome === "extended" ? t("extended", { days, date }) : t("started", { days, date }));
          onClose();
        },
        onError: (err) => {
          if (apiErrorCode(err) === "CONFIG_MISSING") toast.error(t("notConfigured"));
          else toast.error(apiErrorFieldDetail(err) ?? errorText(err));
        },
      }
    );
  };

  const options = [
    ...GIFT_PRESET_DAYS.map((d) => ({ value: String(d) as DayChoice, label: t("presetDays", { days: d }) })),
    { value: "custom" as DayChoice, label: t("customDays") },
  ];

  return (
    <DialogContent
      className="sm:max-w-lg"
      onInteractOutside={(e) => grant.isPending && e.preventDefault()}
      onEscapeKeyDown={(e) => grant.isPending && e.preventDefault()}
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t("grantTitle")}</DialogTitle>
          <DialogDescription>{t("grantDescription", { name: card.fullName ?? tUsers("unknownName") })}</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>{t("grantProduct")}</li>
          <li className={liveGift ? "font-medium" : undefined}>
            {liveGift?.periodEnd ? t("grantAdds", { date: formatTimestampDay(liveGift.periodEnd) }) : t("grantNew")}
          </li>
        </ul>

        <div className="grid gap-1.5">
          <span id={`${daysId}-label`} className="text-sm font-medium">
            {t("daysLabel")}
          </span>
          <SegmentedControl<DayChoice>
            aria-label={t("daysLabel")}
            value={choice}
            onValueChange={(v) => {
              setChoice(v);
              setDaysError(null);
            }}
            options={options}
            className="self-start"
          />
          {choice === "custom" ? (
            <div className="mt-1 flex items-center gap-2">
              <Input
                id={daysId}
                type="number"
                inputMode="numeric"
                min={GIFT_MIN_DAYS}
                max={GIFT_MAX_DAYS}
                step={1}
                value={customDays}
                onChange={(e) => {
                  setCustomDays(e.target.value);
                  if (daysError) setDaysError(null);
                }}
                disabled={grant.isPending}
                className="w-28"
                aria-labelledby={`${daysId}-label`}
                aria-invalid={daysError ? true : undefined}
                aria-describedby={daysError ? daysErrorId : undefined}
                autoFocus
              />
              <span className="text-sm text-muted-foreground">{t("customDaysUnit", { max: GIFT_MAX_DAYS })}</span>
            </div>
          ) : null}
          {daysError ? (
            <p id={daysErrorId} role="alert" className="text-sm text-destructive">
              {daysError}
            </p>
          ) : null}
        </div>

        <NoteField
          value={note}
          onChange={(v) => {
            setNote(v);
            if (noteErr) setNoteErr(null);
          }}
          error={noteErr}
          disabled={grant.isPending}
          hint={t("grantNoteHint")}
        />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={grant.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" disabled={grant.isPending} aria-busy={grant.isPending}>
            {grant.isPending ? <Loader2 className="animate-spin" /> : <Gift />}
            {days !== null ? t("grantConfirm", { days }) : t("grantConfirmNoDays")}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Geri al
// ---------------------------------------------------------------------------------------------------------------------

export function GiftRevokeDialog({
  card,
  subscription,
  onClose,
}: {
  card: IndividualUserCard;
  subscription: UserSubscription | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!subscription} onOpenChange={(open) => !open && onClose()}>
      {subscription ? <RevokeContent key={subscription.id} card={card} subscription={subscription} onClose={onClose} /> : null}
    </Dialog>
  );
}

function RevokeContent({
  card,
  subscription,
  onClose,
}: {
  card: IndividualUserCard;
  subscription: UserSubscription;
  onClose: () => void;
}) {
  const t = useTranslations("individual.users.gift");
  const tUsers = useTranslations("individual.users");
  const tCommon = useTranslations("common");
  const errorText = useApiErrorMessage();
  const noteError = useNoteError();
  const revoke = useRevokeGift();
  const [note, setNote] = useState("");
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const nErr = noteError(note);
    setNoteErr(nErr);
    if (nErr) return;
    revoke.mutate(
      { userId: card.userId, subscriptionId: subscription.id, note: note.trim() },
      {
        onSuccess: (result) => {
          if (result.outcome === "revoked") toast.success(t("revoked"));
          else toast.info(t("alreadyEnded"));
          onClose();
        },
        onError: (err) => {
          if (apiErrorCode(err) === "CONFIG_MISSING") toast.error(t("notConfigured"));
          else toast.error(apiErrorFieldDetail(err) ?? errorText(err));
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
      onInteractOutside={(e) => revoke.isPending && e.preventDefault()}
      onEscapeKeyDown={(e) => revoke.isPending && e.preventDefault()}
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t("revokeTitle")}</DialogTitle>
          <DialogDescription>{t("revokeDescription", { name: card.fullName ?? tUsers("unknownName") })}</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li className="font-medium">
            {subscription.periodEnd ? t("revokeEnds", { date: formatTimestampDay(subscription.periodEnd) }) : t("revokeEndsNoDate")}
          </li>
          <li>{t("revokeWhole")}</li>
        </ul>
        <NoteField
          value={note}
          onChange={(v) => {
            setNote(v);
            if (noteErr) setNoteErr(null);
          }}
          error={noteErr}
          disabled={revoke.isPending}
          hint={t("revokeNoteHint")}
        />
        <DialogFooter>
          <Button ref={cancelRef} type="button" variant="outline" onClick={onClose} disabled={revoke.isPending}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={revoke.isPending} aria-busy={revoke.isPending}>
            {revoke.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
            {t("revokeConfirm")}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
