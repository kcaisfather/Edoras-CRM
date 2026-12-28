/**
 * Mağaza indirme sayıları (günlük rapor) — panelin bireysel sunucusu App Store ve Google Play'den okur, CRM gösterir.
 * Kurallar panelde `lib/store-downloads.ts`. null = mağaza o günü henüz yayımlamadı (0 değil). Sayı okul öğrencileri ve
 * velilerin indirmesini de içerir; mağazalar indireni isimle vermez.
 */
import { z } from "zod";
import { addDays } from "@/lib/domain/institutions/rules";
import type { DayRange } from "./channel-report";

export const STORE_DOWNLOADS_PATH = "/api/public/crm-individual/store-downloads";
export const STORE_DOWNLOADS_TIMEOUT_MS = 40_000;
/** Panelin tek istekte kabul ettiği gün sayısı. */
export const STORE_DOWNLOADS_MAX_DAYS = 62;

const stateSchema = z.enum(["ok", "not_configured", "unauthorized", "unavailable"]);
const countSchema = z.number().nullable();
const reportSchema = z.object({
  ios: stateSchema,
  android: stateSchema,
  days: z.array(z.object({ day: z.string(), ios: countSchema, android: countSchema })),
});

export type StoreDownloads = z.infer<typeof reportSchema>;
export const DOWNLOAD_STORES = ["ios", "android"] as const;
export type DownloadStore = (typeof DOWNLOAD_STORES)[number];

export function parseStoreDownloads(body: unknown): StoreDownloads | null {
  const parsed = reportSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

/** Uzun aralıkta yalnız son 62 gün sorulur. */
export function clampDownloadRange(range: DayRange): DayRange {
  const earliest = addDays(range.to, -(STORE_DOWNLOADS_MAX_DAYS - 1));
  return { from: range.from > earliest ? range.from : earliest, to: range.to };
}

/** Açıklanmış günlerin toplamı; hiç açıklanmış gün yoksa null. */
export function downloadTotal(report: StoreDownloads, store: DownloadStore): number | null {
  const known = report.days.flatMap((d) => (d[store] === null ? [] : [d[store]]));
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
}

/** Mağazanın en son açıkladığı gün (e-posta: dünün sayısı sabah henüz yayımlanmamış olur). */
export function latestDownload(report: StoreDownloads, store: DownloadStore): { day: string; count: number } | null {
  let latest: { day: string; count: number } | null = null;
  for (const d of report.days) {
    const count = d[store];
    if (count !== null && (!latest || d.day > latest.day)) latest = { day: d.day, count };
  }
  return latest;
}
