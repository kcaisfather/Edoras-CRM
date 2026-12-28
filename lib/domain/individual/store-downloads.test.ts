import { describe, expect, it } from "vitest";
import { clampDownloadRange, downloadTotal, latestDownload, parseStoreDownloads } from "./store-downloads";

const report = {
  ios: "ok" as const,
  android: "unauthorized" as const,
  days: [
    { day: "2026-12-25", ios: 4, android: null },
    { day: "2026-12-26", ios: 0, android: null },
    { day: "2026-12-27", ios: null, android: null },
  ],
};

describe("mağaza indirmeleri", () => {
  it("açıklanmamış gün toplama ve son güne girmez; hiç sayı yoksa null", () => {
    expect(downloadTotal(report, "ios")).toBe(4);
    expect(latestDownload(report, "ios")).toEqual({ day: "2026-12-26", count: 0 });
    expect(downloadTotal(report, "android")).toBeNull();
    expect(latestDownload(report, "android")).toBeNull();
  });
  it("uzun aralık son 62 güne kısalır, kısa aralık değişmez", () => {
    expect(clampDownloadRange({ from: "2026-01-01", to: "2026-12-28" })).toEqual({ from: "2026-10-28", to: "2026-12-28" });
    expect(clampDownloadRange({ from: "2026-12-01", to: "2026-12-28" })).toEqual({ from: "2026-12-01", to: "2026-12-28" });
  });
  it("beklenmeyen yanıt null", () => {
    expect(parseStoreDownloads(report)).toEqual(report);
    expect(parseStoreDownloads({ days: [] })).toBeNull();
  });
});
