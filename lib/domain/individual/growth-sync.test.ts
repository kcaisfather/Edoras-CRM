import { describe, expect, it } from "vitest";
import type { GrowthArmRecord, GrowthDayRecord } from "./growth";
import { adSyncRange, needsManualDays, parseAdStats, planAdSync, summarizeAdSync, type AdStats, type AdSyncState } from "./growth-sync";

const RANGE = { from: "2026-12-28", to: "2026-12-31" };
type Ad = AdStats["ads"][number];
const day = (d: string, spendKurus = 8000): Ad["days"][number] => ({ day: d, spendKurus, impressions: 1000, clicks: 20 });
const ad = (over: Partial<Ad> = {}): Ad => ({
  id: "meta:1",
  network: "meta",
  name: "9 Video",
  campaign: "B2C öğrenci",
  active: true,
  dailyBudgetKurus: 8000,
  tags: ["video"],
  days: [day("2026-12-30")],
  ...over,
});
const google = (over: Partial<Ad> = {}): Ad =>
  ad({ id: "google:7", network: "google", name: "KURUM araması", campaign: "KURUM araması", tags: ["gads-b", "gads-a"], ...over });
const arm = (over: Partial<GrowthArmRecord> = {}): GrowthArmRecord => ({
  id: "ig",
  tag: "video",
  externalId: null,
  linkTags: [],
  name: "Elle yazılan ad",
  channel: "instagram",
  audience: "student",
  active: true,
  dailyBudgetKurus: 8000,
  startedOn: "2026-12-29",
  note: "not",
  ...over,
});
const linked = (over: Partial<GrowthArmRecord> = {}) => arm({ externalId: "meta:1", linkTags: ["video"], ...over });
const stats = (ads: Ad[], over: Partial<AdStats> = {}): AdStats => ({ meta: "ok", google: "ok", ads, ...over });
const plan = (s: AdStats, arms: GrowthArmRecord[] = [], days: GrowthDayRecord[] = []) => planAdSync({ stats: s, arms, days, range: RANGE });
/** Planı uygulanmış say: hangi reklam hangi kayda bağlandı. */
const links = (s: AdStats, arms: GrowthArmRecord[]) =>
  Object.fromEntries(plan(s, arms).update.flatMap((u) => (u.patch.externalId ? [[u.id, u.patch.externalId]] : [])));

describe("panel yanıtı", () => {
  it("sözleşmedeki yanıt okunur; bilinmeyen durum, bozuk gün, ağa uymayan kimlik ve eksik alan reddedilir", () => {
    const body = stats([ad(), google({ dailyBudgetKurus: null, tags: [], days: [] })]);
    expect(parseAdStats(JSON.parse(JSON.stringify(body)))).toEqual(body);
    for (const bad of [
      { ...body, meta: "??" },
      { ...body, ads: [{ ...ad(), id: "google:1" }] },
      { ...body, ads: [ad({ days: [day("2026-02-31")] })] },
      { ...body, ads: [ad({ days: [day("2026-12-30", 80.5)] })] },
      { meta: "ok", google: "ok" },
      null,
    ]) {
      expect(parseAdStats(bad)).toBeNull();
    }
  });

  it("aralık son 28 gün, 28.12.2026'dan önceye gitmez", () => {
    expect(adSyncRange("2026-12-31")).toEqual({ from: "2026-12-28", to: "2026-12-31" });
    expect(adSyncRange("2027-02-10")).toEqual({ from: "2027-01-14", to: "2027-02-10" });
  });
});

