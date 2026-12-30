/**
 * Kampanya kodu kuralları — Bireysel (B2C) görev 93, grill KA12 (19.11). Saf, framework'süz; tarayıcıda da çalışır.
 *
 * Kampanya kodu CRM'de üretilir (ad, sahibi + türü, okunur kod, isteğe bağlı son gün, çok kişilik) ve panelin
 * `campaign_codes` tablosuna (Edoras migration 418) yazılır. Kod YALNIZ getiren (atıf) yazar, hediye vermez. Silinmez:
 * "Kapat" (`disabled_at`), gerekirse "Yeniden aç".
 *
 * ⚠️ Kod biçimi panelle BİREBİR: panel `lib/signup-code.ts` (canonicalSignupCode / isAllowedCampaignCode /
 * normalizeCampaignCode) + `lib/join-code-format.ts` (normalizeJoinCode). Kayıttaki tek "Kodun var mı?" alanı önce sınıf
 * kodu (8 karakter, katıl kodu alfabesi), sonra kampanya kodu arar → katıl kodu biçimine düşen kampanya kodu YASAK.
 * Panelde biri değişirse burası da değişir (testler: campaign-codes.test.ts ↔ panel scripts/signup-code.test.ts).
 */
import { addDays, todayIso } from "@/lib/domain/institutions/rules";

// ---------------------------------------------------------------------------------------------------------------------
// Kod biçimi (panel kopyası)
// ---------------------------------------------------------------------------------------------------------------------

/** Panel `lib/join-code-format.ts` JOIN_CODE_ALPHABET (0, 1, O, I, L yok). */
export const JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 8;

/** Panel `normalizeJoinCode`: boşluk/tire atılır, büyük harf; 8 karakterin hepsi katıl alfabesindeyse kod, değilse null. */
export function normalizeJoinCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.replace(/[\s-]/g, "").toLocaleUpperCase("en-US");
  if (code.length !== JOIN_CODE_LENGTH) return null;
  for (const ch of code) if (!JOIN_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

export const CAMPAIGN_CODE_MIN_LENGTH = 4;
export const CAMPAIGN_CODE_MAX_LENGTH = 12;
const CAMPAIGN_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

/**
 * Panel `canonicalSignupCode`: kırpılır, boşluk ve tire atılır, Türkçe ı/i/İ → I, büyük harf. Yalnız A–Z ve 0–9 kalırsa
 * ve uzunluk 4–12 ise döner; değilse null (Ş, Ö gibi harfler kodda yok).
 */
export function canonicalSignupCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw
    .replace(/[\s-]/g, "")
    .replace(/[ıiİ]/g, "I")
    .toLocaleUpperCase("en-US");
  return CAMPAIGN_CODE_PATTERN.test(code) ? code : null;
}

/** Panel `isAllowedCampaignCode`: biçim uygun ve katıl kodu biçimine DÜŞMÜYOR. */
export function isAllowedCampaignCode(code: string): boolean {
  return CAMPAIGN_CODE_PATTERN.test(code) && normalizeJoinCode(code) === null;
}

/** Panel `normalizeCampaignCode`: yazılan kodu kanonik biçime çevirir; kabul edilmezse null. */
export function normalizeCampaignCode(raw: unknown): string | null {
  const code = canonicalSignupCode(raw);
  return code && isAllowedCampaignCode(code) ? code : null;
}

export type CampaignCodeProblem = "format" | "join_code_shape";

export const CAMPAIGN_CODE_MESSAGES: Record<CampaignCodeProblem, string> = {
  format: "Kod 4–12 karakter olmalı; yalnız harf ve rakam (Ç, Ğ, Ö, Ş, Ü kullanılamaz).",
  join_code_shape: "Bu biçim sınıf koduyla karışır; içine 0, 1, O, I ya da L koyun veya uzunluğu değiştirin.",
};

/** Kod neden reddedilir (form ve sunucu aynı mesajı gösterir); kabul ediliyorsa null. */
export function campaignCodeProblem(raw: unknown): CampaignCodeProblem | null {
  const canonical = canonicalSignupCode(raw);
  if (!canonical) return "format";
  return isAllowedCampaignCode(canonical) ? null : "join_code_shape";
}

// ---------------------------------------------------------------------------------------------------------------------
// Sahip türü, "Nereden duydun?", getiren kaynağı — değerler panel 418 kısıtlarıyla aynı; etiketler
// messages/features/individual.tr.json (individual.ownerTypes / heardFrom / sources).
// ---------------------------------------------------------------------------------------------------------------------

/** 418 `campaign_codes.owner_type` — sıra formdaki sıra. */
export const CAMPAIGN_OWNER_TYPES = ["creator", "publisher", "ad", "school", "other"] as const;
export type CampaignOwnerType = (typeof CAMPAIGN_OWNER_TYPES)[number];

export function isCampaignOwnerType(value: unknown): value is CampaignOwnerType {
  return typeof value === "string" && (CAMPAIGN_OWNER_TYPES as readonly string[]).includes(value);
}

/** 418 + 527 `student_signup_sources.heard_from` — sıra kayıt ekranındaki sıra (panel HEARD_FROM_OPTIONS). */
export const HEARD_FROM_VALUES = [
  "instagram",
  "tiktok",
  "youtube",
  "search",
  "store",
  "friend_family",
  "school",
  "teacher",
  "national_exam",
  "other",
] as const;
export type HeardFrom = (typeof HEARD_FROM_VALUES)[number];

export function isHeardFrom(value: unknown): value is HeardFrom {
  return typeof value === "string" && (HEARD_FROM_VALUES as readonly string[]).includes(value);
}

/** 412/418 `student_referrals.source`: kurum (sınıf) kodu, kampanya kodu, öğretmen (özel ders) daveti. */
export const REFERRAL_SOURCES = ["institution", "campaign", "tutor"] as const;
export type ReferralSource = (typeof REFERRAL_SOURCES)[number];

export function isReferralSource(value: unknown): value is ReferralSource {
  return typeof value === "string" && (REFERRAL_SOURCES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------------------------------------------------
// Son geçerli gün ↔ expires_at
// ---------------------------------------------------------------------------------------------------------------------

/**
 * CRM'de "son geçerli gün" seçilir (İstanbul günü, dahil). Panel kodu `expires_at <= now` olunca reddeder → `expires_at`
 * = son günün ERTESİ günü 00:00 İstanbul (Türkiye kalıcı +03:00).
 */
export function campaignExpiresAt(lastValidDay: string): string {
  return `${addDays(lastValidDay, 1)}T00:00:00+03:00`;
}

/** `expires_at` → son geçerli İstanbul günü (gösterim). Boş ya da bozuksa null. */
export function campaignLastValidDay(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return null;
  return todayIso(new Date(ms - 1));
}

export type CampaignCodeStatus = "active" | "disabled" | "expired";

/** Kapatılan kod "Kapalı" (süresi de geçmiş olsa); kapatılmamış ama süresi geçmiş kod "Süresi doldu". */
export function campaignCodeStatus(
  row: { disabledAt: string | null; expiresAt: string | null },
  now: Date = new Date()
): CampaignCodeStatus {
  if (row.disabledAt) return "disabled";
  if (row.expiresAt) {
    const ms = Date.parse(row.expiresAt);
    if (Number.isFinite(ms) && ms <= now.getTime()) return "expired";
  }
  return "active";
}
