/**
 * AI Koç hediyesi — yalnız CRM'den ELLE (B2C, kullanıcı kararı 27.11). Saf kurallar + panel yanıtının ayrıştırılması.
 *
 * Panel (Edoras) 440: `individual_crm_grant_gift(user, gün, not, kim)` ve `individual_crm_revoke_gift(user, satır, not,
 * kim)`; defter `individual_gift_events`. CRM bu işlevleri panel veritabanında doğrudan çağırır (iade işareti gibi).
 *   - Ver: hazır 7 / 30 / 90 gün ya da elle 1–365 gün; not ZORUNLU (3–500). Ücretli paketi (App Store / Google Play /
 *     web) sürene verilmez. Süren hediyeye GÜNLER EKLENİR (kalan 5 + 30 = 35).
 *   - Geri al: etkin hediye satırı HEMEN biter (satır silinmez); not ZORUNLU.
 * Türkiye geneli denemenin otomatik 7 günü KALDIRILDI (429 sadeleşti).
 */

export const GIFT_PRESET_DAYS = [7, 30, 90] as const;
export const GIFT_MIN_DAYS = 1;
export const GIFT_MAX_DAYS = 365;
export const GIFT_NOTE_MIN = 3;
export const GIFT_NOTE_MAX = 500;
/** Kartta en çok bu kadar hediye olayı (en yeni üstte). */
export const USER_GIFT_EVENT_LIMIT = 20;

export const GIFT_MESSAGES = {
  daysRange: `Gün sayısı ${GIFT_MIN_DAYS} ile ${GIFT_MAX_DAYS} arasında olmalı.`,
  noteRequired: `Not yazın (en az ${GIFT_NOTE_MIN} karakter).`,
  noteTooLong: `Not en çok ${GIFT_NOTE_MAX} karakter olabilir.`,
  paidActive: "Öğrencinin ücretli AI Koç paketi sürüyor; hediye verilmez.",
} as const;

/** Gün kutusundaki değer → tam sayı gün; aralık dışı ya da tam sayı değilse null. */
export function parseGiftDays(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value.trim()) : Number.NaN;
  return Number.isInteger(n) && n >= GIFT_MIN_DAYS && n <= GIFT_MAX_DAYS ? n : null;
}

