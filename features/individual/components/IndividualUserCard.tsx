"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Gift, Loader2, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiErrorCode, apiErrorFieldDetail } from "@/lib/api/errors";
import { canRevokeGift, type UserGiftEvent } from "@/lib/domain/individual/gifts";
import type { StoreStatus } from "@/lib/domain/individual/store-subscriptions";
import {
  gradeLevelLabel,
  type AccountKind,
  type IndividualUserCard as UserCard,
  type UserReferral,
  type UserSubscription,
  type UserWebPaymentState,
} from "@/lib/domain/individual/user-lookup";
import { formatPayerPhone } from "@/lib/domain/individual/web-payments";
import { useApiErrorMessage } from "@/lib/hooks/use-api-error-message";
import { cn } from "@/lib/utils";
import { useResyncStoreSubscription } from "../mutations";
import { GiftGrantDialog, GiftRevokeDialog } from "./IndividualGiftDialogs";
import { IndividualUserDeleteDialog } from "./IndividualUserDeleteDialog";
import { formatKurus, formatTimestampDay, formatTimestampDayTime } from "./format";

const STATUS_TONE: Record<StoreStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  grace: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  expired: "bg-muted text-muted-foreground",
  refunded: "bg-muted text-muted-foreground",
};

const PAYMENT_TONE: Record<UserWebPaymentState, string> = {
  granted: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  needs_refund: "bg-destructive/15 text-destructive",
  refunded: "bg-muted text-muted-foreground",
  pending: "bg-muted text-muted-foreground",
  failed: "bg-muted text-muted-foreground",
};

const PILL = "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium";

/** Hesap türü: "Bireysel" / "Kurum öğrencisi · <kurum adı>" / "Öğrenci kaydı yok". Okul verisi gösterilmez (CG2). */
export function useAccountKindLabel() {
  const t = useTranslations("individual.users.account");
  return (account: AccountKind): string => {
    if (account.kind === "individual") return t("individual");
    if (account.kind === "none") return t("none");
    return account.institutionNames.length > 0 ? t("school", { names: account.institutionNames.join(", ") }) : t("schoolUnnamed");
  };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function ReferralText({ referral }: { referral: UserReferral | null }) {
  const t = useTranslations("individual.users.record");
  const tSource = useTranslations("individual.sources");
  if (!referral) return <>{t("noReferral")}</>;
  if (referral.source === "campaign") {
    const detail = [referral.code, referral.name ? `(${referral.name})` : null].filter(Boolean).join(" ");
    return <>{detail ? `${tSource("campaign")} · ${detail}` : tSource("campaign")}</>;
  }
  return <>{referral.name ? `${tSource(referral.source)} · ${referral.name}` : tSource(referral.source)}</>;
}

/** Hesap bilgisi + bireysel kayıt (yalnız bireysel kurumda öğrenci satırı varsa). */
function AccountFields({ card }: { card: UserCard }) {
  const t = useTranslations("individual.users");
  const tHeard = useTranslations("individual.heardFrom");
  const kindLabel = useAccountKindLabel();
  const record = card.individual;
  return (
    <>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("card.accountType")}>{kindLabel(card.account)}</Field>
        <Field label={t("card.phone")}>
          <span className="tabular-nums">{card.phone ? formatPayerPhone(card.phone) : t("card.noPhone")}</span>
        </Field>
        <Field label={t("card.email")}>{card.email ?? t("card.noEmail")}</Field>
        <Field label={t("card.createdAt")}>
          <span className="tabular-nums">{card.createdAt ? formatTimestampDay(card.createdAt) : t("card.unknown")}</span>
        </Field>
        <Field label={t("card.lastSignIn")}>
          <span className="tabular-nums">{card.lastSignInAt ? formatTimestampDayTime(card.lastSignInAt) : t("card.unknown")}</span>
        </Field>
        <Field label={t("card.accountId")}>
          <span className="font-mono text-xs">{card.userId}</span>
        </Field>
      </dl>
      {record ? (
        <Section title={t("record.title")}>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t("record.grade")}>{record.gradeLevel !== null ? gradeLevelLabel(record.gradeLevel) : t("record.unknown")}</Field>
            {"city" in record ? <Field label={t("record.city")}>{record.city ?? t("record.unknown")}</Field> : null}
            <Field label={t("record.referral")}>
              <ReferralText referral={record.referral} />
            </Field>
            {"heardFrom" in record ? (
              <Field label={t("record.heardFrom")}>{record.heardFrom ? tHeard(record.heardFrom) : t("record.noAnswer")}</Field>
            ) : null}
          </dl>
        </Section>
      ) : null}
    </>
  );
}

