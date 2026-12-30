/** Reklam sayılarını okuyan iş: veritabanı ve panel taklit edilir; kurallar growth-sync.test.ts'te. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/server";
import type { GrowthArmRecord } from "@/lib/domain/individual/growth";
import { todayIso } from "@/lib/domain/institutions/rules";

type Write = { table: string; op: string; rows: unknown; id?: string };
const mocks = vi.hoisted(() => ({
  writes: [] as { table: string; op: string; rows: unknown; id?: string }[],
  failTable: null as string | null,
  listGrowthArms: vi.fn(),
  listGrowthDays: vi.fn(),
  requestPanelAdStats: vi.fn(),
  recordSystemAudit: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
  getSupabaseAdminClient: () => ({
    from: (table: string) => {
      const done = (w: Write) => {
        if (mocks.failTable === table) return Promise.resolve({ error: { code: "08006" } });
        mocks.writes.push(w);
        return Promise.resolve({ error: null });
      };
      return {
        upsert: (rows: unknown) => done({ table, op: "upsert", rows }),
        update: (rows: unknown) => ({ eq: (_: string, id: string) => done({ table, op: "update", rows, id }) }),
      };
    },
  }),
}));
vi.mock("./audit", () => ({ recordSystemAudit: mocks.recordSystemAudit }));
vi.mock("./individual-panel", () => ({ requestPanelAdStats: mocks.requestPanelAdStats }));
vi.mock("./individual-growth", () => ({
  isNotInstalled: (err: unknown) => err instanceof HttpError && err.code === "CONFIG_MISSING",
  listGrowthArms: mocks.listGrowthArms,
  listGrowthDays: mocks.listGrowthDays,
}));

import { syncGrowthAdsQuietly } from "./individual-growth-sync";

const today = todayIso();
const arm = (over: Partial<GrowthArmRecord>): GrowthArmRecord => ({
  id: "ig", tag: "video", externalId: "meta:1", linkTags: ["video"], name: "V", channel: "instagram", audience: "student",
  active: true, dailyBudgetKurus: 8000, startedOn: today, note: null, ...over,
});
const newAd = { id: "google:7", network: "google", name: "Arama", campaign: "Arama", active: true, dailyBudgetKurus: 5000, tags: [], days: [{ day: today, spendKurus: 100, impressions: 5, clicks: 1 }] };
const tables = () => mocks.writes.map((w) => `${w.op} ${w.table}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.writes.length = 0;
  mocks.failTable = null;
  mocks.listGrowthArms.mockResolvedValue({ arms: [arm({})], autoReady: true });
  mocks.listGrowthDays.mockResolvedValue([]);
});

describe("syncGrowthAdsQuietly", () => {
  it("migration uygulanmadıysa panele gidilmez, hiçbir şey yazılmaz", async () => {
    mocks.listGrowthArms.mockResolvedValue({ arms: [], autoReady: false });
    await syncGrowthAdsQuietly();
    mocks.listGrowthArms.mockRejectedValue(new HttpError(503, "CONFIG_MISSING"));
    await syncGrowthAdsQuietly();
    expect(mocks.requestPanelAdStats).not.toHaveBeenCalled();
    expect(mocks.writes).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("yeni reklamın günleri açılan kaydın kimliğiyle yazılır; tek işlem kaydı ve ağ durumu", async () => {
    mocks.requestPanelAdStats.mockResolvedValue({ meta: "unauthorized", google: "ok", ads: [newAd] });
    mocks.listGrowthArms
      .mockResolvedValueOnce({ arms: [arm({})], autoReady: true })
      .mockResolvedValueOnce({ arms: [arm({}), arm({ id: "yeni", externalId: "google:7" })], autoReady: true });
    await syncGrowthAdsQuietly();
    expect(tables()).toEqual(["upsert crm_growth_arms", "upsert crm_growth_arm_days", "upsert crm_growth_sync", "upsert crm_growth_sync"]);
    expect(mocks.writes[1].rows).toEqual([{ arm_id: "yeni", day: today, spend_kurus: 100, impressions: 5, clicks: 1, updated_by: null }]);
    expect(mocks.writes[2].rows).toEqual([{ network: "google", state: "ok", checked_at: expect.any(String), ok_at: expect.any(String) }]);
    expect(mocks.writes[3].rows).toEqual([{ network: "meta", state: "unauthorized", checked_at: expect.any(String) }]);
    expect(mocks.recordSystemAudit).toHaveBeenCalledTimes(1);
    expect(mocks.recordSystemAudit.mock.calls[0][0].details).toEqual({ created: 1, linked: 0, updated: 0 });
  });

  it("panel yanıt vermezse yalnız ağ durumu yazılır, işlem kaydı yok", async () => {
    mocks.requestPanelAdStats.mockRejectedValue(new HttpError(502, "INDIVIDUAL_SERVER_UNREACHABLE"));
    await syncGrowthAdsQuietly();
    expect(tables()).toEqual(["upsert crm_growth_sync"]);
    expect(mocks.writes[0].rows).toMatchObject([{ network: "meta", state: "unavailable" }, { network: "google", state: "unavailable" }]);
    expect(mocks.recordSystemAudit).not.toHaveBeenCalled();
  });

  it("kayıt yarıda kalırsa hata fırlatmaz ve 'okundu' yazmaz", async () => {
    mocks.requestPanelAdStats.mockResolvedValue({ meta: "ok", google: "ok", ads: [] });
    mocks.failTable = "crm_growth_arms";
    await expect(syncGrowthAdsQuietly()).resolves.toBeUndefined();
    expect(mocks.writes).toEqual([]);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
