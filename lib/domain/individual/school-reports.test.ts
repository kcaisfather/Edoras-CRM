import { describe, expect, it } from "vitest";
import { parseSchoolReportList, schoolReportFileNameFrom, suggestSameSchool, type SchoolReportGroup } from "./school-reports";

const g = (key: string, nameKey: string | null, provinceKey = "istanbul", kind: "school" | "institution" = "school"): SchoolReportGroup => ({
  key,
  kind,
  label: key,
  province: "İstanbul",
  provinceKey,
  participantCount: 1,
  variants: [],
  nameKey,
});

describe("okul raporları (görev 127)", () => {
  it("benzer ad önerisi: sözcükleri kapsayan, aynı ildeki okul adı", () => {
    const a = g("a", "kadikoy anadolu");
    const others = [g("b", "kadikoy anadolu lisesi"), g("c", "kadikoy anadolu lisesi", "ankara"), g("d", "fen lisesi"), g("e", null, "istanbul", "institution")];
    expect(suggestSameSchool(a, others).map((x) => x.key)).toEqual(["b"]);
    expect(suggestSameSchool(g("k", null, "istanbul", "institution"), others)).toEqual([]);
  });

  it("panel gövdesi sözleşme dışıysa null", () => {
    expect(parseSchoolReportList({ groups: [] })).toBeNull();
    expect(parseSchoolReportList({ exam: { id: "x", title: "T", ranksPublishAt: "2027-02-02" }, groups: [g("a", "x")], unassigned: 0, merges: [] })).not.toBeNull();
  });

  it("dosya adı yalnız güvenli karakterle", () => {
    expect(schoolReportFileNameFrom('attachment; filename="okul-raporu-kal.pdf"')).toBe("okul-raporu-kal.pdf");
    expect(schoolReportFileNameFrom('attachment; filename="../x y.pdf"')).toBe("okul-raporu.pdf");
    expect(schoolReportFileNameFrom(null)).toBe("okul-raporu.pdf");
  });
});
