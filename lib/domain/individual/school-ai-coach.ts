/**
 * "Kurum öder" AI Koç — aylık fatura raporu (B2C görev 92, grill DO1–DO8). Saf, framework'süz; tarayıcıda da çalışır.
 * Veri Edoras'ta (panel migration 448): `school_ai_coach_months` sayım defteri (kurum, öğrenci, ay) + panel modülü
 * `ai_coach_school`. CRM yalnız OKUR (lib/server/edoras.ts); fatura ELLE kesilir, sistem yalnız raporlar.
 *
 * Kararlar (kullanıcı, 01.12; 03.12 KO1–KO5 ile koltuklu oldu — Edoras 465):
 *   • KO2/KO5 (DO1'in yerine): anahtar açıkken yalnız KOLTUĞU olan etkin öğrenciler AI Koç'u ücretsiz kullanır; koltuk
 *     SAYISINI CRM yazar (`school_ai_coach_plans`), öğrenciyi kurum yöneticisi panelde seçer (`school_ai_coach_seats`).
 *   • DO2: anahtarı yalnız Edoras ekibi açar (CRM, yalnız ADMIN) — ücret taahhüdü.
 *   • DO3 + DO5 + KO1: ayda en az bir gün koltuğu olan öğrenci o ayın TAMAMI sayılır; faturalanan = sayılan, en az 20
 *     (o ay hiç sayılan yoksa 0). Birim fiyat öğrenci başı aylık 200 TL.
 *   • DO7: LGS kurumunda açılmaz (AI Koç YKS); bireysel ve özel öğretmen kurumunda anlamsız.
 *
 * ⚠️ Panel kopyası: kapı koşulu (`schoolAiCoachBlock`) ↔ 448 `school_ai_coach_institution` /
 * `school_ai_coach_record_month` (`program = 'yks'`, `not is_individual`, `coalesce(is_tutor, false) = false`).
 */
import { z } from "zod";
import { kurusToExcel } from "./web-payments";
import type { CsvCell } from "@/lib/utils/csv";

/** Panel modülü anahtarı (448 `panel_modules`). */
export const SCHOOL_AI_COACH_MODULE_KEY = "ai_coach_school";

/** KO1: ayda en az bu kadar öğrenci faturalanır (sayılan öğrenci varsa; 448'de 50'ydi). ⚠️ Panel kopyası lib/school-ai-coach.ts. */
export const SCHOOL_AI_COACH_MIN_BILLED = 20;

/** Öğrenci başı aylık birim fiyat (kuruş): 200 TL. */
export const SCHOOL_AI_COACH_PRICE_KURUS = 20_000;

/** Faturalanacak öğrenci: hiç sayılan yoksa 0, varsa en az 20. */
export function schoolAiCoachBilledStudents(counted: number): number {
  if (!Number.isFinite(counted) || counted <= 0) return 0;
  return Math.max(Math.floor(counted), SCHOOL_AI_COACH_MIN_BILLED);
}

/** Faturalanacak tutar (kuruş) = faturalanan öğrenci × birim fiyat. */
export function schoolAiCoachAmountKurus(counted: number): number {
  return schoolAiCoachBilledStudents(counted) * SCHOOL_AI_COACH_PRICE_KURUS;
}

/** Koltuk sayısının üst sınırı (465 `school_ai_coach_plans.seat_limit` kısıtı). */
export const SCHOOL_AI_COACH_SEAT_LIMIT_MAX = 100_000;

/** Kurumun koltukları: CRM'in yazdığı sayı + dolu (koltuğu olan etkin öğrenci). 465 yoksa okunamaz → null. */
export type SchoolAiCoachSeats = { limit: number; used: number };

/** PUT /api/institutions/{id}/ai-coach-seats — koltuk sayısı. Doluluğun altına inmek serbest (KO5: yalnız yeni koltuk
 * engellenir, verilmişler kalır). */
export const schoolAiCoachSeatLimitSchema = z.object({
  limit: z.number().int().min(0).max(SCHOOL_AI_COACH_SEAT_LIMIT_MAX),
});
export type SchoolAiCoachSeatLimitInput = z.input<typeof schoolAiCoachSeatLimitSchema>;

