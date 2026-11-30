/**
 * Kişi başı aylık yapay zekâ maliyeti (B2C görev 96) — panel yanıtının çözülmesi. Saf. Hesap panelde
 * (migration 431 + 439 + `lib/individual-ai-cost.ts`); CRM yalnız gösterir. Kaynaklar: Soru Çözücü + AI Koç plan metni.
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
};

const personSchema = z.object({
  ...amounts,
  userId: z.string().nullable(),
  studentId: z.string(),
  fullName: z.string().nullable(),
  individual: z.boolean(),
  lastAt: z.string(),
});

export const aiCostReportSchema = z.object({
  month: z.string(),
  totals: z.object({ ...amounts, people: count, perPersonUsd: money.nullable() }),
  people: z.array(personSchema),
});

export type AiCostPerson = z.infer<typeof personSchema>;
export type AiCostReport = z.infer<typeof aiCostReportSchema>;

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
