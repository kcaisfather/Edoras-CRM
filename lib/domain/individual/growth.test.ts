import { describe, expect, it } from "vitest";
import type { PersonEventRow } from "./daily-report";
import {
  buildAdRows,
  buildFunnel,
  buildGrowthPeople,
  buildModelInput,
  buildSourceRows,
  buildWeekRows,
  growthAdvice,
  isPaidSubscription,
  missingDayArms,
  normalizeGrowthTag,
  sourceKey,
  sourceResolver,
  stepRate,
  studentCapKurus,
  weekStart,
  type CoachSubscriptionRow,
  type GrowthArmRecord,
  type GrowthDayRecord,
  type GrowthPerson,
  type SignupOrigin,
} from "./growth";
import { runGrowthModel, type GrowthArmResult, type GrowthModelResult } from "./growth-model";

const TODAY = "2026-12-30";
const NOBODY = new Set<string>();
const ev = (user_id: string, event: string, day: string): PersonEventRow => ({ user_id, event, day, method: null });
const sub = (over: Partial<CoachSubscriptionRow> = {}): CoachSubscriptionRow => ({
  user_id: "a",
  platform: "ios",
  environment: "production",
  created_at: "2026-12-02T10:00:00Z",
  product_id: "edoras_ai_koc_aylik",
  status: "active",
  current_period_end: "2026-12-09T10:00:00Z",
  ...over,
});
const arm = (over: Partial<GrowthArmRecord> = {}): GrowthArmRecord => ({
  id: "ig",
  tag: "meta-ig-hedef-video",
  name: "Hedef videosu",
  channel: "instagram",
  audience: "student",
  active: true,
  dailyBudgetKurus: 8000,
  externalId: null,
  linkTags: [],
  startedOn: "2026-12-20",
  note: null,
  ...over,
});
const spend = (armId: string, day: string, over: Partial<GrowthDayRecord> = {}): GrowthDayRecord => ({
  armId,
  day,
  spendKurus: 8000,
  impressions: 1000,
  clicks: 25,
  ...over,
});
const origin = (over: Partial<SignupOrigin>): SignupOrigin => ({ installSource: null, tag: null, heardFrom: null, ...over });

function people(events: PersonEventRow[], over: Partial<Parameters<typeof buildGrowthPeople>[0]> = {}): GrowthPerson[] {
  return buildGrowthPeople({
    range: { from: "2026-12-01", to: TODAY },
    events,
    subscriptions: [],
    origins: new Map(),
    excluded: NOBODY,
    resolve: sourceResolver([], []),
    ...over,
  });
}

describe("huni pencereleri", () => {
  it("ilk deneme kayıt günü dahil 7 gün; sonraki deneme sayılmaz", () => {
    const signup = ev("a", "signup", "2026-12-01");
    expect(people([signup, ev("a", "self_exam_added", "2026-12-07")])[0].exam).toBe(true);
    expect(people([signup, ev("a", "exam_submitted", "2026-12-01")])[0].exam).toBe(true);
    expect(people([signup, ev("a", "self_exam_added", "2026-12-08")])[0].exam).toBe(false);
    expect(people([signup, ev("a", "exam_submitted", "2026-11-30")])[0].exam).toBe(false);
  });

  it("geri gelme yalnız 7.–13. günler", () => {
    const signup = ev("a", "signup", "2026-12-01");
    const back = (day: string) => people([signup, ev("a", "active_day", day)])[0].returned;
    expect([back("2026-12-07"), back("2026-12-08"), back("2026-12-14"), back("2026-12-15")]).toEqual([false, true, true, false]);
  });

  it("süresi dolmayan 'yapmadı' değil 'erken' sayılır; erken yapan oranın payına girmez", () => {
    const all = people([
      ev("eski", "signup", "2026-12-23"),
      ev("yeni", "signup", "2026-12-24"),
      ev("yeni2", "signup", "2026-12-29"),
      ev("yeni2", "self_exam_added", "2026-12-29"),
    ]);
    const f = buildFunnel(all, TODAY);
    expect(f.signups).toBe(3);
    // 23.12 kaydının 7 günü 29.12'de bitti; 24.12'ninki bugün bitiyor.
    expect(f.exam).toEqual({ done: 0, measurable: 1, early: 2, earlyDone: 1 });
    expect(f.returned).toEqual({ done: 0, measurable: 0, early: 3, earlyDone: 0 });
    expect(f.coach).toEqual({ done: 0, measurable: 0, early: 3, earlyDone: 0 });
    expect(f.paid).toEqual({ done: 0, measurable: 0, early: 0, earlyDone: 0 });
  });

  it("deneme hesabı ve aralık dışı kayıt girmez; kişi bir kez sayılır", () => {
    const list = people(
      [ev("a", "signup", "2026-12-05"), ev("a", "signup", "2026-12-06"), ev("t", "signup", "2026-12-05"), ev("b", "signup", "2026-11-30")],
      { excluded: new Set(["t"]) }
    );
    expect(list.map((p) => p.day)).toEqual(["2026-12-05"]);
  });

  it("sonuçta kullanıcı kimliği yoktur", () => {
    const list = people([ev("gizli-kimlik", "signup", "2026-12-05")]);
    expect(JSON.stringify([list, buildFunnel(list, TODAY), buildSourceRows(list, [], TODAY)])).not.toContain("gizli-kimlik");
  });
});

