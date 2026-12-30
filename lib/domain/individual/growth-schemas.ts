/** Büyüme uçlarının girdi şemaları (reklam, günlük sayılar, karar). Son savunma 20261230120000_crm_growth kısıtlarıdır. */
import { z } from "zod";
import { isIsoDate } from "@/lib/domain/institutions/rules";
import { GROWTH_AUDIENCES, GROWTH_CHANNELS, normalizeGrowthTag } from "./growth";

export const GROWTH_DAY_MIN = "2026-01-01";
export const GROWTH_DAYS_MAX_ROWS = 400;
/** 100.000 TL. */
export const GROWTH_SPEND_MAX_KURUS = 10_000_000;
export const GROWTH_NAME_MAX = 120;
export const GROWTH_TITLE_MAX = 200;
export const GROWTH_TEXT_MAX = 1000;

export const GROWTH_MSG = {
  name: "Reklam adı zorunlu",
  tag: "Etiket küçük harf, rakam, nokta, tire ve alt çizgiden oluşur; harf ya da rakamla başlar (en çok 60)",
  budget: "Günlük bütçe 0 ile 100.000 TL arasında olmalı",
  day: "Geçerli bir gün seçin",
  future: "Gelecek gün girilemez",
  spend: "Harcama 0 ile 100.000 TL arasında olmalı",
  count: "0 ya da pozitif tam sayı girin",
  duplicate: "Aynı gün iki kez girilmiş",
  title: "Kararı yazın",
  tooLong: "Çok uzun",
} as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, GROWTH_MSG.tooLong)
    .nullish()
    .transform((v) => (v ? v : null));

const kurus = (message: string) => z.number({ error: message }).int(message).min(0, message).max(GROWTH_SPEND_MAX_KURUS, message);
const count = z.number({ error: GROWTH_MSG.count }).int(GROWTH_MSG.count).min(0, GROWTH_MSG.count).max(2_147_483_647, GROWTH_MSG.count);

/** POST /api/individual/growth/arms ve PATCH …/arms/{id} (reklamın tamamı gönderilir). */
export const growthArmSchema = z.object({
  tag: z
    .string()
    .nullish()
    .transform((v, ctx) => {
      if (!v?.trim()) return null;
      const tag = normalizeGrowthTag(v);
      if (!tag) ctx.addIssue({ code: "custom", message: GROWTH_MSG.tag });
      return tag;
    }),
  name: z.string().trim().min(1, GROWTH_MSG.name).max(GROWTH_NAME_MAX, GROWTH_MSG.tooLong),
  channel: z.enum(GROWTH_CHANNELS),
  audience: z.enum(GROWTH_AUDIENCES),
  active: z.boolean(),
  dailyBudgetKurus: kurus(GROWTH_MSG.budget),
  startedOn: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isIsoDate(v), GROWTH_MSG.day),
  note: optionalText(GROWTH_TEXT_MAX),
});
export type GrowthArmInput = z.output<typeof growthArmSchema>;

/** PUT /api/individual/growth/days: bir reklamın bir ya da birçok günü; var olan gün üzerine yazılır. */
export function growthDaysSchema(today: string) {
  const row = z.object({
    day: z
      .string()
      .refine((v) => isIsoDate(v) && v >= GROWTH_DAY_MIN, GROWTH_MSG.day)
      .refine((v) => v <= today, GROWTH_MSG.future),
    spendKurus: kurus(GROWTH_MSG.spend),
    impressions: count,
    clicks: count,
  });
  return z.object({
    armId: z.uuid(),
    rows: z
      .array(row)
      .min(1)
      .max(GROWTH_DAYS_MAX_ROWS)
      .refine((rows) => new Set(rows.map((r) => r.day)).size === rows.length, GROWTH_MSG.duplicate),
  });
}
export type GrowthDaysInput = z.output<ReturnType<typeof growthDaysSchema>>;
export type GrowthDayInput = GrowthDaysInput["rows"][number];

/** POST /api/individual/growth/decisions. `fromModel`: modelin o anki görüşünü sunucu kendisi hesaplayıp ekler. */
export const growthDecisionSchema = z.object({
  armId: z.uuid().nullable(),
  title: z.string().trim().min(1, GROWTH_MSG.title).max(GROWTH_TITLE_MAX, GROWTH_MSG.tooLong),
  expectation: optionalText(GROWTH_TEXT_MAX),
  fromModel: z.boolean(),
});
export type GrowthDecisionInput = z.output<typeof growthDecisionSchema>;

/** PATCH /api/individual/growth/decisions/{id}: uygulandı / vazgeçildi ve (sonradan da yazılabilen) sonuç. */
export const growthDecisionCloseSchema = z.object({
  status: z.enum(["applied", "rejected"]),
  outcome: optionalText(GROWTH_TEXT_MAX),
});
export type GrowthDecisionCloseInput = z.output<typeof growthDecisionCloseSchema>;
