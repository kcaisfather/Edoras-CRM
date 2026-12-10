import { describe, expect, it } from "vitest";
import {
  isRecordsModeBlockedByMobile,
  privateLessonCountingSchema,
  resolvePrivateLessonCounting,
  serializePrivateLessonCounting,
} from "./private-lesson-counting";

describe("resolvePrivateLessonCounting", () => {
  it("satır yoksa varsayılan hours", () => {
    expect(resolvePrivateLessonCounting(null)).toEqual({ mode: "hours", isDefault: true, updatedBy: null, updatedAt: null });
    expect(resolvePrivateLessonCounting(undefined).mode).toBe("hours");
  });

  it("records satırını okur ve iz alanlarını taşır", () => {
    const state = resolvePrivateLessonCounting({
      value: { mode: "records", updated_by: "crm:Ayşe", updated_at: "2026-12-09T10:00:00.000Z" },
    });
    expect(state).toEqual({ mode: "records", isDefault: false, updatedBy: "crm:Ayşe", updatedAt: "2026-12-09T10:00:00.000Z" });
  });

  it("bozuk ya da bilinmeyen değer hours sayılır (haklar sessizce yarıya inmez)", () => {
    for (const value of ["records", true, 3, [], { mode: "RECORDS" }, { mode: "weekly" }, {}]) {
      expect(resolvePrivateLessonCounting({ value }).mode).toBe("hours");
    }
  });

  it("boş iz alanı null olur", () => {
    const state = resolvePrivateLessonCounting({ value: { mode: "hours", updated_by: "  ", updated_at: 5 } });
    expect(state.updatedBy).toBeNull();
    expect(state.updatedAt).toBeNull();
  });
});

describe("serializePrivateLessonCounting", () => {
  it("Edoras'ın okuduğu alan adlarını yazar ve geri okununca aynı moda döner", () => {
    const value = serializePrivateLessonCounting("records", { updatedBy: "crm:Ayşe", updatedAt: "2026-12-09T10:00:00.000Z" });
    expect(value).toEqual({ mode: "records", updated_by: "crm:Ayşe", updated_at: "2026-12-09T10:00:00.000Z" });
    expect(resolvePrivateLessonCounting({ value }).mode).toBe("records");
  });
});

describe("privateLessonCountingSchema", () => {
  it("yalnız iki modu kabul eder", () => {
    expect(privateLessonCountingSchema.safeParse({ mode: "hours" }).success).toBe(true);
    expect(privateLessonCountingSchema.safeParse({ mode: "records" }).success).toBe(true);
    expect(privateLessonCountingSchema.safeParse({ mode: "daily" }).success).toBe(false);
    expect(privateLessonCountingSchema.safeParse({}).success).toBe(false);
  });
});

describe("isRecordsModeBlockedByMobile (denetim 10.12 D2)", () => {
  it("iki platformda da latest_build ≥ 41 olmadan records açılamaz", () => {
    expect(isRecordsModeBlockedByMobile([{ platform: "android", latest_build: 39 }, { platform: "ios", latest_build: 40 }])).toBe(true);
    expect(isRecordsModeBlockedByMobile([{ platform: "android", latest_build: 41 }, { platform: "ios", latest_build: 40 }])).toBe(true);
    expect(isRecordsModeBlockedByMobile([{ platform: "android", latest_build: 41 }])).toBe(true);
    expect(isRecordsModeBlockedByMobile([{ platform: "android", latest_build: 41 }, { platform: "ios", latest_build: 42 }])).toBe(false);
  });
  it("şema beklenen modu isteğe bağlı alır", () => {
    expect(privateLessonCountingSchema.parse({ mode: "records", expectedMode: "hours" })).toEqual({ mode: "records", expectedMode: "hours" });
    expect(privateLessonCountingSchema.parse({ mode: "hours" })).toEqual({ mode: "hours" });
  });
});
