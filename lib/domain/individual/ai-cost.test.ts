import { describe, expect, it } from "vitest";
import { aiCoachItems, aiCoachTotalUsd, formatAiCostUsd, parseAiCostReport } from "./ai-cost";

const amounts = {
  photos: 2,
  solved: 1,
  followups: 2,
  measuredFollowups: 1,
  inputTokens: 3500,
  outputTokens: 1000,
  costUsd: 0.0085,
  followupCostUsd: 0.002,
  perPhotoUsd: 0.00325,
  perMessageUsd: 0.002,
};

const body = {
  month: "2026-11",
  totals: { ...amounts, people: 1, perPersonUsd: 0.0085 },
  people: [{ ...amounts, userId: "u", studentId: "s", fullName: "Ad Soyad", individual: true, lastAt: "2026-11-26T10:00:00Z" }],
};

describe("yapay zekâ maliyeti (görev 96)", () => {
  it("panel yanıtı çözülür; ölçülmemiş mesaj başı null kalır", () => {
    expect(parseAiCostReport(body)?.people[0].perPhotoUsd).toBe(0.00325);
    expect(parseAiCostReport({ ...body, totals: { ...body.totals, perMessageUsd: null } })?.totals.perMessageUsd).toBeNull();
  });

  it("AI Koç alanları okunur; eski panel göndermezse 0", () => {
    const withCoach = parseAiCostReport({
      ...body,
      totals: { ...body.totals, coachMessages: 3, coachCostUsd: 0.0021 },
      people: [{ ...body.people[0], coachMessages: 3, coachCostUsd: 0.0021 }],
    });
    expect(withCoach?.totals.coachMessages).toBe(3);
    expect(withCoach?.people[0].coachCostUsd).toBe(0.0021);
    expect(parseAiCostReport(body)?.people[0].coachMessages).toBe(0);
    expect(parseAiCostReport(body)?.totals.coachCostUsd).toBe(0);
    expect(parseAiCostReport({ ...body, totals: { ...body.totals, coachCostUsd: -1 } })).toBeNull();
  });

  it("AI Koç v2 (463): dört kalem, okul işareti ve okul payı; eski panelde 0 / false", () => {
    const coach = {
      coachMessages: 1,
      coachCostUsd: 0.0011,
      coachPlanBuilds: 1,
      coachPlanBuildCostUsd: 0.0045,
      coachChatMessages: 3,
      coachChatCostUsd: 0.0012,
      coachWeeklyReviews: 1,
      coachWeeklyCostUsd: 0.0008,
    };
    const report = parseAiCostReport({
      ...body,
      totals: { ...body.totals, ...coach, schoolCoachPeople: 1, schoolCoachCostUsd: 0.0076 },
      people: [{ ...body.people[0], ...coach, schoolCoach: true }],
    });
    expect(report).not.toBeNull();
    const person = report!.people[0];
    expect(aiCoachItems(person).map((item) => [item.key, item.count])).toEqual([
      ["build", 1],
      ["message", 1],
      ["chat", 3],
      ["weekly", 1],
    ]);
    expect(aiCoachTotalUsd(person)).toBe(0.0076);
    expect(person.schoolCoach).toBe(true);
    expect(report!.totals.schoolCoachCostUsd).toBe(0.0076);

    const old = parseAiCostReport(body);
    expect(old?.people[0].schoolCoach).toBe(false);
    expect(old?.totals.schoolCoachPeople).toBe(0);
    expect(aiCoachTotalUsd(old!.totals)).toBe(0);
    expect(parseAiCostReport({ ...body, totals: { ...body.totals, coachChatCostUsd: -1 } })).toBeNull();
  });

  it("sözleşme dışı yanıt reddedilir", () => {
    expect(parseAiCostReport(null)).toBeNull();
    expect(parseAiCostReport({ ...body, people: [{ studentId: "s" }] })).toBeNull();
    expect(parseAiCostReport({ ...body, totals: { ...body.totals, costUsd: "0.0085" } })).toBeNull();
  });

  it("tutar dört basamağa kadar, bilinmeyen çizgi", () => {
    expect(formatAiCostUsd(0.0085)).toContain("0,0085");
    expect(formatAiCostUsd(12)).toContain("12,00");
    expect(formatAiCostUsd(null)).toBe("—");
  });
});
