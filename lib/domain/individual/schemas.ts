/**
 * Bireysel (B2C) uçlarının girdi şemaları — kampanya kodu ekle / kapat / yeniden aç. Form aynı kuralları
 * `campaignCodeProblem` ile uygular; panel veritabanının kısıtları (418 `campaign_codes`) son savunmadır.
 */
import { z } from "zod";
import { isIsoDate } from "@/lib/domain/institutions/rules";
import { GIFT_MAX_DAYS, GIFT_MESSAGES, GIFT_MIN_DAYS, GIFT_NOTE_MAX, GIFT_NOTE_MIN } from "./gifts";
import { CAMPAIGN_CODE_MESSAGES, CAMPAIGN_OWNER_TYPES, campaignCodeProblem, normalizeCampaignCode } from "./campaign-codes";

/** 418: `char_length(btrim(name|owner_name)) between 1 and 120`. */
export const CAMPAIGN_TEXT_MAX = 120;

export const CAMPAIGN_MSG = {
  nameRequired: "Kampanya adı zorunlu",
  ownerRequired: "Sahibinin adı zorunlu",
  tooLong: `En çok ${CAMPAIGN_TEXT_MAX} karakter`,
  ownerType: "Sahibin türünü seçin",
  date: "Geçerli bir tarih seçin",
  pastDay: "Son geçerli gün bugünden önce olamaz",
} as const;

/** Son geçerli gün: boş = süresiz; doluysa bugün ya da sonrası (İstanbul günü). Hata mesajı ya da null. */
export function lastValidDayProblem(value: string | null, today: string): string | null {
  if (value === null) return null;
  if (!isIsoDate(value)) return CAMPAIGN_MSG.date;
  return value < today ? CAMPAIGN_MSG.pastDay : null;
}

/**
 * POST /api/individual/campaign-codes. `today` (İstanbul günü) dışarıdan: geçmiş gün reddi test edilebilsin. Çıktıdaki
 * `code` kanonik biçimdedir (ör. " acı-2027 " → "ACI2027").
 */
export function campaignCodeCreateSchema(today: string) {
  // Alan düzeyinde denetim: nesne düzeyindeki superRefine diğer alanlar geçmeden çalışmaz, form bütün hataları birden göstersin.
  return z.object({
    code: z
      .string()
      .superRefine((value, ctx) => {
        const problem = campaignCodeProblem(value);
        if (problem) ctx.addIssue({ code: "custom", message: CAMPAIGN_CODE_MESSAGES[problem] });
      })
      .transform((value) => normalizeCampaignCode(value) as string),
    name: z.string().trim().min(1, CAMPAIGN_MSG.nameRequired).max(CAMPAIGN_TEXT_MAX, CAMPAIGN_MSG.tooLong),
    ownerName: z.string().trim().min(1, CAMPAIGN_MSG.ownerRequired).max(CAMPAIGN_TEXT_MAX, CAMPAIGN_MSG.tooLong),
    ownerType: z.enum(CAMPAIGN_OWNER_TYPES, { error: CAMPAIGN_MSG.ownerType }),
    lastValidDay: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null))
      .superRefine((value, ctx) => {
        const problem = lastValidDayProblem(value, today);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      }),
  });
}
export type CampaignCodeCreateInput = z.output<ReturnType<typeof campaignCodeCreateSchema>>;

/** PATCH /api/individual/campaign-codes/{id}: `disabled: true` = Kapat, `false` = Yeniden aç. */
export const campaignCodeStateSchema = z.object({ disabled: z.boolean() });
export type CampaignCodeStateInput = z.output<typeof campaignCodeStateSchema>;

/**
 * POST /api/individual/users (Kullanıcı ara, L11 grill HK14 20.11): arama değeri (telefon / e-posta) GÖVDEDE — adres
 * satırında olsaydı tarayıcı geçmişine ve sunucu / vekil erişim günlüğüne düşerdi. Biçim `parseUserLookupQuery`'de.
 */
export const userLookupSearchSchema = z.object({ q: z.string().max(320, "Arama değeri çok uzun") });
export type UserLookupSearchInput = z.output<typeof userLookupSearchSchema>;

/**
 * POST /api/individual/users/{userId}/delete (G9 CG4): `confirm` = telefonun son 4 hanesi (telefon yoksa e-postanın
 * tamamı); sunucu DB'deki bilgiyle yeniden denetler. `acknowledgeSubscription`: etkin AI Koç hakkı uyarısından sonra
 * "Yine de sil" (yalnız tam `true`).
 */
export const individualUserDeleteSchema = z.object({
  confirm: z.string().max(254, "Onay bilgisi çok uzun"),
  acknowledgeSubscription: z.boolean().optional().default(false),
});
export type IndividualUserDeleteInput = z.output<typeof individualUserDeleteSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// AI Koç hediyesi — elle (440, 27.11): gün 1–365 + not zorunlu; geri alma notu zorunlu.
// ---------------------------------------------------------------------------------------------------------------------

const giftNoteSchema = z
  .string({ error: GIFT_MESSAGES.noteRequired })
  .trim()
  .min(GIFT_NOTE_MIN, GIFT_MESSAGES.noteRequired)
  .max(GIFT_NOTE_MAX, GIFT_MESSAGES.noteTooLong);

export const individualGiftGrantSchema = z.object({
  days: z
    .number({ error: GIFT_MESSAGES.daysRange })
    .int(GIFT_MESSAGES.daysRange)
    .min(GIFT_MIN_DAYS, GIFT_MESSAGES.daysRange)
    .max(GIFT_MAX_DAYS, GIFT_MESSAGES.daysRange),
  note: giftNoteSchema,
});
export type IndividualGiftGrantInput = z.output<typeof individualGiftGrantSchema>;

export const individualGiftRevokeSchema = z.object({ note: giftNoteSchema });
export type IndividualGiftRevokeInput = z.output<typeof individualGiftRevokeSchema>;
