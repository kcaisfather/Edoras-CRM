import { describe, expect, it } from "vitest";
import {
  GIFT_MAX_DAYS,
  buildUserGiftEvents,
  canRevokeGift,
  giftGrantBlock,
  giftNoteProblem,
  isGiftReject,
  parseGiftDays,
  parseGiftGrantResult,
  parseGiftRevokeResult,
  type UserGiftEventRow,
} from "./gifts";
import { individualGiftGrantSchema, individualGiftRevokeSchema } from "./schemas";

describe("gün ve not", () => {
  it("gün 1–365 tam sayı", () => {
    expect(parseGiftDays("30")).toBe(30);
    expect(parseGiftDays(" 7 ")).toBe(7);
    expect(parseGiftDays(GIFT_MAX_DAYS)).toBe(365);
    for (const bad of ["0", "366", "2.5", "", "abc", -1, null, undefined]) expect(parseGiftDays(bad)).toBeNull();
  });

  it("not kırpılmış 3–500", () => {
    expect(giftNoteProblem("  a ")).toBe("required");
    expect(giftNoteProblem("abc")).toBeNull();
    expect(giftNoteProblem("x".repeat(501))).toBe("too_long");
  });

  it("şema aynı kuralları uygular", () => {
    expect(individualGiftGrantSchema.safeParse({ days: 30, note: " kampanya " }).data).toEqual({ days: 30, note: "kampanya" });
    expect(individualGiftGrantSchema.safeParse({ days: 0, note: "kampanya" }).success).toBe(false);
    expect(individualGiftGrantSchema.safeParse({ days: 366, note: "kampanya" }).success).toBe(false);
    expect(individualGiftGrantSchema.safeParse({ days: 1.5, note: "kampanya" }).success).toBe(false);
    expect(individualGiftGrantSchema.safeParse({ days: 7 }).success).toBe(false);
    expect(individualGiftRevokeSchema.safeParse({ note: "ab" }).success).toBe(false);
    expect(individualGiftRevokeSchema.safeParse({ note: "yanlış hesap" }).success).toBe(true);
  });
});

describe("düğmeler", () => {
  it("ücretli hak sürerken hediye kapalı; bitmiş ücretli ya da hediye engel değil", () => {
    expect(giftGrantBlock([{ platform: "ios", status: "active" }])).toBe("paid_active");
    expect(giftGrantBlock([{ platform: "android", status: "grace" }])).toBe("paid_active");
    expect(giftGrantBlock([{ platform: "web", status: "active" }])).toBe("paid_active");
    expect(giftGrantBlock([{ platform: "web", status: "expired" }, { platform: "gift", status: "active" }])).toBeNull();
    expect(giftGrantBlock([])).toBeNull();
  });

  it("geri al yalnız etkin hediye satırında", () => {
    expect(canRevokeGift({ platform: "gift", status: "active" })).toBe(true);
    expect(canRevokeGift({ platform: "gift", status: "expired" })).toBe(false);
    expect(canRevokeGift({ platform: "web", status: "active" })).toBe(false);
  });
});

describe("panel yanıtları", () => {
  it("ver", () => {
    expect(parseGiftGrantResult({ ok: true, outcome: "started", period_end: "2026-12-04T10:00:00+00:00" })).toEqual({
      outcome: "started",
      periodEnd: "2026-12-04T10:00:00+00:00",
    });
    expect(parseGiftGrantResult({ ok: true, outcome: "paid_active", subscription_id: "x" })).toEqual({ outcome: "paid_active", periodEnd: null });
    expect(parseGiftGrantResult({ ok: false, outcome: "invalid", field: "note" })).toEqual({ reject: "invalid", field: "note" });
    expect(parseGiftGrantResult({ ok: false, outcome: "not_found" })).toEqual({ reject: "not_found" });
    expect(parseGiftGrantResult({ ok: true, outcome: "already" })).toEqual({ reject: "unexpected" });
    expect(parseGiftGrantResult(null)).toEqual({ reject: "unexpected" });
  });

  it("geri al", () => {
    expect(parseGiftRevokeResult({ ok: true, outcome: "revoked" })).toEqual({ outcome: "revoked" });
    expect(parseGiftRevokeResult({ ok: true, outcome: "not_active" })).toEqual({ outcome: "not_active" });
    const reject = parseGiftRevokeResult({ ok: false, outcome: "not_found" });
    expect(isGiftReject(reject)).toBe(true);
  });
});

describe("hediye geçmişi", () => {
  const row = (over: Partial<UserGiftEventRow>): UserGiftEventRow => ({
    id: "a",
    subscription_id: "s",
    kind: "grant",
    days: 7,
    note: "kampanya",
    actor: "ekip@edoras",
    outcome: "started",
    period_end_after: "2026-12-04T00:00:00Z",
    created_at: "2026-11-27T10:00:00Z",
    ...over,
  });

  it("en yeni üstte, bozuk satır atılır, geri almada gün yok", () => {
    const events = buildUserGiftEvents([
      row({ id: "a" }),
      row({ id: "b", kind: "revoke", days: null, outcome: "revoked", created_at: "2026-11-28T10:00:00Z" }),
      row({ id: "c", kind: "other" }),
      row({ id: "d", outcome: "already" }),
    ]);
    expect(events.map((e) => e.id)).toEqual(["b", "a"]);
    expect(events[0]).toMatchObject({ kind: "revoke", days: null, outcome: "revoked" });
    expect(events[1]).toMatchObject({ kind: "grant", days: 7, periodEndAfter: "2026-12-04T00:00:00Z" });
  });
});