describe("eşleme", () => {
  it("bağlı kayıt kimlikle bulunur; yeni reklam açılır", () => {
    const p = plan(stats([ad(), ad({ id: "meta:2", tags: [], name: " Yeni ", campaign: "Kurumsal tanıtım", dailyBudgetKurus: null })]), [linked()]);
    expect(p.update).toEqual([]);
    expect(p.create).toEqual([
      { externalId: "meta:2", name: "Yeni", channel: "instagram", audience: "institution", active: true, dailyBudgetKurus: 0, startedOn: "2026-12-30", linkTags: [] },
    ]);
  });

  it("elle yazılmış etiketle bağlanır; ad, kitle, not ve etiket yazılmaz", () => {
    const p = plan(stats([ad({ campaign: "kurum", dailyBudgetKurus: 9000, active: false, tags: ["Video", "yok", "b"] })]), [arm()]);
    expect(p.create).toEqual([]);
    expect(p.update).toEqual([{ id: "ig", patch: { externalId: "meta:1", active: false, dailyBudgetKurus: 9000, linkTags: ["b", "video"] } }]);
  });

  it("aynı etiketli iki reklamdan yalnız biri bağlanır: yayındaki, sonra çok harcayan, sonra kimlik; liste sırası sonucu değiştirmez", () => {
    const off = ad({ id: "meta:1", active: false, days: [day("2026-12-30", 90_000)] });
    const small = ad({ id: "meta:2" });
    const big = ad({ id: "meta:3", days: [day("2026-12-30", 9000)] });
    const twin = ad({ id: "meta:4", days: [day("2026-12-30", 9000)] });
    for (const ads of [[off, small, big, twin], [twin, big, small, off]]) {
      const p = plan(stats(ads), [arm()]);
      expect(p.update.map((u) => u.patch.externalId)).toEqual(["meta:3"]);
      expect(p.create.map((c) => c.externalId).sort()).toEqual(["meta:1", "meta:2", "meta:4"]);
    }
  });

  it("etiketi taşıyan kayıt zaten bağlıysa kopya reklam ayrı kayıt olur", () => {
    const p = plan(stats([ad(), ad({ id: "meta:2" })]), [linked()]);
    expect(p.update).toEqual([]);
    expect(p.create.map((c) => c.externalId)).toEqual(["meta:2"]);
  });

  it("etiketsiz kurum kaydı aynı kanal ve kitledeki tek kayıtsa bağlanır", () => {
    const manual = arm({ id: "g", tag: null, channel: "google", audience: "institution" });
    expect(links(stats([google()]), [manual])).toEqual({ g: "google:7" });
    expect(links(stats([google()]), [manual, { ...manual, id: "g2" }])).toEqual({});
    expect(links(stats([google({ campaign: "Öğrenci" })]), [manual])).toEqual({});
    expect(links(stats([google()]), [{ ...manual, active: false }])).toEqual({});
  });

  it("iki tarafın etiketi tutmuyorsa bağlanmaz; reklamın etiketi okunamadıysa tek kayda bağlanır", () => {
    expect(links(stats([ad({ tags: ["baska"] })]), [arm()])).toEqual({});
    expect(links(stats([ad({ tags: [] })]), [arm()])).toEqual({ ig: "meta:1" });
  });

  it("okunamayan bağlantı etiketi silmez, eski etiket sona kalır", () => {
    expect(plan(stats([ad({ tags: [] })]), [linked()]).update).toEqual([]);
    expect(plan(stats([ad({ tags: ["yeni"] })]), [linked()]).update).toEqual([{ id: "ig", patch: { linkTags: ["yeni", "video"] } }]);
  });

  it("uzun ad karakter bölünmeden kesilir", () => {
    const [created] = plan(stats([ad({ name: "🎬".repeat(130) })])).create;
    expect(created.name).toBe("🎬".repeat(120));
  });
});

describe("kapanan ve okunamayan", () => {
  const g = linked({ id: "g", externalId: "google:7", tag: null, channel: "google" });

  it("okunan ağın listesinde olmayan bağlı reklam kapanır; elle eklenen ve zaten kapalı olan değişmez", () => {
    const manual = arm({ id: "elle", tag: "baska" });
    expect(plan(stats([]), [linked(), manual, linked({ id: "kapali", externalId: "meta:9", active: false })]).update).toEqual([
      { id: "ig", patch: { active: false } },
    ]);
  });

  it("okunamayan ağın kaydına dokunulmaz, listede görünse bile", () => {
    for (const state of ["not_configured", "unauthorized", "unavailable"] as const) {
      expect(plan(stats([], { meta: state }), [linked(), g]).update, state).toEqual([{ id: "g", patch: { active: false } }]);
      expect(plan(stats([ad({ active: false })], { meta: state, google: state }), [linked(), g])).toEqual({ create: [], update: [], days: [] });
    }
  });
});

