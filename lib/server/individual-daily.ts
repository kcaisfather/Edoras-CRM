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
import {
  getEdorasDailySignupStudents,
  getEdorasProfileEmails,
  listEdorasCoachStartsBetween,
  listEdorasPersonEventsBetween,
  listEdorasSandboxUserIds,
  listEdorasSignupEventsOn,
} from "./edoras";

/** Bireysel günlük rapor (28.12): sayılar + o gün kayıt olanlar. Kurallar lib/domain/individual/daily-report.ts. */

async function excludedUsers(userIds: string[]): Promise<Set<string>> {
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

/** Sabah e-postasının özeti: dün biten dönem ve önceki dönem; yalnız sayılar. */
export async function getIndividualSummary(periodDays: number): Promise<IndividualSummary> {
  const { current, previous } = summaryRanges(periodDays);
  const { events, starts, excluded } = await load({ from: previous.from, to: current.to });
  return {
    range: current,
    current: buildRangeTotals(current, events, starts, excluded),
    previous: buildRangeTotals(previous, events, starts, excluded),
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