/** Ay anahtarı ("2026-11") → defterdeki `month` değeri (ayın ilk günü, "2026-11-01"). */
export function schoolAiCoachMonthDate(month: string): string {
  return `${month}-01`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Anahtar kapısı (DO7)
// ---------------------------------------------------------------------------------------------------------------------

export type SchoolAiCoachInstitutionFacts = {
  program: string | null;
  isIndividual: boolean | null;
  isTutor: boolean | null;
};

/**
 * Anahtar bu kurumda AÇILABİLİR mi? Açılamazsa neden: LGS (ya da programı belli olmayan) kurum, bireysel kurum, özel
 * öğretmen kurumu. Panel bu kurumlarda hakkı zaten vermez (448); CRM açmayı reddeder ki fatura sözü boşa verilmesin.
 * Kapatmak her zaman serbesttir.
 */
export function schoolAiCoachBlock(facts: SchoolAiCoachInstitutionFacts): "notYks" | "individual" | "tutor" | null {
  if (facts.isIndividual === true) return "individual";
  if (facts.isTutor === true) return "tutor";
  if (facts.program !== "yks") return "notYks";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Aylık rapor
// ---------------------------------------------------------------------------------------------------------------------

/** Defter satırı (448 `school_ai_coach_months`, yalnız ihtiyaç duyulan sütunlar). */
export type SchoolAiCoachMonthRow = { institution_id: string; student_id: string | null };

/** Kurumun modül satırı (`institution_panel_modules`, `module_key = 'ai_coach_school'`). */
export type SchoolAiCoachModuleRow = { institution_id: string; enabled: boolean | null };

export interface SchoolAiCoachInstitutionLine {
  institutionId: string;
  /** Edoras'ta kurum adı (kurum silinmişse defter satırı da silinir; yine de ad yoksa null). */
  name: string | null;
  counted: number;
  billed: number;
  amountKurus: number;
  /** Anahtar ŞU AN açık mı (rapor ayından bağımsız; geçmiş ayın satırı kapalı kurumda da durur). */
  moduleOn: boolean;
}

export interface SchoolAiCoachReport {
  month: string;
  items: SchoolAiCoachInstitutionLine[];
  totals: { institutions: number; counted: number; billed: number; amountKurus: number };
  minBilled: number;
  priceKurus: number;
}

/**
 * Kurum başına sayılan öğrenci. Aynı öğrenci aynı ayda bir kez (unique index) — yine de tekrar gelirse tek sayılır.
 * Öğrencisi silinmiş satır (`student_id` null, geçmiş ayın faturası değişmesin diye kalır) ayrı bir öğrenci sayılır.
 */
export function countSchoolAiCoachStudents(rows: readonly SchoolAiCoachMonthRow[]): Map<string, number> {
  const students = new Map<string, Set<string>>();
  const orphans = new Map<string, number>();
  for (const row of rows) {
    if (row.student_id === null) {
      orphans.set(row.institution_id, (orphans.get(row.institution_id) ?? 0) + 1);
      continue;
    }
    let set = students.get(row.institution_id);
    if (!set) students.set(row.institution_id, (set = new Set()));
    set.add(row.student_id);
  }
  const out = new Map<string, number>();
  for (const id of new Set([...students.keys(), ...orphans.keys()])) {
    out.set(id, (students.get(id)?.size ?? 0) + (orphans.get(id) ?? 0));
  }
  return out;
}

/** Kurumun anahtarı şu an açık mı: satırı varsa `enabled`, yoksa (ya da NULL) katalog varsayılanı — panel kuralıyla aynı. */
export function schoolAiCoachModuleOn(row: SchoolAiCoachModuleRow | undefined, defaultEnabled: boolean): boolean {
  return row && row.enabled !== null ? row.enabled : defaultEnabled;
}

/** Defterdeki kurum kimlikleri (ad + modül durumu okumak için). */
export function schoolAiCoachInstitutionIds(rows: readonly SchoolAiCoachMonthRow[]): string[] {
  return [...new Set(rows.map((row) => row.institution_id))];
}

/** Rapor: o ay en az bir sayılan öğrencisi olan her kurum bir satır, kurum adına göre (adsız sona). */
export function buildSchoolAiCoachReport(
  month: string,
  rows: readonly SchoolAiCoachMonthRow[],
  names: ReadonlyMap<string, string>,
  moduleRows: readonly SchoolAiCoachModuleRow[],
  defaultEnabled: boolean
): SchoolAiCoachReport {
  const modules = new Map(moduleRows.map((row) => [row.institution_id, row]));
  const items: SchoolAiCoachInstitutionLine[] = [...countSchoolAiCoachStudents(rows)]
    .filter(([, counted]) => counted > 0)
    .map(([institutionId, counted]) => ({
      institutionId,
      name: names.get(institutionId) ?? null,
      counted,
      billed: schoolAiCoachBilledStudents(counted),
      amountKurus: schoolAiCoachAmountKurus(counted),
      moduleOn: schoolAiCoachModuleOn(modules.get(institutionId), defaultEnabled),
    }))
    .sort(
      (a, b) =>
        Number(a.name === null) - Number(b.name === null) ||
        (a.name ?? "").localeCompare(b.name ?? "", "tr") ||
        a.institutionId.localeCompare(b.institutionId)
    );
  return {
    month,
    items,
    totals: {
      institutions: items.length,
      counted: items.reduce((sum, item) => sum + item.counted, 0),
      billed: items.reduce((sum, item) => sum + item.billed, 0),
      amountKurus: items.reduce((sum, item) => sum + item.amountKurus, 0),
    },
    minBilled: SCHOOL_AI_COACH_MIN_BILLED,
    priceKurus: SCHOOL_AI_COACH_PRICE_KURUS,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Excel (TR CSV: ";" + BOM — lib/utils/csv.ts downloadCsv)
// ---------------------------------------------------------------------------------------------------------------------

export const SCHOOL_AI_COACH_EXCEL_HEADER = [
  "Ay",
  "Kurum",
  "Sayılan öğrenci",
  "Faturalanacak öğrenci",
  "Birim fiyat (TL)",
  "Tutar (TL)",
  "Modül şu an",
] as const;

/** Bir kurum bir satır + en altta "Toplam" satırı. Tutarlar Excel TR biçiminde ("10000,00"). */
export function schoolAiCoachExcelRows(report: SchoolAiCoachReport, unnamed = "Adsız kurum"): CsvCell[][] {
  const price = kurusToExcel(report.priceKurus);
  const rows: CsvCell[][] = report.items.map((item) => [
    report.month,
    item.name ?? unnamed,
    item.counted,
    item.billed,
    price,
    kurusToExcel(item.amountKurus),
    item.moduleOn ? "Açık" : "Kapalı",
  ]);
  rows.push([report.month, "Toplam", report.totals.counted, report.totals.billed, "", kurusToExcel(report.totals.amountKurus), ""]);
  return rows;
}

/** İndirilen dosyanın adı (tarih eki downloadCsv'den gelir). */
export function schoolAiCoachExportFilename(month: string): string {
  return `kurum-oder-ai-koc-${month}`;
}
