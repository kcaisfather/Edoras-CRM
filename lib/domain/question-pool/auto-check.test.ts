import { describe, expect, it } from "vitest";
import { hasBrokenFormula, questionAutoCheckIssues } from "./auto-check";
import type { QuestionBody } from "./rules";

const body = (over: Partial<QuestionBody> = {}): QuestionBody => ({
  stem: "Buna göre aşağıdakilerden hangisi doğrudur?",
  options: ["2", "3", "4", "5", "6"],
  key: "A",
  explanation: "İki sayının toplamı 2'dir.",
  ...over,
});
const LETTER = "açıklamada şık harfi ya da sırası geçiyor";

describe("questionAutoCheckIssues", () => {
  it("temiz soruda sorun yok", () => {
    expect(questionAutoCheckIssues(body())).toEqual([]);
    expect(questionAutoCheckIssues(body({ explanation: null }))).toEqual([]);
  });
  it.each([
    "A seçeneği bu ana düşünceyi özetler.",
    "A, B, C ve E seçeneklerindeki ifadeler doğrudur.",
    "Bu nedenle son seçenek yanlıştır.",
    "Dolayısıyla üçüncü şıktaki ifade yanlıştır.",
    "Doğru cevap ikinci seçenektir.",
    "Doğru seçenek A'dır.",
    "Doğru cevap: C",
    "İç dünya verildiği (A), sadelik vurgulandığı (B) görülür.",
  ])("şık harfi/sırası: %s", (explanation) => {
    expect(questionAutoCheckIssues(body({ explanation }))).toEqual([LETTER]);
  });
  it.each([
    "A noktasından geçen doğru B noktasını keser.",
    "A kümesinin eleman sayısı s(A) = 3 olur.",
    "C vitamini suda çözünür; cevap verilirken buna bakılır.",
    "Doğru seçenekler arasında ilk akla gelen budur.",
  ])("harf atfı sayılmaz: %s", (explanation) => {
    expect(questionAutoCheckIssues(body({ explanation }))).toEqual([]);
  });
  it("modelin kendi notu", () => {
    expect(questionAutoCheckIssues(body({ explanation: "dogru_index 3 olmalı." }))).toHaveLength(1);
    expect(questionAutoCheckIssues(body({ explanation: "Şıklar güncellenmelidir." }))).toHaveLength(1);
  });
  it("yabancı harf; Yunan harfi serbest", () => {
    expect(questionAutoCheckIssues(body({ explanation: "Kuvvət artar." }))).toEqual(["yabancı harf var"]);
    expect(questionAutoCheckIssues(body({ explanation: "α açısı 30° olur." }))).toEqual([]);
  });
  it("aynı şık; büyük/küçük harf farkı ayrı şıktır", () => {
    expect(questionAutoCheckIssues(body({ options: ["2", "2 ", "4", "5", "6"] }))).toEqual(["iki şık aynı"]);
    expect(questionAutoCheckIssues(body({ options: ["n", "N", "4", "5", "6"] }))).toEqual([]);
  });
});

describe("hasBrokenFormula", () => {
  it.each([
    "$x + 2",
    "\\{4\\}",
    "Hipotenüs \\sqrt{6^2 + 8^2} = 10\\text{ cm}$ olur",
    "$t\\tiny{uncel}$",
    "$4\\n\\text{kg}$",
    "0{,}25",
    "10^{-3}",
    "$\\frac{1}{2$",
  ])("bozuk: %s", (text) => expect(hasBrokenFormula(text)).toBe(true));
  it.each(["$\\frac{4}{3}$", "\\sqrt{10}", "2\\pi", "$1{,}5\\text{ g/cm}^3$", "B = {2, 5, a} kümesi", "x^2 + 1", "$\\{-1, 4\\}$"])(
    "düzgün: %s",
    (text) => expect(hasBrokenFormula(text)).toBe(false)
  );
});
