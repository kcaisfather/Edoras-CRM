import { describe, expect, it } from "vitest";
import {
  SCHOOL_AI_COACH_EXCEL_HEADER,
  buildSchoolAiCoachReport,
  countSchoolAiCoachStudents,
  schoolAiCoachAmountKurus,
  schoolAiCoachBilledStudents,
  schoolAiCoachBlock,
  schoolAiCoachExcelRows,
  schoolAiCoachInstitutionIds,
  schoolAiCoachModuleOn,
  schoolAiCoachMonthDate,
} from "./school-ai-coach";

describe("Kurum öder AI Koç — fatura kuralı (DO3/DO5)", () => {
  it("sayılan yoksa 0, varsa en az 20", () => {
    expect(schoolAiCoachBilledStudents(0)).toBe(0);
    expect(schoolAiCoachBilledStudents(-3)).toBe(0);
    expect(schoolAiCoachBilledStudents(1)).toBe(20);
    expect(schoolAiCoachBilledStudents(20)).toBe(20);
    expect(schoolAiCoachBilledStudents(21)).toBe(21);
    expect(schoolAiCoachBilledStudents(320)).toBe(320);
  });

  it("tutar = faturalanan × 200 TL (kuruş)", () => {
    expect(schoolAiCoachAmountKurus(0)).toBe(0);
    expect(schoolAiCoachAmountKurus(12)).toBe(400_000);
    expect(schoolAiCoachAmountKurus(73)).toBe(1_460_000);
  });

  it("ay anahtarı → ayın ilk günü", () => {
    expect(schoolAiCoachMonthDate("2026-12")).toBe("2026-12-01");
  });
});

describe("Kurum öder AI Koç — anahtar kapısı (DO7)", () => {
  it("yalnız YKS okulu açılır", () => {
    expect(schoolAiCoachBlock({ program: "yks", isIndividual: false, isTutor: false })).toBeNull();
    expect(schoolAiCoachBlock({ program: "yks", isIndividual: null, isTutor: null })).toBeNull();
    expect(schoolAiCoachBlock({ program: "lgs", isIndividual: false, isTutor: false })).toBe("notYks");
    expect(schoolAiCoachBlock({ program: null, isIndividual: false, isTutor: false })).toBe("notYks");
    expect(schoolAiCoachBlock({ program: "yks", isIndividual: true, isTutor: false })).toBe("individual");
    expect(schoolAiCoachBlock({ program: "yks", isIndividual: false, isTutor: true })).toBe("tutor");
  });
});

describe("Kurum öder AI Koç — aylık rapor", () => {
  const rows = [
    { institution_id: "a", student_id: "s1" },
    { institution_id: "a", student_id: "s2" },
    { institution_id: "a", student_id: "s2" }, // tekrar → tek sayılır
    { institution_id: "a", student_id: null }, // öğrencisi silinmiş satır da sayılır
    { institution_id: "a", student_id: null },
    { institution_id: "b", student_id: "t1" },
  ];

  it("kurum başına sayım: tekrar tek, silinmiş öğrenci ayrı", () => {
    const counts = countSchoolAiCoachStudents(rows);
    expect(counts.get("a")).toBe(4);
    expect(counts.get("b")).toBe(1);
    expect(schoolAiCoachInstitutionIds(rows)).toEqual(["a", "b"]);
  });

  it("modül durumu: satır yoksa ya da NULL ise katalog varsayılanı", () => {
    expect(schoolAiCoachModuleOn(undefined, false)).toBe(false);
    expect(schoolAiCoachModuleOn({ institution_id: "a", enabled: null }, true)).toBe(true);
    expect(schoolAiCoachModuleOn({ institution_id: "a", enabled: true }, false)).toBe(true);
    expect(schoolAiCoachModuleOn({ institution_id: "a", enabled: false }, true)).toBe(false);
  });

  it("satırlar ada göre (adsız sona), toplamlar faturalanan üzerinden", () => {
    const names = new Map([
      ["a", "Zeytin Dershanesi"],
      ["b", "Çınar Koleji"],
    ]);
    const report = buildSchoolAiCoachReport(
      "2026-11",
      [...rows, { institution_id: "c", student_id: "u1" }],
      names,
      [{ institution_id: "b", enabled: true }],
      false
    );
    expect(report.items.map((i) => i.name)).toEqual(["Çınar Koleji", "Zeytin Dershanesi", null]);
    expect(report.items[0]).toEqual({ institutionId: "b", name: "Çınar Koleji", counted: 1, billed: 20, amountKurus: 400_000, moduleOn: true });
    expect(report.items[1].moduleOn).toBe(false);
    expect(report.totals).toEqual({ institutions: 3, counted: 6, billed: 60, amountKurus: 1_200_000 });
    expect(report.minBilled).toBe(20);
    expect(report.priceKurus).toBe(20_000);
  });

  it("boş ay boş rapor", () => {
    const report = buildSchoolAiCoachReport("2026-10", [], new Map(), [], false);
    expect(report.items).toEqual([]);
    expect(report.totals).toEqual({ institutions: 0, counted: 0, billed: 0, amountKurus: 0 });
  });

  it("Excel: kurum satırları + Toplam, tutar TR biçiminde", () => {
    const report = buildSchoolAiCoachReport("2026-11", rows, new Map([["a", "Zeytin"]]), [{ institution_id: "a", enabled: true }], false);
    const excel = schoolAiCoachExcelRows(report);
    expect(excel[0]).toHaveLength(SCHOOL_AI_COACH_EXCEL_HEADER.length);
    expect(excel).toEqual([
      ["2026-11", "Zeytin", 4, 20, "200,00", "4000,00", "Açık"],
      ["2026-11", "Adsız kurum", 1, 20, "200,00", "4000,00", "Kapalı"],
      ["2026-11", "Toplam", 5, 40, "", "8000,00", ""],
    ]);
  });
});