describe("AI Koç ve ödeme", () => {
  const signup = ev("a", "signup", "2026-12-01");
  const one = (...subscriptions: CoachSubscriptionRow[]) => people([signup], { subscriptions })[0];

  it("ödeme kuralı: ücretsiz hafta ödeme değil, 10 günü aşan dönem ve 3 aylık paket ödeme, iade ödeme değil", () => {
    expect(isPaidSubscription(sub())).toBe(false);
    expect(isPaidSubscription(sub({ current_period_end: "2026-12-12T10:00:00Z" }))).toBe(false);
    expect(isPaidSubscription(sub({ current_period_end: "2027-01-09T10:00:00Z" }))).toBe(true);
    expect(isPaidSubscription(sub({ product_id: "edoras_ai_koc_3ay", current_period_end: null }))).toBe(true);
    expect(isPaidSubscription(sub({ current_period_end: null }))).toBe(false);
    expect(isPaidSubscription(sub({ current_period_end: "2027-01-09T10:00:00Z", status: "refunded" }))).toBe(false);
    expect(isPaidSubscription(sub({ product_id: "edoras_ai_koc_3ay", status: "refunded" }))).toBe(false);
  });

  it("hediye, deneme ortamı ve kayıttan önceki satır başlangıç sayılmaz", () => {
    for (const s of [sub({ platform: "gift" }), sub({ environment: "sandbox" }), sub({ created_at: "2026-11-20T10:00:00Z" }), sub({ user_id: null })]) {
      expect(one(s).coachDay).toBeNull();
    }
    expect(one(sub({ platform: "web" })).coachDay).toBe("2026-12-02");
  });

  it("ödeme adımının tabanı başlayanlardır; süren ücretsiz hafta 'ödemedi' sayılmaz", () => {
    const funnel = (created_at: string) => buildFunnel([one(sub({ created_at }))], TODAY).paid;
    expect(funnel("2026-12-19T10:00:00Z")).toEqual({ done: 0, measurable: 1, early: 0, earlyDone: 0 });
    expect(funnel("2026-12-20T10:00:00Z")).toEqual({ done: 0, measurable: 0, early: 1, earlyDone: 0 });
    // Bitmiş eski dönemin yanında yeni ücretsiz hafta sürüyorsa sonuç yine belli değildir.
    const again = one(sub({ status: "expired" }), sub({ created_at: "2026-12-28T10:00:00Z", current_period_end: "2027-01-04T10:00:00Z" }));
    expect(buildFunnel([again], TODAY).paid).toMatchObject({ measurable: 0, early: 1 });
  });
});

describe("yüzde eşiği", () => {
  it("payda 30'un altındaysa yüzde yok", () => {
    expect(stepRate({ done: 20, measurable: 29, early: 50, earlyDone: 10 })).toBeNull();
    expect(stepRate({ done: 12, measurable: 30, early: 0, earlyDone: 0 })).toBe(0.4);
  });
});

