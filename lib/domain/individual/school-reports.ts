/**
 * Türkiye geneli deneme — Okul raporları (B2C görev 127, OR1–OR7 25.11). Saf: panel yanıtının çözülmesi + birleştirme
 * öneri kuralı. Hesap panelde (`lib/national-exam/school-report.ts`); CRM yalnız listeler, birleştirir, PDF indirir.
 *   POST /api/public/crm-individual/national-exam-schools        { examId? }                → liste
 *   POST /api/public/crm-individual/national-exam-schools/merge  { sourceKey, targetKey } | { action:'unmerge', … }
 *   POST /api/public/crm-individual/national-exam-schools/pdf    { examId?, groupKey }      → application/pdf
 */
import { z } from "zod";

export const SCHOOL_REPORTS_PATH = "/api/public/crm-individual/national-exam-schools";
export const SCHOOL_MERGE_PATH = "/api/public/crm-individual/national-exam-schools/merge";
export const SCHOOL_REPORT_PDF_PATH = "/api/public/crm-individual/national-exam-schools/pdf";
export const SCHOOL_REPORTS_TIMEOUT_MS = 60_000;

const groupSchema = z.object({
  key: z.string().min(1).max(260),
  kind: z.enum(["institution", "school"]),
  label: z.string(),
  province: z.string(),
  provinceKey: z.string(),
  participantCount: z.number().int().nonnegative(),
  variants: z.array(z.string()),
  nameKey: z.string().nullable(),
});

const mergeSchema = z.object({ provinceKey: z.string(), aliasKey: z.string(), canonicalKey: z.string() });

export const schoolReportListSchema = z.object({
  exam: z.object({ id: z.string(), title: z.string(), ranksPublishAt: z.string() }),
  groups: z.array(groupSchema),
  unassigned: z.number().int().nonnegative(),
  merges: z.array(mergeSchema),
});

export type SchoolReportGroup = z.infer<typeof groupSchema>;
export type SchoolMerge = z.infer<typeof mergeSchema>;
export type SchoolReportList = z.infer<typeof schoolReportListSchema>;

/** Panel 200 gövdesi → liste; sözleşme dışıysa null. */
export function parseSchoolReportList(body: unknown): SchoolReportList | null {
  const parsed = schoolReportListSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

/** CRM istek gövdeleri. */
export const schoolMergeInputSchema = z.union([
  z.object({ sourceKey: z.string().min(1).max(260), targetKey: z.string().min(1).max(260) }),
  z.object({ action: z.literal("unmerge"), provinceKey: z.string().min(1).max(40), aliasKey: z.string().min(1).max(200) }),
]);
export type SchoolMergeInput = z.infer<typeof schoolMergeInputSchema>;

export const schoolReportPdfInputSchema = z.object({
  examId: z.string().uuid().optional(),
  groupKey: z.string().min(1).max(260),
});

/**
 * Aynı ildeki okul adı grupları arasında "aynı okul olabilir" önerisi: biri ötekinin sözcüklerini içeriyorsa
 * ("kadikoy anadolu" ⊂ "kadikoy anadolu lisesi"). Yalnız ipucu; birleştirme kararı yöneticinin.
 */
export function suggestSameSchool(group: SchoolReportGroup, others: readonly SchoolReportGroup[]): SchoolReportGroup[] {
  if (group.kind !== "school" || !group.nameKey) return [];
  const words = new Set(group.nameKey.split(" "));
  return others.filter((o) => {
    if (o.key === group.key || o.kind !== "school" || !o.nameKey || o.provinceKey !== group.provinceKey) return false;
    const other = new Set(o.nameKey.split(" "));
    const [small, big] = words.size <= other.size ? [words, other] : [other, words];
    return [...small].every((w) => big.has(w));
  });
}

/** İndirilen dosyanın adı panelin `Content-Disposition` başlığından; yoksa sade ad. */
export function schoolReportFileNameFrom(disposition: string | null): string {
  const m = disposition ? /filename="([^"]+)"/.exec(disposition) : null;
  return m && /^[a-z0-9._-]+$/i.test(m[1]) ? m[1] : "okul-raporu.pdf";
}
