import { describe, expect, it } from "vitest";
import { buildTopicChoices, topicLabel, type CatalogTopic } from "./topic-choice";

const t = (id: number, name: string, subject: string, exam: "TYT" | "AYT", subjectOrder: number | null = 1): CatalogTopic => ({
  id,
  name,
  subject,
  exam,
  subjectOrder,
});

describe("topicLabel", () => {
  it("ders adında sınav yoksa ekler, varsa tekrarlamaz", () => {
    expect(topicLabel(t(1, "Divan Edebiyatı", "Türk Dili ve Edebiyatı", "AYT"))).toBe("AYT Türk Dili ve Edebiyatı · Divan Edebiyatı");
    expect(topicLabel(t(1, "Üslup", "AYT Edebiyat", "AYT"))).toBe("AYT Edebiyat · Üslup");
  });
});

describe("buildTopicChoices", () => {
  const catalog = [
    t(10, "Sözcükte Anlam", "Türkçe", "TYT", 1),
    t(20, "Divan Edebiyatı", "Türk Dili ve Edebiyatı", "AYT", 1),
    t(21, "Halk Edebiyatı", "Türk Dili ve Edebiyatı", "AYT", 1),
    t(22, "Tanzimat Edebiyatı", "Türk Dili ve Edebiyatı", "AYT", 1),
    t(30, "Hücre", "Biyoloji", "TYT", 5),
  ];

  it("bağlı konular önce (onaylı → gözlenen → önerilen), reddedilen ve katalog dışı düşer", () => {
    const { suggested, others } = buildTopicChoices(catalog, [
      { topicId: 22, status: "observed" },
      { topicId: 21, status: "proposed" },
      { topicId: 20, status: "approved" },
      { topicId: 30, status: "rejected" },
      { topicId: 999, status: "approved" },
    ]);
    expect(suggested.map((o) => o.id)).toEqual([20, 22, 21]);
    expect(others.map((o) => o.id)).toEqual([10, 30]);
  });

  it("aynı konunun iki bağında en iyi durum sayılır", () => {
    const { suggested } = buildTopicChoices(catalog, [
      { topicId: 21, status: "proposed" },
      { topicId: 21, status: "approved" },
      { topicId: 20, status: "observed" },
    ]);
    expect(suggested.map((o) => o.id)).toEqual([21, 20]);
  });

  it("bağ yoksa tüm katalog: TYT önce, sonra ders sırası", () => {
    const { suggested, others } = buildTopicChoices(catalog, []);
    expect(suggested).toEqual([]);
    expect(others.map((o) => o.id)).toEqual([10, 30, 20, 21, 22]);
    expect(others[0].label).toBe("TYT Türkçe · Sözcükte Anlam");
  });
});