function SubscriptionStatus({ item }: { item: UserSubscription }) {
  const t = useTranslations("individual.users.subscriptions");
  const tStore = useTranslations("individual.storeSubscriptions");
  return (
    <div className="space-y-1">
      <span className={cn(PILL, STATUS_TONE[item.status])}>{tStore(`statuses.${item.status}`)}</span>
      {!item.bound ? <span className="block text-xs text-destructive">{t("unbound")}</span> : null}
      {item.status === "grace" ? <span className="block text-xs text-amber-700 dark:text-amber-300">{tStore("graceHint")}</span> : null}
    </div>
  );
}

function RenewalText({ item }: { item: UserSubscription }) {
  const t = useTranslations("individual.storeSubscriptions.renewal");
  if (item.platform === "web" || item.platform === "gift" || item.autoRenew == null) return <>{t("unknown")}</>;
  if (item.autoRenew) return <>{t("on")}</>;
  const live = item.status === "active" || item.status === "grace";
  return <span className={cn(live && "text-amber-700 dark:text-amber-300")}>{live ? t("off") : t("offEnded")}</span>;
}

/** AI Koç hakları: kaynak (+ "Deneme"), ürün, durum, dönem sonu, 421 sütunları (varsa) ve mağaza satırında yeniden çek. */
function SubscriptionsTable({ card }: { card: UserCard }) {
  const t = useTranslations("individual.users");
  const tStore = useTranslations("individual.storeSubscriptions");
  const errorText = useApiErrorMessage();
  const resync = useResyncStoreSubscription();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<UserSubscription | null>(null);

  const run = (item: UserSubscription) => {
    setPendingId(item.id);
    resync.mutate(
      { userId: card.userId, subscriptionId: item.id },
      {
        onSuccess: (result) => {
          if (result.result === "applied") {
            const status = tStore(`statuses.${result.status}`);
            toast.success(
              result.periodEnd
                ? t("resync.appliedWithEnd", { status, date: formatTimestampDay(result.periodEnd) })
                : t("resync.applied", { status })
            );
          } else if (result.result === "not_found") toast.info(t("resync.notFound"));
          else toast.error(t("resync.unknownProduct"));
        },
        onError: (e) => {
          if (apiErrorCode(e) === "CONFIG_MISSING") toast.error(t("resync.notConfigured"));
          else toast.error(apiErrorFieldDetail(e) ?? errorText(e));
        },
        onSettled: () => setPendingId(null),
      }
    );
  };

  if (card.subscriptions.length === 0) return <p className="text-sm text-muted-foreground">{t("subscriptions.empty")}</p>;
  return (
    <div
      role="region"
      aria-label={t("subscriptions.tableLabel")}
      tabIndex={0}
      className="overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <table className="w-full text-sm [&_td]:align-top [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">{t("subscriptions.cols.source")}</TableHead>
            <TableHead scope="col">{t("subscriptions.cols.product")}</TableHead>
            <TableHead scope="col">{t("subscriptions.cols.status")}</TableHead>
            <TableHead scope="col">{t("subscriptions.cols.periodEnd")}</TableHead>
            {card.storeColumns ? <TableHead scope="col">{t("subscriptions.cols.renewal")}</TableHead> : null}
            {card.storeColumns ? <TableHead scope="col">{t("subscriptions.cols.syncedAt")}</TableHead> : null}
            <TableHead scope="col">
              <span className="sr-only">{t("subscriptions.cols.actions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {card.subscriptions.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <span className="block">{t(`subscriptions.platforms.${item.platform}`)}</span>
                {item.sandbox ? (
                  <span className={cn(PILL, "mt-1 bg-amber-500/15 text-amber-700 dark:text-amber-300")} title={tStore("sandboxHint")}>
                    {tStore("sandbox")}
                  </span>
                ) : null}
              </TableCell>
              <TableCell>
                <span title={item.productId}>{item.productLabel}</span>
              </TableCell>
              <TableCell>
                <SubscriptionStatus item={item} />
              </TableCell>
              <TableCell className="tabular-nums">{item.periodEnd ? formatTimestampDay(item.periodEnd) : "—"}</TableCell>
              {card.storeColumns ? (
                <TableCell>
                  <RenewalText item={item} />
                </TableCell>
              ) : null}
              {card.storeColumns ? (
                <TableCell className="tabular-nums">{item.syncedAt ? formatTimestampDayTime(item.syncedAt) : "—"}</TableCell>
              ) : null}
              <TableCell className="text-right">
                {item.canResync ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => run(item)}
                    disabled={resync.isPending}
                    aria-busy={pendingId === item.id}
                  >
                    {pendingId === item.id ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                    {t("subscriptions.resync")}
                  </Button>
                ) : null}
                {card.giftEvents && canRevokeGift(item) ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setRevoking(item)}>
                    <Undo2 />
                    {t("gift.revoke")}
                  </Button>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </table>
      <GiftRevokeDialog card={card} subscription={revoking} onClose={() => setRevoking(null)} />
    </div>
  );
}

/** Hediye geçmişi (440 defteri): kim, ne zaman, kaç gün / geri alma, not. */
function GiftHistory({ events }: { events: UserGiftEvent[] }) {
  const t = useTranslations("individual.users.gift");
  if (events.length === 0) return <p className="text-sm text-muted-foreground">{t("historyEmpty")}</p>;
  return (
    <ul aria-label={t("historyLabel")} className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card/60 text-sm">
      {events.map((e) => (
        <li key={e.id} className="space-y-0.5 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">
              {e.kind === "grant" ? t(`history.${e.outcome}`, { days: e.days ?? 0 }) : t(`history.${e.outcome}`)}
            </span>
            {e.periodEndAfter && e.outcome !== "paid_active" ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("historyEnd", { date: formatTimestampDay(e.periodEndAfter) })}
              </span>
            ) : null}
          </div>
          <p className="break-words text-muted-foreground">{e.note}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("historyBy", { actor: e.actor, date: formatTimestampDayTime(e.createdAt) })}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** "Hediye ver" (440): yalnız AI Koç; ücretli hak sürüyorsa kapalı (panel de reddeder). 440 yoksa bölüm gizli. */
function GiftSection({ card }: { card: UserCard }) {
  const t = useTranslations("individual.users.gift");
  const [open, setOpen] = useState(false);
  if (!card.giftEvents) return null;
  return (
    <Section title={t("title")} hint={t("hint")}>
      {card.gift.allowed ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{t("grantHint")}</p>
          <Button type="button" onClick={() => setOpen(true)} className="self-start sm:self-auto">
            <Gift />
            {t("grant")}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("blockedPaid")}</p>
      )}
      <GiftHistory events={card.giftEvents} />
      <GiftGrantDialog card={open ? card : null} onClose={() => setOpen(false)} />
    </Section>
  );
}

/** Web ödemeleri (420 yoksa bölüm hiç gösterilmez). */
function WebPaymentsList({ card }: { card: UserCard }) {
  const t = useTranslations("individual.users.webPayments");
  const payments = card.webPayments ?? [];
  if (payments.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div
      role="region"
      aria-label={t("tableLabel")}
      tabIndex={0}
      className="overflow-x-auto rounded-2xl border border-border/60 bg-card/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <table className="w-full text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">{t("cols.date")}</TableHead>
            <TableHead scope="col">{t("cols.orderId")}</TableHead>
            <TableHead scope="col">{t("cols.product")}</TableHead>
            <TableHead scope="col" className="text-right">
              {t("cols.amount")}
            </TableHead>
            <TableHead scope="col">{t("cols.status")}</TableHead>
            <TableHead scope="col">{t("cols.periodEnd")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payments.map((p) => (
            <TableRow key={p.orderId}>
              <TableCell className="tabular-nums">{formatTimestampDayTime(p.paidAt ?? p.createdAt)}</TableCell>
              <TableCell className="font-mono text-xs">{p.orderId}</TableCell>
              <TableCell>
                <span title={p.productId}>{p.productLabel}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatKurus(p.amountKurus)}</TableCell>
              <TableCell>
                <span className={cn(PILL, PAYMENT_TONE[p.state])}>{t(`states.${p.state}`)}</span>
                {p.refundedKurus ? (
                  <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                    {t("refundedAmount", { amount: formatKurus(p.refundedKurus) })}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="tabular-nums">{p.periodEnd ? formatTimestampDay(p.periodEnd) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </table>
    </div>
  );
}

/** Bağlı Google / Apple hesapları (B2C görev 82, SG16): salt okunur, kaldırma yok (438 yoksa bölüm hiç gösterilmez). */
function SocialIdentitiesList({ card }: { card: UserCard }) {
  const t = useTranslations("individual.users.socialIdentities");
  const items = card.socialIdentities ?? [];
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.provider} className="rounded-2xl border border-border/60 bg-card/60 p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold">{t(`providers.${item.provider}`)}</span>
            <span className="text-muted-foreground tabular-nums">
              {t("linkedAt", { date: formatTimestampDay(item.linkedAt) })}
              {" · "}
              {item.lastUsedAt ? t("lastUsedAt", { date: formatTimestampDayTime(item.lastUsedAt) }) : t("neverUsed")}
            </span>
          </div>
          <p className="text-muted-foreground">
            {item.email ?? t("noEmail")}
            {item.privateRelay ? ` (${t("privateRelay")})` : null}
          </p>
          {item.appleTokenStored !== null ? (
            <p className={cn("text-xs", item.appleTokenStored ? "text-muted-foreground" : "text-destructive")}>
              {item.appleTokenStored ? t("appleToken.stored") : t("appleToken.missing")}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Silme bölümü: uygunsa düğme + onay penceresi; değilse nedeni (sunucu da reddeder, CG4). */
function DeleteSection({ card, onDeleted }: { card: UserCard; onDeleted: () => void }) {
  const t = useTranslations("individual.users.delete");
  const [open, setOpen] = useState(false);
  return (
    <Section title={t("title")}>
      {card.deletion.allowed ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
          <Button type="button" variant="destructive" onClick={() => setOpen(true)} className="self-start sm:self-auto">
            <Trash2 />
            {t("button")}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{card.deletion.block ? t(`blocked.${card.deletion.block}`) : null}</p>
      )}
      <IndividualUserDeleteDialog
        card={open ? card : null}
        onClose={() => setOpen(false)}
        onDeleted={() => {
          setOpen(false);
          onDeleted();
        }}
      />
    </Section>
  );
}

/**
 * Kullanıcı kartı (salt okunur bilgi + iki düğme). Kurum öğrencisinde yalnız kurum adı + AI Koç hakları / web ödemeleri
 * görünür (okul verisi yok, CG2). Eksik migration'ın alanı / sütunu / bölümü gizlidir.
 */
export function IndividualUserCard({ card, onDeleted }: { card: UserCard; onDeleted: () => void }) {
  const t = useTranslations("individual.users");
  return (
    <article aria-label={t("card.label")} className="space-y-5 rounded-2xl border border-border/60 bg-card/60 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{card.fullName ?? t("unknownName")}</h2>
      <AccountFields card={card} />
      <Section title={t("subscriptions.title")}>
        <SubscriptionsTable card={card} />
      </Section>
      <GiftSection card={card} />
      {card.webPayments ? (
        <Section title={t("webPayments.title")} hint={t("webPayments.hint")}>
          <WebPaymentsList card={card} />
        </Section>
      ) : null}
      {card.socialIdentities ? (
        <Section title={t("socialIdentities.title")} hint={t("socialIdentities.hint")}>
          <SocialIdentitiesList card={card} />
        </Section>
      ) : null}
      <DeleteSection card={card} onDeleted={onDeleted} />
    </article>
  );
}
