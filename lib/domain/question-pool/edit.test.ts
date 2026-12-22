import { describe, expect, it } from "vitest";
import { applyQuestionEdit, changedQuestionFields } from "./edit";
import type { QuestionBody } from "./rules";
import { questionEditSchema } from "./schemas";

const BODY: QuestionBody = {
  stem: "Soru",
  options: ["1", "2", "3", "4", "5"],
  key: "B",
  explanation: "Doğru cevap A seçeneğidir.",
  meta: { form: "llm", option_origins: ["hata", "anahtar", "", "", ""] },
};
const same = { stem: BODY.stem, options: BODY.options, key: BODY.key, explanation: BODY.explanation };

describe("soru düzeltme", () => {
  it("değişmeyen düzeltme alan döndürmez", () => {
    expect(changedQuestionFields(BODY, same)).toEqual([]);
    expect(changedQuestionFields({ ...BODY, explanation: null }, { ...same, explanation: null })).toEqual([]);
  });

  it("yalnız açıklama değişince dayanak bilgisi aynen kalır", () => {
    const edit = { ...same, explanation: "İki doğrudur." };
    expect(changedQuestionFields(BODY, edit)).toEqual(["explanation"]);
    expect(applyQuestionEdit(BODY, edit)).toEqual({ ...BODY, explanation: "İki doğrudur." });
  });

  it("şık ya da cevap değişince çeldirici kökenleri düşer, kalan dayanak durur", () => {
    expect(applyQuestionEdit(BODY, { ...same, key: "C" }).meta).toEqual({ form: "llm" });
    expect(applyQuestionEdit(BODY, { ...same, options: ["1", "2", "3", "4", "6"] }).meta).toEqual({ form: "llm" });
    expect(BODY.meta?.option_origins).toHaveLength(5);
  });

  it("eksik şık, boş şık, geçersiz cevap ve fazla alan reddedilir; boş açıklama null olur", () => {
    expect(questionEditSchema.safeParse({ ...same, options: ["1", "2"] }).success).toBe(false);
    expect(questionEditSchema.safeParse({ ...same, options: ["1", "2", "3", "4", " "] }).success).toBe(false);
    expect(questionEditSchema.safeParse({ ...same, key: "F" }).success).toBe(false);
    expect(questionEditSchema.safeParse({ ...same, meta: {} }).success).toBe(false);
    expect(questionEditSchema.parse({ ...same, explanation: " " }).explanation).toBeNull();
  });
});
