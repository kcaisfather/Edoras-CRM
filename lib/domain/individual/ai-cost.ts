/**
 * Kişi başı aylık yapay zekâ maliyeti (B2C görev 96) — panel yanıtının çözülmesi. Saf. Hesap panelde
 * (migration 431 + 439 + 463 + `lib/individual-ai-cost.ts`); CRM yalnız gösterir. Kaynaklar: Soru Çözücü + AI Koç'un dört
 * kalemi (plan kurulumu, plan yazısı, sohbet, haftalık değerlendirme). Okulun ödediği AI Koç öğrencisi de sayılır.
 *   POST /api/public/crm-individual/ai-cost  { month }  → { month, totals, people }
 */
import { z } from "zod";

export const AI_COST_PATH = "/api/public/crm-individual/ai-cost";
export const AI_COST_TIMEOUT_MS = 30_000;

const count = z.number().int().nonnegative();
const money = z.number().nonnegative();

const amounts = {
  photos: count,
  solved: count,
  followups: count,
  measuredFollowups: count,
  inputTokens: count,
  outputTokens: count,
  costUsd: money,
  followupCostUsd: money,
  perPhotoUsd: money.nullable(),
  /** Maliyeti ölçülmüş takip sorusu yoksa bilinmiyor (null). */
  perMessageUsd: money.nullable(),
  /** AI Koç plan metni (panel 439, görev 117): sayı ve `costUsd` içindeki payı. 439'suz panel göndermez → 0. */
  coachMessages: count.default(0),
  coachCostUsd: money.default(0),
  /** Panel 463 (AI Koç v2): plan kurulumu, sohbet (model çağrısı), haftalık değerlendirme. Eski panel göndermez → 0. */
  coachPlanBuilds: count.default(0),
  coachPlanBuildCostUsd: money.default(0),
  coachChatMessages: count.default(0),
  coachChatCostUsd: money.default(0),
  coachWeeklyReviews: count.default(0),
  coachWeeklyCostUsd: money.default(0),
};

const personSchema = z.object({
  ...amounts,
  userId: z.string().nullable(),
  studentId: z.string(),
  fullName: z.string().nullable(),
  individual: z.boolean(),
  /** Panel 463: o ay AI Koç'unu kurumu ödüyor. */
  schoolCoach: z.boolean().default(false),
  lastAt: z.string(),
});

export const aiCostReportSchema = z.object({
  month: z.string(),
  totals: z.object({
    ...amounts,
    people: count,
    perPersonUsd: money.nullable(),
    /** Panel 463: AI Koç'unu kurumu ödeyen kişi sayısı ve onların dört koç kaleminin toplamı. */
    schoolCoachPeople: count.default(0),
    schoolCoachCostUsd: money.default(0),
  }),
  people: z.array(personSchema),
});

export type AiCostPerson = z.infer<typeof personSchema>;
export type AiCostReport = z.infer<typeof aiCostReportSchema>;

export type AiCoachItemKey = "build" | "message" | "chat" | "weekly";
export type AiCoachItem = { key: AiCoachItemKey; count: number; costUsd: number };

type CoachAmounts = Pick<
  AiCostPerson,
  | "coachPlanBuilds"
  | "coachPlanBuildCostUsd"
  | "coachMessages"
  | "coachCostUsd"
  | "coachChatMessages"
  | "coachChatCostUsd"
  | "coachWeeklyReviews"
  | "coachWeeklyCostUsd"
>;

/** AI Koç'un dört kalemi, ekrandaki sırayla: plan kurulumu, plan yazısı, sohbet, haftalık. */
export function aiCoachItems(row: CoachAmounts): AiCoachItem[] {
  return [
    { key: "build", count: row.coachPlanBuilds, costUsd: row.coachPlanBuildCostUsd },
    { key: "message", count: row.coachMessages, costUsd: row.coachCostUsd },
    { key: "chat", count: row.coachChatMessages, costUsd: row.coachChatCostUsd },
    { key: "weekly", count: row.coachWeeklyReviews, costUsd: row.coachWeeklyCostUsd },
  ];
}

/** Dört kalemin toplamı (yuvarlama gürültüsü olmadan). */
export function aiCoachTotalUsd(row: CoachAmounts): number {
  const total = aiCoachItems(row).reduce((sum, item) => sum + item.costUsd, 0);
  return Math.round(total * 1e6) / 1e6;
}

/** Panel 200 gövdesi → rapor; sözleşme dışıysa null. */
export function parseAiCostReport(body: unknown): AiCostReport | null {
  const parsed = aiCostReportSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

// Tek sorunun maliyeti bir sentin altında: dört basamağa kadar.
const USD_FORMAT = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

/** Dolar tutarı; bilinmiyorsa "—". */
export function formatAiCostUsd(value: number | null): string {
  return value === null ? "—" : USD_FORMAT.format(value);
}
