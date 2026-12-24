import { describe, expect, it } from "vitest";

import type { AutoDecisionFlags } from "@/lib/domain/ai-review/rules";
import { hasKnownPanelTarget, retryAutoApprovable, type RetryPendingQuestion, type RetryPendingState } from "./transfer-retry";

const aig = (objectiveCode: string | null, over: Partial<RetryPendingQuestion> = {}): RetryPendingQuestion => ({
  source: "AIG",
  program: "yks",
  subject: "ÖSYM",
  objectiveCode,
  model: "kalip",
  aiVerdict: "ONAY",
  aiConfidence: 0.95,
  aiReviewed: true,
  ...over,
});
const flags: AutoDecisionFlags = { autoApprove: true, autoReject: true, minConfidence: 0.9 };
const clean: RetryPendingState = { hasPanelRow: false, touchedByStaff: false, checkIssueCount: 0 };

describe("hasKnownPanelTarget", () => {
  it("konusu tabloda olan kalıp kodlarını tanır", () => {
    expect(hasKnownPanelTarget(aig("AYT.MANTIK.K1183"))).toBe(true);
    expect(hasKnownPanelTarget(aig("AYT.COG2.03.28"))).toBe(true);
    expect(hasKnownPanelTarget(aig("KİM.10.2.7", { subject: "KİM" }))).toBe(true);
    expect(hasKnownPanelTarget(aig("MAT.9.1.3"))).toBe(true);
    expect(hasKnownPanelTarget(aig("AYT.BIY.12.02"))).toBe(true); // kazanım listesinde
  });

  it("katalogda karşılığı olmayan, kodu boş ya da LGS sorusunu tanımaz", () => {
    expect(hasKnownPanelTarget(aig("YDT.ING.08.02"))).toBe(false);
    expect(hasKnownPanelTarget(aig(null))).toBe(false);
    expect(hasKnownPanelTarget(aig("AYT.MANTIK.K1183", { program: "lgs" }))).toBe(false);
  });

  it("dil modeli sorusunun konusu tablodan gelmez (kazanımı panelde aranır)", () => {
    expect(hasKnownPanelTarget(aig("AYT.MANTIK.K1183", { source: "LLM" }))).toBe(false);
    expect(hasKnownPanelTarget(aig("10.3.1", { source: "LLM", subject: "Tarih" }))).toBe(false);
  });
});

describe("retryAutoApprovable", () => {
  it("ön incelemesi ONAY, güveni eşiğin üstünde, eli değmemiş kalıp sorusu onaylanır", () => {
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183"), flags, clean)).toBe(true);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiConfidence: 0.9 }), flags, clean)).toBe(true);
  });

  it("güveni düşük, BELİRSİZ, RED ya da hiç incelenmemiş soru insanda kalır", () => {
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiConfidence: 0.85 }), flags, clean)).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiVerdict: "BELIRSIZ" }), flags, clean)).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiVerdict: "RED" }), flags, clean)).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiReviewed: false }), flags, clean)).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183", { aiVerdict: null, aiConfidence: null }), flags, clean)).toBe(false);
  });

  it("kendiliğinden onay bayrağı kapalıyken hiçbir soru onaylanmaz", () => {
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183"), { ...flags, autoApprove: false }, clean)).toBe(false);
  });

  it("dil modeli sorusu kendiliğinden onaylanmaz", () => {
    expect(retryAutoApprovable(aig("AYT.BIY.12.02", { source: "LLM" }), flags, clean)).toBe(false);
  });

  it("onayı geri alınmış, düzeltilmiş ya da mekanik kontrolden geçemeyen soru insanda kalır", () => {
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183"), flags, { ...clean, hasPanelRow: true })).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183"), flags, { ...clean, touchedByStaff: true })).toBe(false);
    expect(retryAutoApprovable(aig("AYT.MANTIK.K1183"), flags, { ...clean, checkIssueCount: 1 })).toBe(false);
  });

  it("konusu bilinmeyen soru denenmez", () => {
    expect(retryAutoApprovable(aig("YDT.ING.08.02"), flags, clean)).toBe(false);
  });
});
