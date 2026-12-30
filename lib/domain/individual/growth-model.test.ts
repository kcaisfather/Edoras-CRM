import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/domain/institutions/rules";
import { GROWTH_MIN_SIGNUPS, runGrowthModel, type GrowthArm, type GrowthArmDay, type GrowthSignupDay } from "./growth-model";

const TODAY = "2027-03-01";
const CAP = 20_000;
const arm = (id: string, over: Partial<GrowthArm> = {}): GrowthArm => ({
  id,
  name: id,
  channel: "instagram",
  active: true,
  dailyBudgetKurus: 5_000,
  ...over,
});
/** `n` gün, dünden geriye eşit dağılım. */
const history = (armId: string, n: number, spendKurus: number, clicks: number, signups: number, activated: number) => ({
  days: Array.from({ length: n }, (_, i): GrowthArmDay => ({ armId, day: addDays(TODAY, -8 - i), spendKurus, clicks })),
  signups: Array.from({ length: n }, (_, i): GrowthSignupDay => ({ armId, day: addDays(TODAY, -8 - i), signups, activated })),
});
const merge = (...h: ReturnType<typeof history>[]) => ({ days: h.flatMap((x) => x.days), signups: h.flatMap((x) => x.signups) });
const run = (arms: GrowthArm[], data: ReturnType<typeof history>, studentCapKurus = CAP) =>
  runGrowthModel({ arms, ...data, today: TODAY, studentCapKurus });

describe("runGrowthModel", () => {
  it("veri yokken bekler, bütçeye dokunmaz, sayı uydurmaz", () => {
    const r = run([arm("a", { dailyBudgetKurus: 8_000 })], { days: [], signups: [] });
    expect(r).toMatchObject({ phase: "collecting", signupsSeen: 0, signupsNeeded: GROWTH_MIN_SIGNUPS });
    expect(r.arms[0]).toMatchObject({
      verdict: "wait",
      suggestedDailyKurus: 8_000,
      costPerClickKurus: null,
      costPerSignupKurus: null,
      probabilityBest: null,
    });
    expect(run([], { days: [], signups: [] }).arms).toEqual([]);
  });

  it("5 TL'nin katı olmayan bütçeyi değiştirmeden bırakır", () => {
    const r = run([arm("a", { dailyBudgetKurus: 8_200 }), arm("b", { dailyBudgetKurus: 4_990 })], { days: [], signups: [] });
    expect(r.arms.map((x) => [x.suggestedDailyKurus, x.verdict])).toEqual([[8_200, "wait"], [4_990, "wait"]]);
  });

  it("30.12 gerçek verisi: 22 tık, 1 kayıt → aralık çok geniş, karar yok", () => {
    const r = run([arm("hedef", { dailyBudgetKurus: 8_000 })], history("hedef", 1, 4_298, 22, 1, 1));
    const cost = r.arms[0].costPerSignupKurus!;
    expect(r.phase).toBe("collecting");
    expect(cost.high / cost.low).toBeGreaterThan(5);
    expect(r.arms[0].signupPerClick.mean).toBeLessThan(0.04);
  });

  it("aynı girdi aynı sonucu verir", () => {
    const data = merge(history("a", 10, 5_000, 20, 1, 1), history("b", 10, 5_000, 20, 0, 0));
    expect(run([arm("a"), arm("b")], data)).toEqual(run([arm("a"), arm("b")], data));
  });

  it("açık farkta parayı iyiye kaydırır; en çok %20, toplam artmaz", () => {
    const data = merge(history("iyi", 20, 5_000, 25, 3, 2), history("zayif", 20, 5_000, 25, 1, 1));
    const r = run([arm("iyi"), arm("zayif")], data);
    const [good, weak] = r.arms;
    expect(good.probabilityBest).toBeGreaterThan(0.8);
    expect(r.phase).toBe("optimizing");
    expect(good.verdict).toBe("raise");
    expect(good.suggestedDailyKurus).toBeLessThanOrEqual(6_000);
    expect(weak.suggestedDailyKurus).toBe(4_000);
    expect(good.suggestedDailyKurus + weak.suggestedDailyKurus).toBeLessThanOrEqual(10_000);
  });

  it("umutsuz reklamı kapatır ama 300 TL harcanmadan asla", () => {
    const good = history("iyi", 20, 5_000, 25, 3, 2);
    expect(run([arm("iyi"), arm("kotu")], merge(good, history("kotu", 20, 5_000, 25, 0, 0))).arms[1].verdict).toBe("stop");
    expect(run([arm("iyi"), arm("kotu")], merge(good, history("kotu", 5, 5_000, 25, 0, 0))).arms[1].verdict).not.toBe("stop");
  });

  it("günlük sınır aşılmaz, sınır sıfırsa öneri sıfır", () => {
    const arms = [arm("a", { dailyBudgetKurus: 15_000 }), arm("b", { dailyBudgetKurus: 9_900 })];
    const sum = (cap: number) => run(arms, { days: [], signups: [] }, cap).arms.reduce((s, x) => s + x.suggestedDailyKurus, 0);
    expect(sum(CAP)).toBeLessThanOrEqual(CAP);
    expect(sum(0)).toBe(0);
    expect(sum(-500)).toBe(0);
  });

  it("7 günü dolmamış kaydı başarısız saymaz; gelecek ve 120 günden eski satırı okumaz", () => {
    const base = history("a", 10, 5_000, 20, 2, 1);
    const fresh = { armId: "a", day: addDays(TODAY, -1), signups: 0, activated: 0 };
    const other = [addDays(TODAY, 1), addDays(TODAY, -121)].map((day) => ({ armId: "a", day, spendKurus: 1, clicks: 999 }));
    const a = run([arm("a"), arm("b")], base);
    expect(run([arm("a"), arm("b")], { days: [...base.days, ...other], signups: [...base.signups, fresh] })).toEqual(a);
  });

  it("kapalı reklam yarışmaz, bilinmeyen reklam satırı yok sayılır", () => {
    const r = run([arm("a"), arm("eski", { active: false })], merge(history("a", 5, 5_000, 20, 1, 1), history("x", 5, 5_000, 20, 9, 9)));
    expect(r.arms[1]).toMatchObject({ suggestedDailyKurus: 0, probabilityBest: null, verdict: "wait" });
    expect(r.signupsSeen).toBe(5);
  });
});