describe("günler", () => {
  const rec = (d: string, spendKurus: number): GrowthDayRecord => ({ armId: "ig", day: d, spendKurus, impressions: 1000, clicks: 20 });
  const written = (p: ReturnType<typeof plan>) => p.days.map((d) => [d.day, d.spendKurus]).sort();

  it("ilk günden düne kadar gösterimsiz gün 0'dır; bugün ve ilk günden öncesi yazılmaz", () => {
    expect(written(plan(stats([ad({ days: [day("2026-12-29")] })])))).toEqual([["2026-12-29", 8000], ["2026-12-30", 0]]);
    expect(written(plan(stats([ad({ days: [] })])))).toEqual([]);
    expect(written(plan(stats([ad({ days: [day("2026-12-31")] })]), [linked({ startedOn: "2026-12-01" })]))).toEqual([
      ["2026-12-28", 0], ["2026-12-29", 0], ["2026-12-30", 0], ["2026-12-31", 8000],
    ]);
  });

  it("aralık dışındaki gün atılır, aynı gün bir kez yazılır", () => {
    const days = [day("2026-12-27"), day("2026-12-30", 1), day("2026-12-30", 2), day("2027-01-01")];
    expect(written(plan(stats([ad({ days })])))).toEqual([["2026-12-30", 2]]);
  });

  it("düzelen sayı yazılır; kayıtlı sayı eksik gün yüzünden 0'a çevrilmez", () => {
    const p = plan(stats([ad({ days: [day("2026-12-30", 8100)] })]), [linked()], [rec("2026-12-29", 2868), rec("2026-12-30", 8000)]);
    expect(written(p)).toEqual([["2026-12-30", 8100]]);
  });

  it("aynı veriyle ikinci tur hiçbir şey yazmaz", () => {
    const s = stats([ad(), google()]);
    const first = plan(s);
    const arms = first.create.map((c, i) => arm({ ...c, id: `k${i}`, tag: null, note: null }));
    const ids = new Map(arms.map((a) => [a.externalId, a.id]));
    const days = first.days.map(({ externalId, ...d }) => ({ ...d, armId: ids.get(externalId) as string }));
    expect(plan(s, arms, days)).toEqual({ create: [], update: [], days: [] });
  });
});

describe("tazelik", () => {
  const NOW = Date.parse("2026-12-31T12:00:00Z");
  const state = (over: Partial<AdSyncState>): AdSyncState => ({ network: "meta", state: "ok", checkedAt: "2026-12-31T11:00:00Z", okAt: "2026-12-31T11:00:00Z", ...over });

  it("sorunsuz ağların en eski okuması; aksayan ve bir gündür okunmayan ağ uyarıdır", () => {
    const g = state({ network: "google", okAt: "2026-12-31T10:00:00+00:00" });
    expect(summarizeAdSync([state({}), g], NOW)).toEqual({ readAt: "2026-12-31T10:00:00+00:00", issues: [] });
    expect(summarizeAdSync([state({}), { ...g, state: "unauthorized", okAt: null }], NOW)).toEqual({
      readAt: "2026-12-31T11:00:00Z",
      issues: [{ network: "google", kind: "unauthorized", okAt: null }],
    });
    expect(summarizeAdSync([state({ okAt: "2026-12-30T11:00:00Z" })], NOW)).toMatchObject({ readAt: null, issues: [{ kind: "stale" }] });
    expect(summarizeAdSync([], NOW)).toEqual({ readAt: null, issues: [] });
  });

  it("günü kullanıcı yalnız elle eklenen ya da ağı okunamayan reklama girer", () => {
    const good = { readAt: null, issues: [] };
    const metaDown = { readAt: null, issues: [{ network: "meta" as const, kind: "unavailable" as const, okAt: null }] };
    expect([needsManualDays(arm(), good), needsManualDays(linked(), good), needsManualDays(linked(), metaDown), needsManualDays(linked(), null)]).toEqual([
      true, false, true, true,
    ]);
  });
});
