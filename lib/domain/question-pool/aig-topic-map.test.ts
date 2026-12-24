import { describe, expect, it } from "vitest";

import { AIG_MAARIF_TOPIC_MAP, AIG_TOPIC_MAP, AIG_UNIT_TOPIC_MAP, aigTopicId } from "./aig-topic-map";
import { resolvePoolSubject } from "./objective-match";
import { OSYM_OBJECTIVE_MAP } from "./osym-objective-map";

describe("AIG_TOPIC_MAP", () => {
  it("yalnız TYT/AYT kodları, konu kimliği pozitif tam sayı, dersi çözülür", () => {
    expect(AIG_TOPIC_MAP.size).toBe(109);
    for (const [code, topicId] of AIG_TOPIC_MAP) {
      expect(code).toMatch(/^(TYT|AYT)\.[A-Z]{3}\.\d{2}\.\d{2}$/);
      expect(Number.isInteger(topicId) && topicId > 0).toBe(true);
      expect(resolvePoolSubject("ÖSYM", code)).not.toBeNull();
    }
  });

  it("kazanımı eşleşen kodla çakışmaz (kazanım varsa konu panelde bağdan gelir)", () => {
    for (const code of AIG_TOPIC_MAP.keys()) expect(OSYM_OBJECTIVE_MAP.has(code)).toBe(false);
  });

  it("metni kazanıma uymadığı için kazanım listesinden çıkarılan kodlar konuya bağlanır", () => {
    for (const code of ["AYT.FIZ.07.06", "AYT.MAT.11.03", "TYT.MAT.11.03"]) expect(AIG_TOPIC_MAP.has(code)).toBe(true);
  });

  it("YDT İngilizce kodunun katalogda konusu yok", () => {
    expect([...AIG_TOPIC_MAP.keys()].some((code) => code.startsWith("YDT."))).toBe(false);
  });
});

describe("aigTopicId", () => {
  it("dondurulmuş listedeki her kod ünite tablosundan da AYNI konuyu verir", () => {
    for (const [code, topicId] of AIG_TOPIC_MAP) {
      expect(AIG_UNIT_TOPIC_MAP.get(code.split(".").slice(0, 3).join("."))).toBe(topicId);
      expect(aigTopicId(code)).toBe(topicId);
    }
  });

  it("listede olmayan yeni kod ünitesinin konusuna bağlanır", () => {
    expect(AIG_TOPIC_MAP.has("AYT.TUR.08.03")).toBe(false);
    expect(aigTopicId("AYT.TUR.08.03")).toBe(AIG_TOPIC_MAP.get("AYT.TUR.08.01")); // Divan Edebiyatı
    expect(aigTopicId("TYT.TAR.07.01")).toBe(74);
    expect(aigTopicId("AYT.COG1.01.08")).toBe(187); // AYT Coğrafya-1 / Doğal Sistemler
    expect(aigTopicId("AYT.COG2.01.21")).toBe(211); // AYT Coğrafya-2 / Doğal Sistemler: aynı ünite numarası, ayrı ders
    expect(aigTopicId("AYT.TAR1.08.04")).not.toBe(aigTopicId("AYT.TAR2.08.04"));
  });

  it("ünite ve Maarif tablolarındaki her kodun dersi çözülür, konu kimliği pozitif tam sayıdır", () => {
    for (const [unit, topicId] of AIG_UNIT_TOPIC_MAP) {
      expect(unit).toMatch(/^(TYT|AYT)\.[A-Z0-9]+\.\d{2}$/);
      expect(Number.isInteger(topicId) && topicId > 0).toBe(true);
    }
    for (const [code, topicId] of AIG_MAARIF_TOPIC_MAP) {
      expect(resolvePoolSubject("ÖSYM", code)).not.toBeNull();
      expect(Number.isInteger(topicId) && topicId > 0).toBe(true);
    }
  });

  it("felsefe grubu kodu konu kimliğini kendisi taşır; aralık dışındaki sayı konu sayılmaz", () => {
    expect(aigTopicId("AYT.FELSEFE.K1167")).toBe(1167);
    expect(aigTopicId("AYT.MANTIK.K1185")).toBe(1185);
    expect(aigTopicId("AYT.MANTIK.K1186")).toBeUndefined();
    expect(aigTopicId("AYT.SOSYOLOJI.K12")).toBeUndefined();
  });

  it("Maarif kodu konuya bağlanır; kalıp istisnası koddan önce gelir", () => {
    expect(aigTopicId("KİM.10.2.7")).toBe(AIG_UNIT_TOPIC_MAP.get("AYT.KIM.03"));
    expect(aigTopicId("MAT.9.1.4", "tek-cift-oncul")).toBe(AIG_UNIT_TOPIC_MAP.get("TYT.MAT.01"));
    expect(aigTopicId("MAT.9.1.4", "ardisik-basamak")).toBe(AIG_UNIT_TOPIC_MAP.get("TYT.MAT.02"));
  });

  it("katalogda konusu olmayan kod (YDT, tanınmayan biçim) konusuz kalır", () => {
    expect(aigTopicId("YDT.ING.08.02")).toBeUndefined();
    expect(aigTopicId("10.3.1")).toBeUndefined();
    expect(aigTopicId("")).toBeUndefined();
  });
});
