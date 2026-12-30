import { describe, expect, it } from "vitest";

import { withAutoCheck } from "@/lib/domain/ai-review/rules";
import { REPEAT_PATTERN_ISSUE, isRepeatPattern } from "./repeat-pattern";

describe("isRepeatPattern", () => {
  it("kalıbın bu kazanımdaki ilk sorusu tekrar değildir", () => {
    expect(isRepeatPattern({ twinCount: 0, targetCounts: [] })).toBe(false);
    expect(isRepeatPattern({ twinCount: 0, targetCounts: [12, 40] })).toBe(false);
  });

  it("ikizi olan soru, kazanımın ve konunun testi açıksa tekrardır", () => {
    expect(isRepeatPattern({ twinCount: 1, targetCounts: [3] })).toBe(true);
    expect(isRepeatPattern({ twinCount: 2, targetCounts: [3, 9] })).toBe(true);
  });

  it("kazanımın ya da konunun testi henüz açılmıyorsa ikizi olsa da alınır", () => {
    expect(isRepeatPattern({ twinCount: 1, targetCounts: [2] })).toBe(false);
    expect(isRepeatPattern({ twinCount: 1, targetCounts: [2, 9] })).toBe(false);
    expect(isRepeatPattern({ twinCount: 1, targetCounts: [9, 2] })).toBe(false);
  });

  it("tekrar soru ONAY almış olsa da insana kalır, nedeni yazar", () => {
    const item = withAutoCheck({ verdict: "ONAY" as const, reason: null }, [REPEAT_PATTERN_ISSUE]);
    expect(item).toEqual({ verdict: "BELIRSIZ", reason: `Otomatik kontrol: ${REPEAT_PATTERN_ISSUE}` });
  });
});
