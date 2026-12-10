/**
 * Edoras birebir SAYIM modu (kurum ayrıntısı → "Modüller ve yetkiler" → "Birebir sayım modu").
 * "2 ders saatini kapsayan bir birebir kaç ders sayılır?" — iki mod:
 *
 *  - `hours`   (varsayılan): kayıt, kapladığı ders saati kadar sayılır (11:00-12:30 = 2 ders).
 *  - `records`: süresi ne olursa olsun 1 kayıt = 1 ders.
 *
 * Edoras'taki karşılığı (kural ve şema gerçeği edoras-admin'de: `lib/private-lesson-counting.ts`):
 * `institution_feature_settings` satırı `private_lesson_counting`, jsonb `{ mode, updated_by, updated_at }`.
 * Satır yoksa ya da değer bozuksa `hours`. Kurum yöneticisi aynı satırı Edoras panelinden de değiştirebilir;
 * son yazan geçerli (mesajlaşma anahtarlarıyla aynı sözleşme). Mod YALNIZ HAK SAYIMINI değiştirir (kalan hak, profil
 * geçmişi toplamları, birebir Excel'i); yer tutma, çakışma, vekil, puantaj ve saat başına yoklama aynı kalır.
 */
import { z } from "zod";

export const PRIVATE_LESSON_COUNTING_SETTING_KEY = "private_lesson_counting";

export const PRIVATE_LESSON_COUNT_MODES = ["hours", "records"] as const;
export type PrivateLessonCountMode = (typeof PRIVATE_LESSON_COUNT_MODES)[number];

export const DEFAULT_PRIVATE_LESSON_COUNT_MODE: PrivateLessonCountMode = "hours";

export interface PrivateLessonCounting {
  mode: PrivateLessonCountMode;
  /** Kurum bu ayarı hiç yazmamış (ya da değer bozuk) → varsayılan (`hours`) geçerli. */
  isDefault: boolean;
  /** Son değişikliği yapan iz (`crm:<ad>` ya da Edoras kullanıcı kimliği); varsayılanda / eski satırda null. */
  updatedBy: string | null;
  updatedAt: string | null;
}

/**
 * Ham `value` jsonb → durum. Edoras ile AYNI kural: yalnız `mode === "records"` records sayılır; bilinmeyen / bozuk
 * değer `hours` okunur (yanlış okumak kurumun haklarını sessizce yarıya indirirdi).
 */
export function resolvePrivateLessonCounting(row: { value: unknown } | null | undefined): PrivateLessonCounting {
  const value = row?.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { mode: DEFAULT_PRIVATE_LESSON_COUNT_MODE, isDefault: true, updatedBy: null, updatedAt: null };
  }
  const record = value as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === "string" && field.trim() ? field.trim() : null);
  return {
    mode: record.mode === "records" ? "records" : "hours",
    isDefault: false,
    updatedBy: text(record.updated_by),
    updatedAt: text(record.updated_at),
  };
}

/** Yazılacak jsonb — Edoras `serializePrivateLessonCountMode` ile aynı alan adları (mobil RPC `mode`u okur). */
export function serializePrivateLessonCounting(
  mode: PrivateLessonCountMode,
  audit: { updatedBy: string; updatedAt: string }
): Record<string, string> {
  return { mode, updated_by: audit.updatedBy, updated_at: audit.updatedAt };
}

/**
 * `records` modunu bilen ilk mobil derleme (1.6.2 / 41). Eski derlemeler saat saymaya devam eder: veliler panelden
 * farklı "kalan" görür. Bu yüzden `records`, mağazadaki son derleme (`mobile_app_versions.latest_build`) İKİ
 * platformda da bu numaraya ulaşmadan AÇILAMAZ (denetim 10.12 D2; eskiden yalnız notta "sürüm ulaşmadan açma").
 */
export const RECORDS_MODE_MIN_MOBILE_BUILD = 41;
const REQUIRED_MOBILE_PLATFORMS = ["android", "ios"] as const;

export function isRecordsModeBlockedByMobile(rows: ReadonlyArray<{ platform: string; latest_build: number | null }>): boolean {
  return REQUIRED_MOBILE_PLATFORMS.some((platform) => {
    const row = rows.find((item) => item.platform === platform);
    return !row || (row.latest_build ?? 0) < RECORDS_MODE_MIN_MOBILE_BUILD;
  });
}

/** PATCH /api/institutions/{id}/private-lesson-counting */
export const privateLessonCountingSchema = z.object({
  mode: z.enum(PRIVATE_LESSON_COUNT_MODES),
  /**
   * Onay penceresi açıldığındaki mod. Verilirse ve bu arada (ör. kurum yöneticisi panelden) değiştiyse yazım
   * reddedilir — panelin "beklenen mod" kuralıyla aynı. Eski istemci göndermez.
   */
  expectedMode: z.enum(PRIVATE_LESSON_COUNT_MODES).optional(),
});
export type PrivateLessonCountingInput = z.input<typeof privateLessonCountingSchema>;
