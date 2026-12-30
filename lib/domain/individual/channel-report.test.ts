import { describe, expect, it } from "vitest";
import {
  buildHeardFromBreakdown,
  buildReferralBreakdown,
  channelRangeBounds,
  countReferralsByCampaign,
  referralLookupIds,
  referralSourceTotals,
  resolveChannelRange,
  type CampaignCodeRef,
  type ReferralRow,
} from "./channel-report";

const ref = (source: string, id: string): ReferralRow => ({
  source,
  institution_id: source === "institution" ? id : null,
  campaign_code_id: source === "campaign" ? id : null,
  tutor_institution_id: source === "tutor" ? id : null,
});

describe("resolveChannelRange", () => {
  const today = "2026-11-19";
  it("varsayılan: bugün dahil son 30 gün", () => {
    expect(resolveChannelRange(null, null, today)).toEqual({ from: "2026-10-21", to: today });
    expect(resolveChannelRange("", "", today)).toEqual({ from: "2026-10-21", to: today });
  });
  it("tek uç, bozuk tarih, ters aralık ve 400 günden uzun aralık reddedilir", () => {
    expect(resolveChannelRange("2026-11-01", null, today)).toBeNull();
    expect(resolveChannelRange("2026-02-30", "2026-03-01", today)).toBeNull();
    expect(resolveChannelRange("2026-11-10", "2026-11-01", today)).toBeNull();
    expect(resolveChannelRange("2025-01-01", "2026-11-19", today)).toBeNull();
    expect(resolveChannelRange("2026-11-01", "2026-11-01", today)).toEqual({ from: "2026-11-01", to: "2026-11-01" });
  });
  it("İstanbul günü → [başlangıç, bitişin ertesi günü)", () => {
    expect(channelRangeBounds({ from: "2026-11-01", to: "2026-11-30" })).toEqual({
      start: "2026-11-01T00:00:00+03:00",
      end: "2026-12-01T00:00:00+03:00",
    });
  });
});

describe("getiren dağılımı", () => {
  const campaigns = new Map<string, CampaignCodeRef>([
    ["c1", { id: "c1", code: "ACI2027", name: "Açı YKS", owner_name: "Açı Yayınları", owner_type: "publisher" }],
  ]);
  const names = new Map([
    ["i1", "Çap Dershanesi"],
    ["i2", "Bilge Kurs"],
    ["t1", "Ayşe Yılmaz"],
  ]);

  it("kaynak × getiren × sayı, çoktan aza; eşitlikte Türkçe ada göre", () => {
    const rows = [ref("institution", "i1"), ref("campaign", "c1"), ref("campaign", "c1"), ref("tutor", "t1"), ref("institution", "i2"), ref("campaign", "c1")];
    const items = buildReferralBreakdown(rows, names, campaigns);
    expect(items.map((i) => [i.source, i.name, i.count])).toEqual([
      ["campaign", "Açı YKS", 3],
      ["tutor", "Ayşe Yılmaz", 1],
      ["institution", "Bilge Kurs", 1],
      ["institution", "Çap Dershanesi", 1],
    ]);
    expect(items[0]).toMatchObject({ code: "ACI2027", ownerName: "Açı Yayınları", ownerType: "publisher" });
    expect(items[1]).toMatchObject({ code: null, ownerName: null, ownerType: null });
    expect(referralSourceTotals(items)).toEqual({ institution: 2, campaign: 3, tutor: 1 });
  });

  it("bilinmeyen kaynak ya da boş getiren sayılmaz; adı bulunamayan getiren null adla kalır", () => {
    const rows: ReferralRow[] = [
      { source: "x", institution_id: "i1", campaign_code_id: null, tutor_institution_id: null },
      { source: "campaign", institution_id: "i1", campaign_code_id: null, tutor_institution_id: null },
      ref("institution", "i9"),
    ];
    const items = buildReferralBreakdown(rows, names, campaigns);
    expect(items).toEqual([{ source: "institution", id: "i9", name: null, code: null, ownerName: null, ownerType: null, count: 1 }]);
    expect(referralSourceTotals([])).toEqual({ institution: 0, campaign: 0, tutor: 0 });
  });

  it("okunacak adlar: kurum + öğretmen kurumu bir listede, kampanya ayrı, tekrarsız", () => {
    const ids = referralLookupIds([ref("institution", "i1"), ref("tutor", "t1"), ref("institution", "i1"), ref("campaign", "c1")]);
    expect(ids.institutionIds.sort()).toEqual(["i1", "t1"]);
    expect(ids.campaignIds).toEqual(["c1"]);
  });

  it("kod başına kayıt sayısı", () => {
    expect(countReferralsByCampaign([{ campaign_code_id: "c1" }, { campaign_code_id: "c1" }, { campaign_code_id: "c2" }, { campaign_code_id: null }])).toEqual({
      c1: 2,
      c2: 1,
    });
  });
});

describe('"Nereden duydun?" dağılımı', () => {
  it("bütün seçenekler (0 dahil), çoktan aza; eşitlikte ekran sırası; listede olmayan değer sayılmaz", () => {
    const rows = ["tiktok", "instagram", "tiktok", "facebook", "other"].map((heard_from) => ({ heard_from }));
    const items = buildHeardFromBreakdown(rows);
    expect(items).toHaveLength(10);
    expect(items.slice(0, 3)).toEqual([
      { value: "tiktok", count: 2 },
      { value: "instagram", count: 1 },
      { value: "other", count: 1 },
    ]);
    expect(items.slice(3).map((i) => i.value)).toEqual(["youtube", "search", "store", "friend_family", "school", "teacher", "national_exam"]);
    expect(items.reduce((sum, i) => sum + i.count, 0)).toBe(4);
  });
});
