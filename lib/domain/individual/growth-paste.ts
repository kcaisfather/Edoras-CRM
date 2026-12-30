/**
 * Reklam panelinden (Meta / Google Ads) kopyalanan günlük satırları okur: gün, harcama, gösterim, tıklama. Saf; pencere
 * önizlemede, sunucu `growthDaysSchema` ile yeniden denetler.
 *
 * Başlık satırı varsa sütunlar addan bulunur (sıra önemsiz, fazla sütun atlanır); yoksa sıra gün · harcama · gösterim ·
 * tıklama sayılır. Sayı: 1.234,56 ve 1,234.56; tarih: 2026-12-29, 29.12.2026, 29/12/2026 (gün önce), "29 Ara 2026",
 * "Dec 29, 2026". Toplam satırları atlanır.
 */
import { isIsoDate } from "@/lib/domain/institutions/rules";
import { GROWTH_DAY_MIN, GROWTH_DAYS_MAX_ROWS, GROWTH_SPEND_MAX_KURUS, type GrowthDayInput } from "./growth-schemas";

/**
 * Tek ayırıcının ardında tam 3 hane varsa binliktir ("1.234" = 1234; reklam tutarında üç ondalık olmaz), "0,500" gibi
 * sıfırla başlayan hariç. İki ayırıcı varsa sondaki ondalıktır. Boş ve "-" = 0. Okunamayan → null.
 */
export function parseReportNumber(text: string): number | null {
  const raw = text.replace(/[\s₺]/g, "").replace(/(TL|TRY)/gi, "");
  if (raw === "" || /^[-–—]+$/.test(raw)) return 0;
  if (!/^\d[\d.,]*$/.test(raw)) return null;
  const last = Math.max(raw.lastIndexOf("."), raw.lastIndexOf(","));
  if (last < 0) return Number(raw);
  const mixed = raw.includes(".") && raw.includes(",");
  const separator = raw[last];
  const thousands = !mixed && /^[1-9]\d{0,2}([.,]\d{3})+$/.test(raw);
  if (thousands) return Number(raw.replace(/[.,]/g, ""));
  const whole = raw.slice(0, last);
  const fraction = raw.slice(last + 1);
  if (!/^\d+$/.test(fraction) || whole.includes(separator)) return null;
  if (mixed && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  return Number(`${whole.replace(/[.,]/g, "")}.${fraction}`);
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]/g, "");

const MONTHS = [
  ["oca", "ocak", "jan", "january"],
  ["sub", "subat", "feb", "february"],
  ["mar", "mart", "march"],
  ["nis", "nisan", "apr", "april"],
  ["may", "mayis"],
  ["haz", "haziran", "jun", "june"],
  ["tem", "temmuz", "jul", "july"],
  ["agu", "agustos", "aug", "august"],
  ["eyl", "eylul", "sep", "sept", "september"],
  ["eki", "ekim", "oct", "october"],
  ["kas", "kasim", "nov", "november"],
  ["ara", "aralik", "dec", "december"],
];