describe("kaynak", () => {
  const arms = [arm(), arm({ id: "tt", tag: "tt-1", channel: "tiktok" }), arm({ id: "g", tag: null, channel: "google" })];
  const resolve = sourceResolver(arms, [spend("ig", "2026-12-20"), spend("g", "2026-12-20")]);
  const key = (o: Partial<SignupOrigin>, day = "2026-12-20") => sourceKey(resolve(origin(o), day));

  it("etiket kesindir ve yanıttan önce gelir; tanınmayan etiket de görünür", () => {
    expect(resolve(origin({ tag: "META-IG-hedef-video", heardFrom: "tiktok" }), "2026-12-20")).toMatchObject({ kind: "tag", armId: "ig" });
    expect(resolve(origin({ tag: "baska" }), "2026-12-20")).toMatchObject({ kind: "tag", tag: "baska", armId: null });
    expect(normalizeGrowthTag("yok")).toBeNull();
    expect(normalizeGrowthTag("a b")).toBeNull();
  });

  it("bağlantı etiketi de kesindir; aynı reklamın etiketleri tek satırda toplanır", () => {
    const google = arm({ id: "g", tag: null, channel: "google", linkTags: ["gads-a", "gads-b"] });
    const byTag = sourceResolver([google], []);
    expect(["gads-a", "gads-b"].map((tag) => sourceKey(byTag(origin({ tag }), "2026-12-20")))).toEqual(["tag:g", "tag:g"]);
  });

  it("aynı etiketli iki reklamdan o günlerde harcayan seçilir; eşitlikte yazılan etiket, sonra etiket sırası", () => {
    const old = arm({ id: "eski", tag: null, linkTags: ["yeni-etiket", "t"] });
    const copy = arm({ id: "kopya", tag: null, linkTags: ["t"] });
    const own = arm({ id: "sahip", tag: "t" });
    const armOf = (list: GrowthArmRecord[], days: GrowthDayRecord[], day: string) => sourceResolver(list, days)(origin({ tag: "t" }), day).armId;
    const days = [spend("eski", "2026-12-20"), spend("kopya", "2026-12-28")];
    expect([armOf([old, copy], days, "2026-12-20"), armOf([old, copy], days, "2026-12-29")]).toEqual(["eski", "kopya"]);
    const both = [spend("eski", "2026-12-20"), spend("kopya", "2026-12-20"), spend("sahip", "2026-12-20")];
    expect(armOf([old, copy], both, "2026-12-20")).toBe("kopya");
    expect(armOf([old, copy, own], both, "2026-12-20")).toBe("sahip");
    expect(armOf([old, copy], [], "2026-12-20")).toBe("kopya");
  });

  it("olası reklam: o kanalda kayıt günü ya da önceki 3 günde harcaması olan tek öğrenci reklamı", () => {
    expect(key({ heardFrom: "instagram" })).toBe("probable:ig");
    expect(key({ heardFrom: "instagram" }, "2026-12-23")).toBe("probable:ig");
    expect(key({ heardFrom: "instagram" }, "2026-12-24")).toBe("heard:instagram");
    expect(key({ heardFrom: "instagram" }, "2026-12-19")).toBe("heard:instagram");
    expect(key({ heardFrom: "tiktok" })).toBe("heard:tiktok");
    expect(key({ heardFrom: "search" })).toBe("probable:g");
  });

  it("aynı kanalda iki reklam harcadıysa ya da harcayan kurum reklamıysa bağlanmaz", () => {
    const two = [arm(), arm({ id: "ig2", tag: "ig2" })];
    const days = [spend("ig", "2026-12-20"), spend("ig2", "2026-12-20")];
    expect(sourceResolver(two, days)(origin({ heardFrom: "instagram" }), "2026-12-20").kind).toBe("heard");
    expect(sourceResolver(two, [days[0], spend("ig2", "2026-12-20", { spendKurus: 0 })])(origin({ heardFrom: "instagram" }), "2026-12-20").armId).toBe("ig");
    const school = [arm(), arm({ id: "okul", tag: "okul", audience: "institution" })];
    expect(sourceResolver(school, [spend("okul", "2026-12-20")])(origin({ heardFrom: "instagram" }), "2026-12-20").kind).toBe("heard");
    expect(sourceResolver(school, [days[0], spend("okul", "2026-12-20")])(origin({ heardFrom: "instagram" }), "2026-12-20").armId).toBe("ig");
  });

  it("mağaza, site ve bilinmeyen", () => {
    expect(key({ heardFrom: "friend_family", installSource: "google-play" })).toBe("heard:friend_family");
    expect(key({ installSource: "google-play" })).toBe("store:");
    expect(key({ heardFrom: "store" })).toBe("store:");
    expect(key({ installSource: "edorasapp.ai" })).toBe("site:");
    expect(key({ installSource: "other" })).toBe("unknown:");
    expect(sourceKey(resolve(undefined, "2026-12-20"))).toBe("unknown:");
  });

  it("satırlar çoktan aza, bilinmeyen en altta; toplam kayıt sayısını verir", () => {
    const events = ["a", "b", "c", "d"].map((id) => ev(id, "signup", "2026-12-20"));
    const list = people(events, { resolve, origins: new Map([["a", origin({ tag: "meta-ig-hedef-video" })]]) });
    const rows = buildSourceRows(list, arms, TODAY);
    expect(rows.map((r) => [r.key, r.armName, r.funnel.signups])).toEqual([
      ["tag:ig", "Hedef videosu", 1],
      ["unknown:", null, 3],
    ]);
  });
});

