/**
 * Büyüme modeli (30.12): öğrenci reklamlarının bütçe önerisi. Saf hesap; veri lib/domain/individual/growth.ts'ten gelir.
 *
 * Reklam başına üç oran öğrenilir: 1 TL'ye tıklama, tıklama başına kayıt, kayıt başına ilk 7 günde deneme girme. Az verili
 * reklam bütün reklamların ortalamasına çekilir (2 tıkta 1 kayıt "%50" sayılmaz), eski günün ağırlığı 30 günde yarıya iner.
 * Oranların belirsizliği rastgele örneklerle sonuca taşınır; "en iyi olma olasılığı" bu örneklerin payıdır.
 *
 * Model YALNIZ önerir: reklam hesabına yazmaz, toplam bütçeyi artırmaz, bir seferde %20'den fazla oynatmaz.
 * Kişi bazında puan ya da tahmin YOKTUR (kitlenin bir kısmı 18 yaş altı); girdiler reklam × gün toplamlarıdır.
 * Aynı girdi aynı sonucu verir (tohum güne bağlı).
 */
import { addDays, daysBetween } from "@/lib/domain/institutions/rules";

export interface GrowthArm {
  id: string;
  name: string;
  channel: string;
  active: boolean;
  dailyBudgetKurus: number;
}

export interface GrowthArmDay {
  armId: string;
  day: string;
  spendKurus: number;
  clicks: number;
}

/** Kayıt gününe yazılmış huni sonucu: o gün kaydolanlardan kaçı ilk 7 günde deneme girdi. */
export interface GrowthSignupDay {
  armId: string;
  day: string;
  signups: number;
  activated: number;
}

/** `mean` = orta değer (oranlarda ortalama, maliyette ortanca); [low, high] %90 aralık. */
export interface Interval {
  mean: number;
  low: number;
  high: number;
}

export type GrowthPhase = "collecting" | "learning" | "optimizing";
export type GrowthVerdict = "wait" | "keep" | "raise" | "lower" | "stop";

export interface GrowthArmResult {
  id: string;
  spendKurus: number;
  clicks: number;
  signups: number;
  activated: number;
  costPerClickKurus: Interval | null;
  signupPerClick: Interval;
  costPerSignupKurus: Interval | null;
  /** Kapalı reklamda ve karşılaştıracak ikinci reklam yokken null. */
  probabilityBest: number | null;
  suggestedDailyKurus: number;
  verdict: GrowthVerdict;
}

export interface GrowthModelResult {
  phase: GrowthPhase;
  signupsSeen: number;
  signupsNeeded: number;
  arms: GrowthArmResult[];
}

export interface GrowthModelInput {
  arms: readonly GrowthArm[];
  days: readonly GrowthArmDay[];
  signups: readonly GrowthSignupDay[];
  today: string;
  /** Öğrenci reklamlarına kalan günlük üst sınır (toplam sınır − kurum reklamları). */
  studentCapKurus: number;
}

/** Bu kadar kayıt görülmeden bütçe kaydırılmaz. */
export const GROWTH_MIN_SIGNUPS = 30;
/** Bu harcamadan önce hiçbir reklama "kapat" denmez (30.000 kuruş = 300 TL). */
export const GROWTH_MIN_STOP_SPEND_KURUS = 30_000;
const WINDOW_DAYS = 120;
const HALF_LIFE_DAYS = 30;
const ACTIVATION_DAYS = 7;
const DRAWS = 2000;
const MAX_CHANGE = 0.2;
const EXPLORE_SHARE = 0.2;
const ROUND_KURUS = 500;
/** En iyinin yarısına ulaşma olasılığı bunun altındaysa kapatılır. */
const STOP_PROBABILITY = 0.02;
const CLEAR_WINNER = 0.8;

// Başlangıç bilgisi: 24–30.12 reklamlarımız (tık ≈ 3 TL) + temkinli kayıt oranı (%2). Veri geldikçe etkisi silinir.
const PRIOR_CLICKS_PER_TL = 1 / 3;
const PRIOR_SPEND_TL = 30;
const PRIOR_SIGNUP_RATE = 0.02;
const PRIOR_CLICKS = 50;
const PRIOR_ACTIVATION = 0.5;
const PRIOR_SIGNUPS = 4;
/** Reklamın kendi verisi bu büyüklüğe gelene dek ortalamaya yakın durur. */
const POOL_CLICKS = 100;
const POOL_SIGNUPS = 10;
/** Günlük tık sayısı düz rastlantıdan oynaktır (açık artırma); kanıt bu kadar zayıf sayılır. */
const CLICK_NOISE = 3;