/** Tarih biçimleri → YYYY-MM-DD; tanınmazsa ya da olmayan bir günse null. */
export function parseReportDay(text: string): string | null {
  const s = text.trim();
  const iso = (y: string, m: string | number, d: string) => {
    const day = `${y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
    return isIsoDate(day) ? day : null;
  };
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T].*)?$/.exec(s);
  if (m) return iso(m[1], m[2], m[3]);
  m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(s);
  if (m) return iso(m[3], m[2], m[1]);
  const named = /^(\d{1,2})\s+(\p{L}+)\.?,?\s+(\d{4})/u.exec(s);
  const english = /^(\p{L}+)\.?\s+(\d{1,2}),?\s+(\d{4})$/u.exec(s);
  const [year, name, day] = named ? [named[3], named[2], named[1]] : english ? [english[3], english[1], english[2]] : ["", "", ""];
  const month = MONTHS.findIndex((names) => names.includes(fold(name)));
  return month < 0 ? null : iso(year, month + 1, day);
}

type Column = "day" | "spend" | "impressions" | "clicks";
const COLUMNS: readonly Column[] = ["day", "spend", "impressions", "clicks"];

/** Sıra önceliktir: Meta'da "bağlantı tıklamaları" varsa "tıklamalar (tümü)" yerine o alınır. */
const HEADERS: Record<Column, string[]> = {
  day: ["gun", "tarih", "day", "date", "raporlamabaslangici", "raporbaslangici", "reportingstarts"],
  spend: ["harcanantutar", "harcama", "maliyet", "amountspent", "spend", "cost"],
  impressions: ["gosterim", "gosterimler", "gosterimsayisi", "impressions", "impr"],
  clicks: ["baglantitiklamalari", "linkclicks", "tiklamalar", "tiklama", "clicks", "tiklamalartumu", "clicksall"],
};

/** Başlıktaki para birimi eki atılır: "Harcanan Tutar (TRY)" = "harcanantutar". */
const headerKey = (cell: string) => fold(cell.replace(/\((TRY|TL|₺)\)/i, ""));

function headerColumns(cells: readonly string[]): Partial<Record<Column, number>> | null {
  const keys = cells.map(headerKey);
  const out: Partial<Record<Column, number>> = {};
  for (const column of COLUMNS) {
    const alias = HEADERS[column].find((name) => keys.includes(name));
    if (alias) out[column] = keys.indexOf(alias);
  }
  return out.day !== undefined && Object.keys(out).length > 1 ? out : null;
}

/** Tırnaklı alanı bozmadan böler. */
function splitQuoted(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  return [...cells, cell].map((c) => c.trim());
}

function splitLine(line: string): string[] {
  for (const delimiter of ["\t", ";"]) if (line.includes(delimiter)) return splitQuoted(line, delimiter);
  // Boşlukla ayrılmış elle yazım: "29.12.2026 80,50 1200 35" (virgül burada ondalıktır).
  const spaced = line.trim().split(/\s+/);
  if (!line.includes('"') && spaced.length === COLUMNS.length && parseReportDay(spaced[0])) return spaced;
  return splitQuoted(line, ",");
}

export type GrowthPasteIssue =
  | "columns"
  | "day"
  | "dayRange"
  | "duplicate"
  | "spend"
  | "spendRange"
  | "impressions"
  | "clicks"
  | "swapped";

export interface GrowthPasteResult {
  rows: GrowthDayInput[];
  /** `line`: yapıştırılan metindeki 1 tabanlı satır. */
  errors: { line: number; issue: GrowthPasteIssue }[];
  /** Başlıkta bulunamayan sütunlar (varsa hiçbir satır okunmaz). */
  missingColumns: Column[];
  tooMany: boolean;
}

const COUNT_MAX = 2_147_483_647;

export function parseGrowthPaste(text: string, today: string): GrowthPasteResult {
  const lines = text
    .split(/\r?\n/)
    .map((raw, i) => ({ line: i + 1, raw }))
    .filter((l) => l.raw.trim() !== "")
    .map(({ line, raw }) => ({ line, cells: splitLine(raw) }));
  const result: GrowthPasteResult = { rows: [], errors: [], missingColumns: [], tooMany: false };

  // Google Ads dökümünde başlıktan önce rapor adı ve tarih aralığı satırları olur: başlık ilk satır olmayabilir.
  const headerAt = lines.findIndex((l) => headerColumns(l.cells) !== null);
  const columns: Partial<Record<Column, number>> =
    headerAt >= 0 ? headerColumns(lines[headerAt].cells)! : { day: 0, spend: 1, impressions: 2, clicks: 3 };
  result.missingColumns = COLUMNS.filter((c) => columns[c] === undefined);
  if (result.missingColumns.length > 0) return result;
  const at = columns as Record<Column, number>;

  const seen = new Set<string>();
  for (const { line, cells } of lines.slice(headerAt + 1)) {
    if (/^(genel)?(toplam|total)/.test(fold(cells[0] ?? "")) || /^(genel)?(toplam|total)/.test(fold(cells[at.day] ?? ""))) continue;
    const issue = readRow(cells, at, headerAt < 0, today, seen, result.rows);
    if (issue) result.errors.push({ line, issue });
  }
  result.tooMany = result.rows.length > GROWTH_DAYS_MAX_ROWS;
  return result;
}

/** Satırı okur ve `rows`'a ekler; hata varsa nedenini döndürür. */
function readRow(
  cells: readonly string[],
  at: Record<Column, number>,
  positional: boolean,
  today: string,
  seen: Set<string>,
  rows: GrowthDayInput[]
): GrowthPasteIssue | null {
  if (positional ? cells.length !== COLUMNS.length : cells.length <= Math.max(...Object.values(at))) return "columns";
  const day = parseReportDay(cells[at.day]);
  if (!day) return "day";
  if (day > today || day < GROWTH_DAY_MIN) return "dayRange";
  // Aynı gün iki kez: döküm birden çok reklamı içeriyor demektir; toplamak yanlış reklama yazar.
  if (seen.has(day)) return "duplicate";
  const spend = parseReportNumber(cells[at.spend]);
  if (spend === null) return "spend";
  const spendKurus = Math.round(spend * 100);
  if (spendKurus > GROWTH_SPEND_MAX_KURUS) return "spendRange";
  const impressions = parseReportNumber(cells[at.impressions]);
  if (impressions === null || !Number.isInteger(impressions) || impressions > COUNT_MAX) return "impressions";
  const clicks = parseReportNumber(cells[at.clicks]);
  if (clicks === null || !Number.isInteger(clicks) || clicks > COUNT_MAX) return "clicks";
  if (impressions > 0 && clicks > impressions) return "swapped";
  seen.add(day);
  rows.push({ day, spendKurus, impressions, clicks });
  return null;
}