describe("haftalar", () => {
  it("hafta pazartesi başlar, en yeni üstte", () => {
    expect([weekStart("2026-12-28"), weekStart("2026-12-27"), weekStart("2027-01-01")]).toEqual(["2026-12-28", "2026-12-21", "2026-12-28"]);
    const rows = buildWeekRows(people([ev("a", "signup", "2026-12-27"), ev("b", "signup", "2026-12-28"), ev("c", "signup", "2026-12-29")]), TODAY);
    expect(rows.map((r) => [r.week, r.funnel.signups])).toEqual([["2026-12-28", 2], ["2026-12-21", 1]]);
  });
});

describe("model girdisi ve reklam tablosu", () => {
  const school = arm({ id: "okul", tag: "okul", audience: "institution", dailyBudgetKurus: 5000 });
  const arms = [arm(), school, arm({ id: "eski", tag: "eski", active: false })];
  const days = [spend("ig", "2026-12-20"), spend("ig", "2026-12-28"), spend("okul", "2026-12-28")];
  const list = people(
    [
      ev("a", "signup", "2026-12-20"),
      ev("a", "self_exam_added", "2026-12-21"),
      ev("b", "signup", "2026-12-20"),
      ev("c", "signup", "2026-12-21"),
      ev("d", "signup", "2026-12-20"),
    ],
    {
      resolve: sourceResolver(arms, days),
      origins: new Map([
        ["a", origin({ tag: "meta-ig-hedef-video" })],
        ["b", origin({ heardFrom: "instagram" })],
        ["c", origin({ tag: "okul" })],
      ]),
    }
  );

  it("yalnız öğrenci reklamları; kayıtlar reklam × gün toplanır; kurum bütçesi sınırdan düşer", () => {
    const input = buildModelInput({ arms, days, people: list, today: TODAY });
    expect(input.arms.map((a) => a.id)).toEqual(["ig", "eski"]);
    expect(input.days.map((d) => d.armId)).toEqual(["ig", "ig"]);
    expect(input.signups).toEqual([{ armId: "ig", day: "2026-12-20", signups: 2, activated: 1 }]);
    expect(input.studentCapKurus).toBe(20_000);
    expect(studentCapKurus([arm({ audience: "institution", dailyBudgetKurus: 30_000 })])).toBe(0);
    expect(studentCapKurus([arm({ audience: "institution", dailyBudgetKurus: 30_000, active: false })])).toBe(25_000);
  });

  it("reklam satırı: toplamlar, kesin / olası kayıt, kurum reklamında öneri yok, kapalı reklam altta", () => {
    const model = runGrowthModel(buildModelInput({ arms, days, people: list, today: TODAY }));
    const rows = buildAdRows({ arms, days, people: list, model });
    expect(rows.map((r) => r.arm.id)).toEqual(["ig", "okul", "eski"]);
    expect(rows[0]).toMatchObject({ spendKurus: 16_000, clicks: 50, impressions: 2000, lastDay: "2026-12-28", exactSignups: 1, probableSignups: 1 });
    expect(rows[1]).toMatchObject({ result: null, exactSignups: 1 });
    expect(rows[2]).toMatchObject({ lastDay: null, spendKurus: 0 });
    expect(missingDayArms(rows, TODAY).map((r) => r.arm.id)).toEqual(["ig"]);
    expect(missingDayArms(rows, "2026-12-29")).toEqual([]);
    // Reklam hesabından okunan kayıtta eksik günü kullanıcı girmez.
    expect(missingDayArms(rows.map((r) => ({ ...r, arm: { ...r.arm, externalId: "meta:1" } })), TODAY)).toEqual([]);
  });
});

