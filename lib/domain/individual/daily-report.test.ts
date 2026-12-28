import { describe, expect, it } from "vitest";
import { buildDailyRows, buildRangeTotals, isTestAccount, summaryRanges, type CoachStartRow, type PersonEventRow } from "./daily-report";

const ev = (user_id: string, event: string, day: string): PersonEventRow => ({ user_id, event, day, method: null });
const start = (over: Partial<CoachStartRow>): CoachStartRow => ({
  user_id: "a",
  platform: "ios",
  environment: "production",
  created_at: "2026-12-27T10:00:00+03:00",
  ...over,
});
const range = { from: "2026-12-26", to: "2026-12-28" };
const none = new Set<string>();

describe("günlük rapor", () => {
  it("boş gün 0 ile gelir, en yeni üstte", () => {
    const rows = buildDailyRows(range, [ev("a", "signup", "2026-12-27")], [], none);
    expect(rows.map((r) => [r.day, r.signups])).toEqual([["2026-12-28", 0], ["2026-12-27", 1], ["2026-12-26", 0]]);
  });
  it("kişi gün içinde ve aralıkta tekil; işlem yapan aktif sayılır", () => {
    const events = [
      ev("a", "active_day", "2026-12-26"),
      ev("a", "self_exam_added", "2026-12-26"),
      ev("a", "self_exam_added", "2026-12-26"),
      ev("a", "active_day", "2026-12-27"),
      ev("b", "question_solver_used", "2026-12-27"),
    ];
    const rows = buildDailyRows(range, events, [], none);
    expect(rows[2]).toMatchObject({ active: 1, examAdders: 1 });
    expect(rows[1]).toMatchObject({ active: 2, examAdders: 0 });
    expect(buildRangeTotals(range, events, [], none)).toMatchObject({ active: 2, examAdders: 1 });
  });
  it("AI Koç: hediye, deneme ortamı ve deneme hesabı sayılmaz; gün İstanbul günüdür", () => {
    const starts = [
      start({}),
      start({ platform: "web", user_id: null }),
      start({ platform: "gift" }),
      start({ environment: "sandbox" }),
      start({ user_id: "test" }),
      start({ created_at: "2026-12-27T21:30:00Z" }),
    ];
    const rows = buildDailyRows(range, [ev("test", "signup", "2026-12-27")], starts, new Set(["test"]));
    expect(rows.map((r) => r.coachStarts)).toEqual([1, 2, 0]);
    expect(rows[1].signups).toBe(0);
  });
  it("şirket ve demo e-postaları deneme hesabıdır", () => {
    expect(isTestAccount("Inceleme@EdorasApp.ai")).toBe(true);
    expect(isTestAccount("x@edorasdemo.com")).toBe(true);
    expect(isTestAccount("x@notedorasapp.ai")).toBe(false);
    expect(isTestAccount(null)).toBe(false);
  });
  it("özet dünü ve önceki eşit dönemi kapsar", () => {
    expect(summaryRanges(1, "2026-12-28")).toEqual({
      current: { from: "2026-12-27", to: "2026-12-27" },
      previous: { from: "2026-12-26", to: "2026-12-26" },
    });
    expect(summaryRanges(7, "2026-12-28")).toEqual({
      current: { from: "2026-12-21", to: "2026-12-27" },
      previous: { from: "2026-12-14", to: "2026-12-20" },
    });
  });
});
