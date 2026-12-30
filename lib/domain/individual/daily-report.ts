/**
 * Bireysel günlük rapor — gün gün kayıt, kullanım ve AI Koç sayıları (28.12). Saf toplama; veri lib/server/edoras.ts'ten
 * (Edoras `person_events` 432/511 + `individual_subscriptions`, SALT OKUMA).
 *
 * - Gün, İstanbul günüdür (`person_events.day` zaten öyle yazılır).
 * - "Kişi" sayıları o gün içinde TEKİLDİR; kayıt ve AI Koç satırı adettir.
 * - Deneme hesapları sayılmaz: `isTestAccount` (şirket / demo e-postası) ve mağazanın deneme ortamında alım yapmış hesaplar.
 * - Hesabını silenin olayları da silinir: geçmiş günün sayısı sonradan azalabilir.
 * - İndirme sayıları ayrı kaynaktan gelir: store-downloads.ts.
 */
import { addDays, todayIso } from "@/lib/domain/institutions/rules";
import type { DayRange } from "./channel-report";
import type { DownloadStore } from "./store-downloads";

export interface PersonEventRow {
  user_id: string;
  event: string;
  method: string | null;
  day: string;
}

export interface CoachStartRow {
  user_id: string | null;
  platform: string;
  environment: string | null;
  created_at: string;
}

export interface DailyTotals {
  /** Yeni bireysel kayıt. */
  signups: number;
  /** Uygulamayı açan kişi. */
  active: number;
  /** Kendi denemesini ekleyen kişi. */
  examAdders: number;
  /** Açılan AI Koç aboneliği ya da paketi (ücretsiz deneme haftası DAHİL, hediye hariç). */
  coachStarts: number;
}

export type DailyRow = DailyTotals & { day: string };

/** Rapora giren mağaza / web satırları; hediye (`gift`) satış değildir. */
export const COACH_START_PLATFORMS = ["ios", "android", "web"] as const;

const TEST_DOMAINS = ["edorasapp.ai", "edorasdemo.com"];

/** Şirketin kendi, mağaza incelemesi ve demo hesapları. */
export function isTestAccount(email: string | null | undefined): boolean {
  const domain = email?.trim().toLowerCase().split("@")[1];
  return domain !== undefined && TEST_DOMAINS.includes(domain);
}

const ISTANBUL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
export const istanbulDay = (at: string): string => ISTANBUL_DAY.format(new Date(at));

/** Deneme girme olayları: kendi denemesi ya da Türkiye geneli deneme. */
export const EXAM_EVENTS: ReadonlySet<string> = new Set(["self_exam_added", "exam_submitted"]);

function totalsOf(events: readonly PersonEventRow[], coachStarts: number): DailyTotals {
  const active = new Set<string>();
  const signups = new Set<string>();
  const adders = new Set<string>();
  for (const e of events) {
    // Kayıt olan ya da işlem yapan kişi o gün uygulamadadır; `active_day` satırı düşmüş olsa bile sayılır.
    active.add(e.user_id);
    if (e.event === "signup") signups.add(e.user_id);
    if (EXAM_EVENTS.has(e.event)) adders.add(e.user_id);
  }
  return { signups: signups.size, active: active.size, examAdders: adders.size, coachStarts };
}

/** Satış sayılan AI Koç satırı: hediye, deneme ortamı ve deneme hesabı değil. */
export const countedStart = (row: CoachStartRow, excluded: ReadonlySet<string>): boolean =>
  (COACH_START_PLATFORMS as readonly string[]).includes(row.platform) &&
  row.environment !== "sandbox" &&
  !(row.user_id !== null && excluded.has(row.user_id));

/** Aralıktaki her gün için bir satır (boş gün 0), en yeni üstte. */
export function buildDailyRows(
  range: DayRange,
  events: readonly PersonEventRow[],
  starts: readonly CoachStartRow[],
  excluded: ReadonlySet<string>
): DailyRow[] {
  const byDay = new Map<string, PersonEventRow[]>();
  for (const e of events) {
    if (excluded.has(e.user_id)) continue;
    const list = byDay.get(e.day);
    if (list) list.push(e);
    else byDay.set(e.day, [e]);
  }
  const startsByDay = new Map<string, number>();
  for (const s of starts) {
    if (!countedStart(s, excluded)) continue;
    const day = istanbulDay(s.created_at);
    startsByDay.set(day, (startsByDay.get(day) ?? 0) + 1);
  }
  const rows: DailyRow[] = [];
  for (let day = range.to; day >= range.from; day = addDays(day, -1)) {
    rows.push({ day, ...totalsOf(byDay.get(day) ?? [], startsByDay.get(day) ?? 0) });
  }
  return rows;
}

/** Aralığın tamamı; kişi sayıları aralık içinde tekildir (gün toplamı değil). */
export function buildRangeTotals(
  range: DayRange,
  events: readonly PersonEventRow[],
  starts: readonly CoachStartRow[],
  excluded: ReadonlySet<string>
): DailyTotals {
  const inRange = (day: string) => day >= range.from && day <= range.to;
  return totalsOf(
    events.filter((e) => inRange(e.day) && !excluded.has(e.user_id)),
    starts.filter((s) => countedStart(s, excluded) && inRange(istanbulDay(s.created_at))).length
  );
}

/** E-posta özeti: dün biten dönem ve hemen önceki eşit uzunluktaki dönem (bugün yarım gün olduğu için girmez). */
export function summaryRanges(periodDays: number, today: string = todayIso()): { current: DayRange; previous: DayRange } {
  const to = addDays(today, -1);
  const from = addDays(to, -(periodDays - 1));
  return { current: { from, to }, previous: { from: addDays(from, -periodDays), to: addDays(from, -1) } };
}

export interface IndividualSummary {
  range: DayRange;
  current: DailyTotals;
  previous: DailyTotals;
  /** Mağazaların en son açıkladığı gün; okunamadıysa null (rapor yine gider). */
  downloads: Record<DownloadStore, { day: string; count: number } | null> | null;
}

export const DAILY_METRICS = ["signups", "active", "examAdders", "coachStarts"] as const satisfies readonly (keyof DailyTotals)[];

/** GET /api/individual/daily-report. */
export interface DailyReport {
  range: DayRange;
  rows: DailyRow[];
  totals: DailyTotals;
}

/** GET /api/individual/daily-report/{day} — o gün kayıt olanlar (yalnız ADMIN; telefon / e-posta YOK). */
export interface DailySignup {
  userId: string;
  at: string;
  name: string | null;
  city: string | null;
  gradeLevel: number | null;
  field: string | null;
  method: string | null;
  heardFrom: string | null;
}