describe("öneri cümlesi", () => {
  const a = arm({ id: "a", dailyBudgetKurus: 8000 });
  const b = arm({ id: "b", tag: "b", dailyBudgetKurus: 8000 });
  const res = (id: string, over: Partial<GrowthArmResult> = {}): GrowthArmResult => ({
    id,
    spendKurus: 0,
    clicks: 0,
    signups: 0,
    activated: 0,
    costPerClickKurus: null,
    signupPerClick: { mean: 0, low: 0, high: 0 },
    costPerSignupKurus: null,
    probabilityBest: 0.5,
    suggestedDailyKurus: 8000,
    verdict: "keep",
    ...over,
  });
  const model = (over: Partial<GrowthModelResult>): GrowthModelResult => ({ phase: "learning", signupsSeen: 40, signupsNeeded: 0, arms: [res("a"), res("b")], ...over });

  it("reklam yok, sınır aşımı, az veri, tek reklam", () => {
    expect(growthAdvice(model({ arms: [] }), [arm({ active: false }), arm({ audience: "institution" })])).toEqual({ kind: "noAds" });
    expect(growthAdvice(model({}), [a, arm({ id: "b", dailyBudgetKurus: 20_000 })])).toEqual({ kind: "overCap", totalKurus: 28_000, capKurus: 25_000 });
    expect(growthAdvice(model({ phase: "collecting", signupsSeen: 12, signupsNeeded: 18 }), [a, b])).toEqual({ kind: "collect", seen: 12, needed: 18 });
    expect(growthAdvice(model({ arms: [res("a", { probabilityBest: null })] }), [a])).toEqual({ kind: "single" });
  });

  it("kapat her şeyden, artır azalttan önce; 5 TL'den küçük fark öneri değildir", () => {
    const raise = res("a", { suggestedDailyKurus: 9500, verdict: "raise", probabilityBest: 0.85 });
    const lower = res("b", { suggestedDailyKurus: 6500, verdict: "lower", probabilityBest: 0.15 });
    expect(growthAdvice(model({ phase: "optimizing", arms: [raise, lower] }), [a, b])).toEqual({
      kind: "change", verdict: "raise", armId: "a", fromKurus: 8000, toKurus: 9500, probabilityBest: 0.85, clear: true,
    });
    expect(growthAdvice(model({ phase: "collecting", arms: [raise, res("b", { verdict: "stop", suggestedDailyKurus: 0 })] }), [a, b])).toMatchObject({
      kind: "change", verdict: "stop", armId: "b", toKurus: 0,
    });
    expect(growthAdvice(model({ arms: [res("a", { suggestedDailyKurus: 7750, verdict: "lower", probabilityBest: 0.6 }), res("b", { probabilityBest: 0.4 })] }), [a, b])).toEqual({
      kind: "keep", armId: "a", probabilityBest: 0.6,
    });
  });
});