type Random = () => number;

function seeded(text: string): Random {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normal = (r: Random): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Gamma(şekil, 1), Marsaglia–Tsang. */
function gamma(shape: number, r: Random): number {
  if (shape < 1) return gamma(shape + 1, r) * Math.pow(1 - r(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(r);
    const v = (1 + c * x) ** 3;
    if (v > 0 && Math.log(1 - r()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

function beta(a: number, b: number, r: Random): number {
  const x = gamma(a, r);
  return x / (x + gamma(b, r));
}

function interval(sorted: Float64Array, middle: number): Interval {
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { mean: middle, low: at(0.05), high: at(0.95) };
}

interface Evidence {
  spendTl: number;
  clicks: number;
  signups: number;
  matureSignups: number;
  activated: number;
}

const emptyEvidence = (): Evidence => ({ spendTl: 0, clicks: 0, signups: 0, matureSignups: 0, activated: 0 });

/** Toplam sınıra sığdırır ve 5 TL'ye AŞAĞI yuvarlar (sınır yuvarlamayla aşılmaz); değişmeyen bütçe yuvarlanmaz. */
function fitCap(budgets: number[], current: number[], cap: number): number[] {
  const total = budgets.reduce((s, b) => s + b, 0);
  const scale = total > cap ? Math.max(0, cap) / total : 1;
  return budgets.map((b, k) => (scale === 1 && b === current[k] ? b : Math.floor((b * scale) / ROUND_KURUS) * ROUND_KURUS));
}

export function runGrowthModel(input: GrowthModelInput): GrowthModelResult {
  const { arms, today } = input;
  const raw = new Map(arms.map((a) => [a.id, { spendKurus: 0, clicks: 0, signups: 0, activated: 0 }]));
  const seen = new Map(arms.map((a) => [a.id, emptyEvidence()]));
  const weightOf = (day: string): number | null => {
    const age = daysBetween(day, today);
    return age < 0 || age > WINDOW_DAYS ? null : 0.5 ** (age / HALF_LIFE_DAYS);
  };
  for (const d of input.days) {
    const w = weightOf(d.day);
    const e = seen.get(d.armId);
    const t = raw.get(d.armId);
    if (w === null || !e || !t) continue;
    t.spendKurus += d.spendKurus;
    t.clicks += d.clicks;
    e.spendTl += (w * d.spendKurus) / 100;
    e.clicks += w * d.clicks;
  }
  const lastMature = addDays(today, -ACTIVATION_DAYS);
  for (const s of input.signups) {
    const w = weightOf(s.day);
    const e = seen.get(s.armId);
    const t = raw.get(s.armId);
    if (w === null || !e || !t) continue;
    t.signups += s.signups;
    t.activated += s.activated;
    e.signups += w * s.signups;
    // 7 günü dolmamış kayıt "denemesini girmedi" sayılmaz.
    if (s.day <= lastMature) {
      e.matureSignups += w * s.signups;
      e.activated += w * s.activated;
    }
  }

  const all = [...seen.values()].reduce((sum, e) => {
    for (const k of Object.keys(sum) as (keyof Evidence)[]) sum[k] += e[k];
    return sum;
  }, emptyEvidence());
  const poolClicksPerTl = (PRIOR_CLICKS_PER_TL * PRIOR_SPEND_TL + all.clicks) / (PRIOR_SPEND_TL + all.spendTl);
  const poolSignup = (PRIOR_SIGNUP_RATE * PRIOR_CLICKS + all.signups) / (PRIOR_CLICKS + Math.max(all.clicks, all.signups));
  const poolActivation = (PRIOR_ACTIVATION * PRIOR_SIGNUPS + all.activated) / (PRIOR_SIGNUPS + all.matureSignups);

  const random = seeded(today + arms.map((a) => a.id).join());
  const draws = arms.map((a) => {
    const e = seen.get(a.id)!;
    const clicksShape = (poolClicksPerTl * PRIOR_SPEND_TL + e.clicks) / CLICK_NOISE;
    const clicksRate = (PRIOR_SPEND_TL + e.spendTl) / CLICK_NOISE;
    const signupA = poolSignup * POOL_CLICKS + e.signups;
    const signupB = (1 - poolSignup) * POOL_CLICKS + Math.max(0, e.clicks - e.signups);
    const actA = poolActivation * POOL_SIGNUPS + e.activated;
    const actB = (1 - poolActivation) * POOL_SIGNUPS + e.matureSignups - e.activated;
    const costPerClick = new Float64Array(DRAWS);
    const signupRate = new Float64Array(DRAWS);
    const costPerSignup = new Float64Array(DRAWS);
    const value = new Float64Array(DRAWS);
    for (let i = 0; i < DRAWS; i += 1) {
      const perTl = gamma(clicksShape, random) / clicksRate;
      const rate = beta(signupA, signupB, random);
      costPerClick[i] = 100 / perTl;
      signupRate[i] = rate;
      costPerSignup[i] = 100 / (perTl * rate);
      value[i] = perTl * rate * beta(actA, actB, random);
    }
    return { costPerClick, signupRate, costPerSignup, value, signupMean: signupA / (signupA + signupB) };
  });

  const active = arms.flatMap((a, i) => (a.active ? [i] : []));
  const wins = new Array<number>(arms.length).fill(0);
  const halfOfBest = new Array<number>(arms.length).fill(0);
  for (let i = 0; i < DRAWS; i += 1) {
    let best = -1;
    for (const j of active) if (best < 0 || draws[j].value[i] > draws[best].value[i]) best = j;
    if (best < 0) break;
    wins[best] += 1;
    for (const j of active) if (draws[j].value[i] >= draws[best].value[i] / 2) halfOfBest[j] += 1;
  }

  const signupsSeen = [...raw.values()].reduce((s, t) => s + t.signups, 0);
  const comparable = active.length > 1;
  const topShare = comparable ? Math.max(...active.map((j) => wins[j] / DRAWS)) : 0;
  const phase: GrowthPhase =
    signupsSeen < GROWTH_MIN_SIGNUPS ? "collecting" : topShare >= CLEAR_WINNER ? "optimizing" : "learning";

  const stopped = new Set(
    comparable
      ? active.filter(
          (j) => raw.get(arms[j].id)!.spendKurus >= GROWTH_MIN_STOP_SPEND_KURUS && halfOfBest[j] / DRAWS < STOP_PROBABILITY
        )
      : []
  );
  const current = active.map((j) => arms[j].dailyBudgetKurus);
  const total = current.reduce((s, b) => s + b, 0);
  const wanted = active.map((j, k) => {
    if (stopped.has(j)) return 0;
    if (phase === "collecting" || !comparable) return current[k];
    const share = EXPLORE_SHARE / active.length + (1 - EXPLORE_SHARE) * (wins[j] / DRAWS);
    return Math.min(current[k] * (1 + MAX_CHANGE), Math.max(current[k] * (1 - MAX_CHANGE), share * total));
  });
  const fitted = fitCap(wanted, current, Math.min(input.studentCapKurus, total));
  const suggestion = new Map(active.map((j, k) => [j, fitted[k]]));

  return {
    phase,
    signupsSeen,
    signupsNeeded: Math.max(0, GROWTH_MIN_SIGNUPS - signupsSeen),
    arms: arms.map((a, j) => {
      const d = draws[j];
      const t = raw.get(a.id)!;
      const suggested = suggestion.get(j) ?? 0;
      const sorted = (values: Float64Array) => Float64Array.from(values).sort();
      const cpc = sorted(d.costPerClick);
      const cps = sorted(d.costPerSignup);
      const verdict: GrowthVerdict = !a.active
        ? "wait"
        : stopped.has(j)
          ? "stop"
          : suggested < a.dailyBudgetKurus
            ? "lower"
            : suggested > a.dailyBudgetKurus
              ? "raise"
              : phase === "collecting"
                ? "wait"
                : "keep";
      return {
        id: a.id,
        ...t,
        costPerClickKurus: t.spendKurus > 0 ? interval(cpc, cpc[DRAWS / 2]) : null,
        signupPerClick: interval(sorted(d.signupRate), d.signupMean),
        costPerSignupKurus: t.spendKurus > 0 ? interval(cps, cps[DRAWS / 2]) : null,
        probabilityBest: a.active && comparable ? wins[j] / DRAWS : null,
        suggestedDailyKurus: suggested,
        verdict,
      };
    }),
  };
}