/** Not geçerli mi (kırpılmış uzunluk). */
export function giftNoteProblem(note: string): "required" | "too_long" | null {
  const len = note.trim().length;
  if (len < GIFT_NOTE_MIN) return "required";
  if (len > GIFT_NOTE_MAX) return "too_long";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Ver / geri al düğmesi ne zaman açık
// ---------------------------------------------------------------------------------------------------------------------

const PAID_PLATFORMS = ["ios", "android", "web"] as const;
const LIVE = ["active", "grace"] as const;

type SubscriptionLike = { platform: string; status: string };

/** "Hediye ver" kapalı mı: ücretli (mağaza / web) hak sürüyorsa `paid_active` (panel de reddeder). */
export function giftGrantBlock(subscriptions: readonly SubscriptionLike[]): "paid_active" | null {
  const paid = subscriptions.some(
    (s) => (PAID_PLATFORMS as readonly string[]).includes(s.platform) && (LIVE as readonly string[]).includes(s.status)
  );
  return paid ? "paid_active" : null;
}

/** "Geri al" yalnız bugün etkin hediye satırında (durum, süreye göre hesaplanmış etkin durumdur). */
export function canRevokeGift(subscription: SubscriptionLike): boolean {
  return subscription.platform === "gift" && subscription.status === "active";
}

// ---------------------------------------------------------------------------------------------------------------------
// Panel yanıtları
// ---------------------------------------------------------------------------------------------------------------------

export const GIFT_GRANT_OUTCOMES = ["started", "extended", "paid_active"] as const;
export type GiftGrantOutcome = (typeof GIFT_GRANT_OUTCOMES)[number];
export interface GiftGrantResult {
  outcome: GiftGrantOutcome;
  periodEnd: string | null;
}

export type GiftRejectField = "days" | "note" | "actor" | "subscription";

/** Panelin ret yanıtı (`ok: false`): alan doğrulaması ya da hesap yok. */
export type GiftReject = { reject: "invalid"; field: GiftRejectField | null } | { reject: "not_found" } | { reject: "unexpected" };

function objectOf(data: unknown): Record<string, unknown> | null {
  return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
}

function rejectOf(obj: Record<string, unknown>): GiftReject {
  if (obj.outcome === "not_found") return { reject: "not_found" };
  if (obj.outcome === "invalid") {
    const field = obj.field;
    return {
      reject: "invalid",
      field: field === "days" || field === "note" || field === "actor" || field === "subscription" ? field : null,
    };
  }
  return { reject: "unexpected" };
}

export function parseGiftGrantResult(data: unknown): GiftGrantResult | GiftReject {
  const obj = objectOf(data);
  if (!obj) return { reject: "unexpected" };
  if (obj.ok !== true) return rejectOf(obj);
  const outcome = obj.outcome;
  if (typeof outcome !== "string" || !(GIFT_GRANT_OUTCOMES as readonly string[]).includes(outcome)) return { reject: "unexpected" };
  return {
    outcome: outcome as GiftGrantOutcome,
    periodEnd: outcome !== "paid_active" && typeof obj.period_end === "string" ? obj.period_end : null,
  };
}

export const GIFT_REVOKE_OUTCOMES = ["revoked", "not_active"] as const;
export type GiftRevokeOutcome = (typeof GIFT_REVOKE_OUTCOMES)[number];
export interface GiftRevokeResult {
  outcome: GiftRevokeOutcome;
}

export function parseGiftRevokeResult(data: unknown): GiftRevokeResult | GiftReject {
  const obj = objectOf(data);
  if (!obj) return { reject: "unexpected" };
  if (obj.ok !== true) return rejectOf(obj);
  const outcome = obj.outcome;
  if (typeof outcome !== "string" || !(GIFT_REVOKE_OUTCOMES as readonly string[]).includes(outcome)) return { reject: "unexpected" };
  return { outcome: outcome as GiftRevokeOutcome };
}

export function isGiftReject(value: GiftGrantResult | GiftRevokeResult | GiftReject): value is GiftReject {
  return "reject" in value;
}

// ---------------------------------------------------------------------------------------------------------------------
// Defter (kartta "Hediye geçmişi")
// ---------------------------------------------------------------------------------------------------------------------

export const GIFT_EVENT_OUTCOMES = ["started", "extended", "paid_active", "revoked", "not_active"] as const;
export type GiftEventOutcome = (typeof GIFT_EVENT_OUTCOMES)[number];

/** Edoras `individual_gift_events` satırı. */
export interface UserGiftEventRow {
  id: string;
  subscription_id: string | null;
  kind: string;
  days: number | null;
  note: string;
  actor: string;
  outcome: string;
  period_end_after: string | null;
  created_at: string;
}

export interface UserGiftEvent {
  id: string;
  kind: "grant" | "revoke";
  days: number | null;
  note: string;
  actor: string;
  outcome: GiftEventOutcome;
  periodEndAfter: string | null;
  createdAt: string;
}

/** En yeni üstte; kısıt dışı satır atılır. */
export function buildUserGiftEvents(rows: readonly UserGiftEventRow[]): UserGiftEvent[] {
  const out: UserGiftEvent[] = [];
  for (const row of rows) {
    if (row.kind !== "grant" && row.kind !== "revoke") continue;
    if (!(GIFT_EVENT_OUTCOMES as readonly string[]).includes(row.outcome)) continue;
    out.push({
      id: row.id,
      kind: row.kind,
      days: row.kind === "grant" ? row.days : null,
      note: row.note,
      actor: row.actor,
      outcome: row.outcome as GiftEventOutcome,
      periodEndAfter: row.period_end_after,
      createdAt: row.created_at,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}
