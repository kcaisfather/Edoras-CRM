import { describe, expect, it } from "vitest";
import { parseGrowthPaste, parseReportDay, parseReportNumber } from "./growth-paste";
import { GROWTH_MSG, growthArmSchema, growthDaysSchema, growthDecisionCloseSchema } from "./growth-schemas";

const TODAY = "2026-12-30";
const paste = (text: string) => parseGrowthPaste(text, TODAY);

describe("sayı biçimleri", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["₺1.234,56", 1234.56],
    ["80,50 TL", 80.5],
    ["79.97", 79.97],
    ["1.234", 1234],
    ["1,234", 1234],
    ["1.234.567", 1234567],
    ["0,500", 0.5],
    ["1200", 1200],
    ["-", 0],
    ["", 0],
  ])("%s → %d", (text, value) => expect(parseReportNumber(text)).toBe(value));

  it.each(["abc", "-5", "1.23.4", "12.34,56", "1,2,3", "5,"])("%s okunmaz", (text) => expect(parseReportNumber(text)).toBeNull());
});

describe("tarih biçimleri", () => {
  it.each(["2026-12-29", "29.12.2026", "29/12/2026", "29 Ara 2026", "29 Aralık 2026", "Dec 29, 2026", "29 December 2026"])("%s", (text) =>
    expect(parseReportDay(text)).toBe("2026-12-29")
  );
  it.each(["12/29/2026", "31.02.2026", "dün", "", "29 Foo 2026"])("%s okunmaz", (text) => expect(parseReportDay(text)).toBeNull());
});

describe("yapıştırma", () => {
  const row = { day: "2026-12-29", spendKurus: 8050, impressions: 1200, clicks: 35 };

  it("başlıksız: gün, harcama, gösterim, tıklama (sekme, noktalı virgül, boşluk)", () => {
    for (const text of ["29.12.2026\t80,50\t1.200\t35", "2026-12-29;80,50;1200;35", "29.12.2026 80,50 1200 35", "2026-12-29,80.50,1200,35"]) {
      expect(paste(text), text).toEqual({ rows: [row], errors: [], missingColumns: [], tooMany: false });
    }
  });

  it("Meta dökümü: sütunlar addan bulunur, bağlantı tıklaması seçilir", () => {
    const text = 'Gün\tTıklamalar (Tümü)\tHarcanan Tutar (TRY)\tGösterim\tBağlantı Tıklamaları\n2026-12-29\t90\t80.5\t1200\t35';
    expect(paste(text).rows).toEqual([row]);
  });

  it("Google Ads dökümü: baştaki rapor satırları ve toplam atlanır, tırnaklı virgül bozulmaz", () => {
    const text = [
      "Campaign report",
      '"December 1, 2026 - December 29, 2026"',
      "Day,Clicks,Impr.,Cost",
      '"Dec 29, 2026",35,"1,200",80.50',
      'Total: Campaigns,35,"1,200",80.50',
    ].join("\n");
    expect(paste(text)).toMatchObject({ rows: [row], errors: [] });
  });

  it("hatalar satır numarasıyla gelir, doğru satırlar kalır", () => {
    const text = [
      "29.12.2026\t80,50\t1200\t35",
      "",
      "31.12.2026\t1\t1\t1",
      "bugün\t1\t1\t1",
      "29.12.2026\t1\t1\t1",
      "28.12.2026\tçok\t1\t1",
      "28.12.2026\t1\t1,5\t1",
      "28.12.2026\t1\t10\tx",
      "28.12.2026\t1\t10\t900",
      "28.12.2026\t1\t10",
      "28.12.2026\t200.000,00\t10\t1",
    ].join("\n");
    const r = paste(text);
    expect(r.rows).toEqual([row]);
    expect(r.errors).toEqual([
      { line: 3, issue: "dayRange" },
      { line: 4, issue: "day" },
      { line: 5, issue: "duplicate" },
      { line: 6, issue: "spend" },
      { line: 7, issue: "impressions" },
      { line: 8, issue: "clicks" },
      { line: 9, issue: "swapped" },
      { line: 10, issue: "columns" },
      { line: 11, issue: "spendRange" },
    ]);
  });

  it("başlıkta eksik sütun varsa hiçbir satır okunmaz", () => {
    expect(paste("Gün\tMaliyet\n2026-12-29\t80,50")).toEqual({ rows: [], errors: [], missingColumns: ["impressions", "clicks"], tooMany: false });
  });
});

describe("şemalar", () => {
  const armInput = { tag: " META-ig ", name: " Video ", channel: "instagram", audience: "student", active: true, dailyBudgetKurus: 8000, startedOn: "", note: "" };

  it("reklam: etiket küçük harfe iner, boş alanlar null olur, bozuk etiket reddedilir", () => {
    expect(growthArmSchema.parse(armInput)).toEqual({ ...armInput, tag: "meta-ig", name: "Video", startedOn: null, note: null });
    expect(growthArmSchema.parse({ ...armInput, tag: "" }).tag).toBeNull();
    for (const tag of ["büyük", "yok", "-a"]) {
      expect(growthArmSchema.safeParse({ ...armInput, tag }).error?.issues[0].message, tag).toBe(GROWTH_MSG.tag);
    }
    expect(growthArmSchema.safeParse({ ...armInput, dailyBudgetKurus: 80.5 }).success).toBe(false);
  });

  it("günler: gelecek ve tekrar eden gün reddedilir", () => {
    const schema = growthDaysSchema(TODAY);
    const armId = "11111111-1111-4111-8111-111111111111";
    const day = { day: TODAY, spendKurus: 1, impressions: 1, clicks: 1 };
    expect(schema.safeParse({ armId, rows: [day] }).success).toBe(true);
    expect(schema.safeParse({ armId, rows: [day, day] }).success).toBe(false);
    expect(schema.safeParse({ armId, rows: [{ ...day, day: "2026-12-31" }] }).success).toBe(false);
    expect(schema.safeParse({ armId, rows: [] }).success).toBe(false);
  });

  it("karar kapatma yalnız uygulandı / vazgeçildi", () => {
    expect(growthDecisionCloseSchema.parse({ status: "applied", outcome: " " })).toEqual({ status: "applied", outcome: null });
    expect(growthDecisionCloseSchema.safeParse({ status: "open" }).success).toBe(false);
  });
});
