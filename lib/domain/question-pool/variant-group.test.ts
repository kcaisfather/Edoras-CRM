import { describe, expect, it } from "vitest";
import { variantGroupOf } from "./variant-group";

describe("variantGroupOf", () => {
  it("AIG kalıbı anahtar olur, LLM ve boş model null", () => {
    expect(variantGroupOf("AIG", "kok-denklem-iliskisi")).toBe("aig:kok-denklem-iliskisi");
    expect(variantGroupOf("LLM", "gemini-3.5-flash-lite")).toBeNull();
    expect(variantGroupOf("AIG", "  ")).toBeNull();
    expect(variantGroupOf("AIG", null)).toBeNull();
  });
});
