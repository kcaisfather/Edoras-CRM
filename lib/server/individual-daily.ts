import "server-only";

import { channelRangeBounds, type DayRange } from "@/lib/domain/individual/channel-report";
import {
  buildDailyRows,
  buildRangeTotals,
  isTestAccount,
  summaryRanges,
  type DailyReport,
  type DailySignup,
  type IndividualSummary,
} from "@/lib/domain/individual/daily-report";
import { clampDownloadRange, latestDownload } from "@/lib/domain/individual/store-downloads";
import { addDays } from "@/lib/domain/institutions/rules";
import {
  getEdorasDailySignupStudents,
  getEdorasProfileEmails,
  listEdorasCoachStartsBetween,
  listEdorasPersonEventsBetween,
  listEdorasSandboxUserIds,
  listEdorasSignupEventsOn,
} from "./edoras";
import { requestPanelStoreDownloads } from "./individual-panel";

/** Bireysel günlük rapor (28.12): sayılar + o gün kayıt olanlar. Kurallar lib/domain/individual/daily-report.ts. */

/** Sayılmayacak hesaplar: şirket / demo e-postası ve mağazanın deneme ortamında alım yapanlar. */
export async function excludedUsers(userIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(userIds)];
  const [emails, sandbox] = await Promise.all([getEdorasProfileEmails(ids), listEdorasSandboxUserIds()]);
  const out = new Set(sandbox);
  for (const [id, email] of emails) if (isTestAccount(email)) out.add(id);
  return out;
}

async function load(range: DayRange) {
  const { start, end } = channelRangeBounds(range);
  const [events, starts] = await Promise.all([
    listEdorasPersonEventsBetween(range.from, range.to),
    listEdorasCoachStartsBetween(start, end),
  ]);
  const ids = [...events.map((e) => e.user_id), ...starts.flatMap((s) => (s.user_id ? [s.user_id] : []))];
  return { events, starts, excluded: await excludedUsers(ids) };
}

export async function getDailyReport(range: DayRange): Promise<DailyReport> {
  const { events, starts, excluded } = await load(range);
  return {
    range,
    rows: buildDailyRows(range, events, starts, excluded),
    totals: buildRangeTotals(range, events, starts, excluded),
  };
}

/** Son 14 günde her mağazanın açıkladığı en yeni gün. Hata raporu düşürmez. */
async function latestDownloadsOrNull(to: string): Promise<IndividualSummary["downloads"]> {
  try {
    const report = await requestPanelStoreDownloads(clampDownloadRange({ from: addDays(to, -13), to }));
    return { ios: latestDownload(report, "ios"), android: latestDownload(report, "android") };
  } catch (err) {
    console.error("[reports] indirme sayıları okunamadı", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Sabah e-postasının özeti: dün biten dönem ve önceki dönem; yalnız sayılar. */
export async function getIndividualSummary(periodDays: number): Promise<IndividualSummary> {
  const { current, previous } = summaryRanges(periodDays);
  const [{ events, starts, excluded }, downloads] = await Promise.all([
    load({ from: previous.from, to: current.to }),
    latestDownloadsOrNull(current.to),
  ]);
  return {
    range: current,
    current: buildRangeTotals(current, events, starts, excluded),
    previous: buildRangeTotals(previous, events, starts, excluded),
    downloads,
  };
}

export async function listDailySignups(day: string): Promise<DailySignup[]> {
  const events = await listEdorasSignupEventsOn(day);
  const ids = events.map((e) => e.user_id);
  const [excluded, students] = await Promise.all([excludedUsers(ids), getEdorasDailySignupStudents(ids)]);
  return events
    .filter((e) => !excluded.has(e.user_id))
    .map((e) => {
      const s = students.get(e.user_id);
      return {
        userId: e.user_id,
        at: e.occurred_at,
        method: e.method,
        name: s?.full_name ?? null,
        city: s?.city ?? null,
        gradeLevel: s?.grade_level ?? null,
        field: s?.academic_field ?? null,
        heardFrom: s?.heard_from ?? null,
      };
    });
}
