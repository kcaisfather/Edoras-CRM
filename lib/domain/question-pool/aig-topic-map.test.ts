import { describe, expect, it } from "vitest";

import { AIG_TOPIC_MAP } from "./aig-topic-map";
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