/** Doğrusunu bildiğimiz sahte pazar: haftada bir öneri uygulanır. */
function simulate(trueRates: number[], seed: number, weeks: number, follow: boolean) {
  let a = seed * 7919 + 13;
  const random = () => {
    a = (Math.imul(a, 1103515245) + 12345) >>> 0;
    return ((a >>> 8) & 0xffffff) / 0x1000000;
  };
  const binomial = (n: number, p: number) => Array.from({ length: n }).reduce<number>((s) => s + (random() < p ? 1 : 0), 0);
  let arms = trueRates.map((_, i) => arm(`r${i}`));
  const days: GrowthArmDay[] = [];
  const signups: GrowthSignupDay[] = [];
  const start = "2027-01-04";
  let activatedTotal = 0;
  let covered = 0;
  let measured = 0;
  const stops = new Set<string>();
  for (let day = 0; day < weeks * 7; day += 1) {
    const iso = addDays(start, day);
    arms.forEach((x, i) => {
      if (!x.active) return;
      const clicks = Math.round((x.dailyBudgetKurus / 200) * (0.6 + 0.8 * random())); // ≈2 TL/tık, günlük oynama
      const s = binomial(clicks, trueRates[i]);
      const act = binomial(s, 0.5);
      activatedTotal += act;
      days.push({ armId: x.id, day: iso, spendKurus: x.dailyBudgetKurus, clicks });
      signups.push({ armId: x.id, day: iso, signups: s, activated: act });
    });
    if (day % 7 !== 6) continue;
    const r = runGrowthModel({ arms, days, signups, today: addDays(iso, 1), studentCapKurus: CAP });
    r.arms.forEach((x, i) => {
      if (x.verdict === "stop") stops.add(x.id);
      if (!x.costPerSignupKurus) return;
      const truth = 200 / trueRates[i];
      measured += 1;
      if (truth >= x.costPerSignupKurus.low && truth <= x.costPerSignupKurus.high) covered += 1;
    });
    if (follow) arms = arms.map((x, i) => ({ ...x, dailyBudgetKurus: r.arms[i].suggestedDailyKurus, active: r.arms[i].suggestedDailyKurus > 0 }));
  }
  return { activatedTotal, stops, coverage: covered / measured, share: arms.map((x) => x.dailyBudgetKurus) };
}

describe("sahte pazarda sınama", () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);

  it("fark varken bütçenin çoğu 10 haftada iyi reklama gider", () => {
    const rates = [0.05, 0.02, 0.015];
    const runs = seeds.map((s) => simulate(rates, s, 10, true));
    const bestLeads = runs.filter((r) => r.share[0] === Math.max(...r.share) && r.share[0] > r.share[1]).length;
    const bestStopped = runs.filter((r) => r.stops.has("r0")).length;
    console.log("iyi reklam önde:", bestLeads, "/ 30, yanlışlıkla kapanan:", bestStopped);
    expect(bestLeads).toBeGreaterThanOrEqual(27);
    expect(bestStopped).toBeLessThanOrEqual(1);
  }, 30_000);

  it("reklamlar eşitken boşuna kapatmaz ve verdiği aralık tutar", () => {
    const runs = seeds.map((s) => simulate([0.03, 0.03, 0.03], s, 10, false));
    const wronglyStopped = runs.filter((r) => r.stops.size > 0).length;
    const coverage = runs.reduce((s, r) => s + r.coverage, 0) / runs.length;
    console.log("boşuna kapatılan deneme:", wronglyStopped, "/ 30, %90 aralığın tutma oranı:", coverage.toFixed(3));
    expect(wronglyStopped).toBeLessThanOrEqual(2);
    expect(coverage).toBeGreaterThan(0.85);
  }, 30_000);
});
