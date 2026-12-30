/**
 * Bireysel → Büyüme (30.12): kim nereden geldi, hangi adıma kadar ilerledi, reklama ne harcandı. Saf toplama; veri
 * lib/server/individual-growth.ts'ten (Edoras SALT OKUMA + CRM `crm_growth_*`). Öneriyi growth-model.ts hesaplar.
 *
 * - Yalnız TOPLU sayı döner; ad, e-posta, telefon ve kullanıcı kimliği hiçbir çıktıda yoktur.
 * - Süresi dolmamış kişi "yapmadı" sayılmaz, "erken" sayılır. Oran yalnız süresi dolanlardan hesaplanır: erken yapanları
 *   oranın payına koyup erken yapmayanları paydadan çıkarmak oranı şişirirdi.
 * - Oranın paydası 30 kişinin altındaysa yüzde yoktur (`stepRate` null döner).
 */
import { addDays } from "@/lib/domain/institutions/rules";
import type { HeardFrom } from "./campaign-codes";
import type { DayRange } from "./channel-report";
import { countedStart, EXAM_EVENTS, istanbulDay, type CoachStartRow, type PersonEventRow } from "./daily-report";
import type {
  GrowthArm,
  GrowthArmDay,
  GrowthArmResult,
  GrowthModelInput,
  GrowthModelResult,
  GrowthSignupDay,
  GrowthVerdict,
} from "./growth-model";
import type { AdSyncSummary } from "./growth-sync";
import { STORE_PRODUCT_MONTHS } from "./store-subscriptions";

export const GROWTH_CHANNELS = ["instagram", "tiktok", "google", "youtube", "other"] as const;
export type GrowthChannel = (typeof GROWTH_CHANNELS)[number];
export const GROWTH_AUDIENCES = ["student", "institution"] as const;
export type GrowthAudience = (typeof GROWTH_AUDIENCES)[number];
export const GROWTH_DECISION_STATUSES = ["open", "applied", "rejected"] as const;
export type GrowthDecisionStatus = (typeof GROWTH_DECISION_STATUSES)[number];

/** Bütün reklamların günlük toplam sınırı (kurucu kararı): 250 TL. */
export const GROWTH_TOTAL_CAP_KURUS = 25_000;
/** Modelin baktığı geçmiş (growth-model.ts WINDOW_DAYS ile aynı); reklam tablosu da bu aralığı gösterir. */
export const GROWTH_WINDOW_DAYS = 120;
export const GROWTH_MIN_RATE_BASE = 30;

/** İlk deneme: kayıt günü dahil 7 gün. */
const EXAM_DAYS = 7;
/** Geri gelme: kayıttan sonraki 7.–13. günler (ikinci hafta). */
const RETURN_FROM = 7;
const RETURN_TO = 13;
/** AI Koç'a başlamanın son günü yoktur; bu süre dolmadan "başlamadı" denmez. */
const COACH_DAYS = 14;
/** Ücretsiz hafta + tahsilat payı: dönem sonu başlangıçtan bu kadar günden uzaksa para alınmıştır. */
const PAID_DAYS = 10;
/** Olası reklam: kayıt günü ya da önceki 3 günde harcama. */
const PROBABLE_DAYS = 3;
const DAY_MS = 86_400_000;

export const GROWTH_TAG_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,59}$/;

/** Etiket küçük harfe çevrilir; biçimsiz ya da "yok" → null. */
export function normalizeGrowthTag(value: string | null | undefined): string | null {
  const tag = (value ?? "").trim().toLowerCase();
  return GROWTH_TAG_PATTERN.test(tag) && tag !== "yok" ? tag : null;
}

// --- Kayıtlar (CRM tabloları) -------------------------------------------------------------------------------------------

export interface GrowthArmRecord extends GrowthArm {
  /** Kullanıcının yazdığı etiket. */
  tag: string | null;
  /** Reklam hesabındaki kimlik (`meta:…` / `google:…`); null = elle eklendi. */
  externalId: string | null;
  /** Reklamın bağlantılarından okunan etiketler (şimdikiler önce). */
  linkTags: string[];
  channel: GrowthChannel;
  audience: GrowthAudience;
  startedOn: string | null;
  note: string | null;
}

export interface GrowthDayRecord extends GrowthArmDay {
  impressions: number;
}

export interface GrowthDecision {
  id: string;
  createdAt: string;
  createdByName: string | null;
  armId: string | null;
  title: string;
  expectation: string | null;
  fromModel: boolean;
  status: GrowthDecisionStatus;
  outcome: string | null;
  closedAt: string | null;
}

// --- Kaynak -------------------------------------------------------------------------------------------------------------

/** Kaydın Edoras'taki kaynak bilgisi: Play yükleme kaynağı (527) + "Nereden duydun?" yanıtı (418). */
export interface SignupOrigin {
  installSource: string | null;
  tag: string | null;
  heardFrom: HeardFrom | null;
}

export const GROWTH_SOURCE_KINDS = ["tag", "probable", "heard", "store", "site", "unknown"] as const;
export type GrowthSourceKind = (typeof GROWTH_SOURCE_KINDS)[number];

export interface GrowthSource {
  kind: GrowthSourceKind;
  /** Yalnız `tag`: bağlantıdaki etiket (reklam kaydı silinmediği için genelde `armId` de doludur). */
  tag: string | null;
  armId: string | null;
  heardFrom: HeardFrom | null;
}

const HEARD_CHANNEL: Partial<Record<HeardFrom, GrowthChannel>> = {
  instagram: "instagram",
  tiktok: "tiktok",
  youtube: "youtube",
  search: "google",
};

export type SourceResolver = (origin: SignupOrigin | undefined, signupDay: string) => GrowthSource;

/** Kaydı kaynağına bağlar: kesin etiket → olası reklam → yanıt → mağaza → site → bilinmiyor. Tahminle doldurmaz. */
export function sourceResolver(arms: readonly GrowthArmRecord[], days: readonly GrowthDayRecord[]): SourceResolver {
  const spentOn = new Set(days.flatMap((d) => (d.spendKurus > 0 ? [`${d.armId}|${d.day}`] : [])));
  const spentNear = (arm: GrowthArmRecord, signupDay: string): boolean =>
    Array.from({ length: PROBABLE_DAYS + 1 }, (_, i) => addDays(signupDay, -i)).some((day) => spentOn.has(`${arm.id}|${day}`));
  /**
   * Etiketin reklamı. Aynı bağlantı birden çok reklamda olabilir (kopyalanan ya da yenilenen reklam): o günlerde harcayan
   * öne geçer; eşitlikte kullanıcının yazdığı etiket, sonra etiketin reklamdaki sırası, sonra reklamların sırası.
   */
  const armOfTag = (tag: string, signupDay: string): string | null => {
    const rank = (a: GrowthArmRecord) => (a.tag === tag ? -1 : a.linkTags.indexOf(tag));
    const owners = arms.filter((a) => a.tag === tag || a.linkTags.includes(tag)).sort((a, b) => rank(a) - rank(b));
    return (owners.find((a) => spentNear(a, signupDay)) ?? owners[0])?.id ?? null;
  };
  const students = arms.filter((a) => a.audience === "student");
  const none = { tag: null, armId: null, heardFrom: null };

  return (origin, signupDay) => {
    const tag = normalizeGrowthTag(origin?.tag);
    if (tag) return { ...none, kind: "tag", tag, armId: armOfTag(tag, signupDay) };
    const heardFrom = origin?.heardFrom ?? null;
    const channel = heardFrom ? HEARD_CHANNEL[heardFrom] : undefined;
    if (channel) {
      const spending = students.filter((a) => a.channel === channel && spentNear(a, signupDay));
      if (spending.length === 1) return { ...none, kind: "probable", armId: spending[0].id };
    }
    if (heardFrom && heardFrom !== "store") return { ...none, kind: "heard", heardFrom };
    if (heardFrom === "store" || origin?.installSource === "google-play") return { ...none, kind: "store" };
    if (origin?.installSource === "edorasapp.ai") return { ...none, kind: "site" };
    return { ...none, kind: "unknown" };
  };
}

/** Aynı reklamın birden çok etiketi tek satırda toplanır. */
export const sourceKey = (s: GrowthSource): string => `${s.kind}:${s.armId ?? s.tag ?? s.heardFrom ?? ""}`;

// --- Kişi → huni --------------------------------------------------------------------------------------------------------

export interface CoachSubscriptionRow extends CoachStartRow {
  product_id: string;
  status: string;
  current_period_end: string | null;
}

/**
 * Ödeme doğrudan okunamaz (mağaza satırında tutar yok), yaklaşık kural: iade edilmemiş ve ya 3 aylık paket ya da dönem
 * sonu başlangıçtan 10 günden uzak (ücretsiz hafta bitmiş, tahsilat yapılmış).
 */
export function isPaidSubscription(row: Pick<CoachSubscriptionRow, "product_id" | "status" | "created_at" | "current_period_end">): boolean {
  if (row.status === "refunded") return false;
  if ((STORE_PRODUCT_MONTHS[row.product_id] ?? 1) >= 3) return true;
  if (!row.current_period_end) return false;
  return Date.parse(row.current_period_end) - Date.parse(row.created_at) > PAID_DAYS * DAY_MS;
}

/** Bir kaydın huni sonucu. Kimlik taşımaz; yalnız sunucuda toplanır, istemciye gitmez. */
export interface GrowthPerson {
  day: string;
  source: GrowthSource;
  exam: boolean;
  returned: boolean;
  /** AI Koç'un en son başladığı gün; başlamadıysa null. */
  coachDay: string | null;
  paid: boolean;
}

export function buildGrowthPeople(input: {
  range: DayRange;
  events: readonly PersonEventRow[];
  subscriptions: readonly CoachSubscriptionRow[];
  origins: ReadonlyMap<string, SignupOrigin>;
  excluded: ReadonlySet<string>;
  resolve: SourceResolver;
}): GrowthPerson[] {
  const people = new Map<string, GrowthPerson>();
  for (const e of input.events) {
    if (e.event !== "signup" || input.excluded.has(e.user_id) || people.has(e.user_id)) continue;
    if (e.day < input.range.from || e.day > input.range.to) continue;
    const source = input.resolve(input.origins.get(e.user_id), e.day);
    people.set(e.user_id, { day: e.day, source, exam: false, returned: false, coachDay: null, paid: false });
  }
  for (const e of input.events) {
    const p = people.get(e.user_id);
    if (!p) continue;
    if (EXAM_EVENTS.has(e.event) && e.day >= p.day && e.day < addDays(p.day, EXAM_DAYS)) p.exam = true;
    if (e.day >= addDays(p.day, RETURN_FROM) && e.day <= addDays(p.day, RETURN_TO)) p.returned = true;
  }
  for (const s of input.subscriptions) {
    const p = s.user_id === null ? undefined : people.get(s.user_id);
    if (!p || !countedStart(s, input.excluded)) continue;
    const day = istanbulDay(s.created_at);
    if (day < p.day) continue;
    if (p.coachDay === null || day > p.coachDay) p.coachDay = day;
    if (isPaidSubscription(s)) p.paid = true;
  }
  return [...people.values()];
}

/** `done` / `measurable`: süresi dolanlar. `early`: süresi dolmayanlar, `earlyDone`: onlardan şimdiden yapanlar. */
export interface FunnelStep {
  done: number;
  measurable: number;
  early: number;
  earlyDone: number;
}

export const FUNNEL_STEPS = ["exam", "returned", "coach", "paid"] as const;
export type FunnelStepKey = (typeof FUNNEL_STEPS)[number];

/** `paid` adımının tabanı AI Koç'a başlayanlar, diğerlerinin tabanı bütün kayıtlardır. */
export type Funnel = Record<FunnelStepKey, FunnelStep> & { signups: number };

export function buildFunnel(people: readonly GrowthPerson[], today: string): Funnel {
  const step = (base: readonly GrowthPerson[], done: (p: GrowthPerson) => boolean, readyOn: (p: GrowthPerson) => string): FunnelStep => {
    const out: FunnelStep = { done: 0, measurable: 0, early: 0, earlyDone: 0 };
    for (const p of base) {
      const early = today < readyOn(p);
      out[early ? "early" : "measurable"] += 1;
      if (done(p)) out[early ? "earlyDone" : "done"] += 1;
    }
    return out;
  };
  const starters = people.filter((p) => p.coachDay !== null);
  return {
    signups: people.length,
    exam: step(people, (p) => p.exam, (p) => addDays(p.day, EXAM_DAYS)),
    returned: step(people, (p) => p.returned, (p) => addDays(p.day, RETURN_TO + 1)),
    coach: step(people, (p) => p.coachDay !== null, (p) => addDays(p.day, COACH_DAYS)),
    paid: step(starters, (p) => p.paid, (p) => addDays(p.coachDay as string, PAID_DAYS + 1)),
  };
}

/** Oran (0–1) ya da null: payda 30 kişinin altındaysa yüzde gösterilmez. */
export function stepRate(step: FunnelStep): number | null {
  return step.measurable < GROWTH_MIN_RATE_BASE ? null : step.done / step.measurable;
}

export interface GrowthSourceRow {
  key: string;
  source: GrowthSource;
  armName: string | null;
  funnel: Funnel;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = out.get(k);
    if (list) list.push(item);
    else out.set(k, [item]);
  }
  return out;
}

/** Kaynak başına huni: çoktan aza, "bilinmiyor" hep en altta. */
export function buildSourceRows(people: readonly GrowthPerson[], arms: readonly GrowthArmRecord[], today: string): GrowthSourceRow[] {
  const names = new Map(arms.map((a) => [a.id, a.name]));
  return [...groupBy(people, (p) => sourceKey(p.source))]
    .map(([key, group]) => ({
      key,
      source: group[0].source,
      armName: group[0].source.armId ? (names.get(group[0].source.armId) ?? null) : null,
      funnel: buildFunnel(group, today),
    }))
    .sort(
      (a, b) =>
        Number(a.source.kind === "unknown") - Number(b.source.kind === "unknown") ||
        b.funnel.signups - a.funnel.signups ||
        a.key.localeCompare(b.key)
    );
}

/** Günün haftası (pazartesi). */
export function weekStart(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

export interface GrowthWeekRow {
  week: string;
  funnel: Funnel;
}

/** Kayıt haftası başına huni, en yeni üstte; kaydı olmayan hafta yazılmaz. */
export function buildWeekRows(people: readonly GrowthPerson[], today: string): GrowthWeekRow[] {
  return [...groupBy(people, (p) => weekStart(p.day))]
    .map(([week, group]) => ({ week, funnel: buildFunnel(group, today) }))
    .sort((a, b) => b.week.localeCompare(a.week));
}

/** GET /api/individual/growth. */
export interface GrowthReport {
  range: DayRange;
  funnel: Funnel;
  sources: GrowthSourceRow[];
  weeks: GrowthWeekRow[];
  /** Edoras 527 uygulanmış mı; değilse kesin reklam bağı yoktur. */
  installSourcesReady: boolean;
}

// --- Model girdisi ve reklam tablosu ------------------------------------------------------------------------------------

/** Öğrenci reklamlarına kalan günlük sınır: 250 TL − etkin kurum reklamlarının bütçesi. */
export function studentCapKurus(arms: readonly GrowthArmRecord[]): number {
  const institution = arms.filter((a) => a.active && a.audience === "institution").reduce((sum, a) => sum + a.dailyBudgetKurus, 0);
  return Math.max(0, GROWTH_TOTAL_CAP_KURUS - institution);
}

export function buildModelInput(input: {
  arms: readonly GrowthArmRecord[];
  days: readonly GrowthDayRecord[];
  people: readonly GrowthPerson[];
  today: string;
}): GrowthModelInput {
  const students = input.arms.filter((a) => a.audience === "student");
  const ids = new Set(students.map((a) => a.id));
  const attributed = input.people.filter((p) => p.source.armId !== null && ids.has(p.source.armId));
  const signups: GrowthSignupDay[] = [...groupBy(attributed, (p) => `${p.source.armId}|${p.day}`).values()].map((group) => ({
    armId: group[0].source.armId as string,
    day: group[0].day,
    signups: group.length,
    activated: group.filter((p) => p.exam).length,
  }));
  return {
    arms: students.map(({ id, name, channel, active, dailyBudgetKurus }) => ({ id, name, channel, active, dailyBudgetKurus })),
    days: input.days.filter((d) => ids.has(d.armId)).map(({ armId, day, spendKurus, clicks }) => ({ armId, day, spendKurus, clicks })),
    signups,
    today: input.today,
    studentCapKurus: studentCapKurus(input.arms),
  };
}

/** 5 TL'den küçük fark yuvarlamadır, öneri değildir. */
const MIN_CHANGE_KURUS = 500;

/** Modelin önerdiği değişiklik; değişiklik yoksa (yuvarlama farkı dahil) null. */
export function suggestedChange(
  arm: Pick<GrowthArm, "active" | "dailyBudgetKurus">,
  result: GrowthArmResult | null
): { verdict: Extract<GrowthVerdict, "raise" | "lower" | "stop">; toKurus: number } | null {
  if (!arm.active || !result) return null;
  if (result.verdict === "stop") return { verdict: "stop", toKurus: 0 };
  const diff = result.suggestedDailyKurus - arm.dailyBudgetKurus;
  if (Math.abs(diff) < MIN_CHANGE_KURUS) return null;
  return { verdict: diff > 0 ? "raise" : "lower", toKurus: result.suggestedDailyKurus };
}

export interface GrowthAdRow {
  arm: GrowthArmRecord;
  spendKurus: number;
  impressions: number;
  clicks: number;
  /** Harcaması girilmiş son gün. */
  lastDay: string | null;
  exactSignups: number;
  probableSignups: number;
  /** Kurum reklamında null (model yalnız öğrenci reklamlarına bakar). */
  result: GrowthArmResult | null;
}

/** Reklam başına toplamlar (son 120 gün): etkinler üstte, sonra harcamaya göre. */
export function buildAdRows(input: {
  arms: readonly GrowthArmRecord[];
  days: readonly GrowthDayRecord[];
  people: readonly GrowthPerson[];
  model: GrowthModelResult;
}): GrowthAdRow[] {
  const days = groupBy(input.days, (d) => d.armId);
  const people = groupBy(input.people, (p) => p.source.armId ?? "");
  const results = new Map(input.model.arms.map((r) => [r.id, r]));
  return input.arms
    .map((arm): GrowthAdRow => {
      const own = days.get(arm.id) ?? [];
      const signups = people.get(arm.id) ?? [];
      const total = (pick: (d: GrowthDayRecord) => number) => own.reduce((sum, d) => sum + pick(d), 0);
      return {
        arm,
        spendKurus: total((d) => d.spendKurus),
        impressions: total((d) => d.impressions),
        clicks: total((d) => d.clicks),
        lastDay: own.reduce<string | null>((last, d) => (last === null || d.day > last ? d.day : last), null),
        exactSignups: signups.filter((p) => p.source.kind === "tag").length,
        probableSignups: signups.filter((p) => p.source.kind === "probable").length,
        result: results.get(arm.id) ?? null,
      };
    })
    .sort(
      (a, b) => Number(b.arm.active) - Number(a.arm.active) || b.spendKurus - a.spendKurus || a.arm.name.localeCompare(b.arm.name, "tr")
    );
}

/**
 * Elle eklenmiş, etkin ama dünün harcaması girilmemiş öğrenci reklamları: eksik gün öneriyi yanıltır (model kurum reklamına
 * bakmaz). Reklam hesabından okunanlar burada yoktur; okuma aksarsa `sync.issues` söyler.
 */
export function missingDayArms(ads: readonly GrowthAdRow[], today: string): GrowthAdRow[] {
  const yesterday = addDays(today, -1);
  return ads.filter(
    (r) =>
      r.arm.externalId === null &&
      r.arm.active &&
      r.arm.audience === "student" &&
      (r.arm.startedOn ?? "") <= yesterday &&
      (r.lastDay ?? "") < yesterday
  );
}

/** Sayfanın tek cümlelik önerisi. */
export type GrowthAdvice =
  | { kind: "noAds" }
  | { kind: "overCap"; totalKurus: number; capKurus: number }
  | { kind: "collect"; seen: number; needed: number }
  | { kind: "single" }
  | {
      kind: "change";
      verdict: "raise" | "lower" | "stop";
      armId: string;
      fromKurus: number;
      toKurus: number;
      probabilityBest: number | null;
      clear: boolean;
    }
  | { kind: "keep"; armId: string; probabilityBest: number };

/** Öncelik: sınır aşımı → kapat → veri yetersiz → karşılaştıracak reklam yok → en büyük artış → en büyük azalış → aynı kalsın. */
export function growthAdvice(model: GrowthModelResult, arms: readonly GrowthArmRecord[]): GrowthAdvice {
  const students = arms.filter((a) => a.active && a.audience === "student");
  if (students.length === 0) return { kind: "noAds" };
  const totalKurus = students.reduce((sum, a) => sum + a.dailyBudgetKurus, 0);
  const capKurus = studentCapKurus(arms);
  if (totalKurus > capKurus) return { kind: "overCap", totalKurus, capKurus };

  const results = new Map(model.arms.map((r) => [r.id, r]));
  const changes = students.flatMap((arm) => {
    const result = results.get(arm.id) ?? null;
    const change = suggestedChange(arm, result);
    return change ? [{ arm, result: result as GrowthArmResult, ...change }] : [];
  });
  const advise = (c: (typeof changes)[number]): GrowthAdvice => ({
    kind: "change",
    verdict: c.verdict,
    armId: c.arm.id,
    fromKurus: c.arm.dailyBudgetKurus,
    toKurus: c.toKurus,
    probabilityBest: c.result.probabilityBest,
    clear: model.phase === "optimizing",
  });
  const stop = changes.find((c) => c.verdict === "stop");
  if (stop) return advise(stop);
  if (model.phase === "collecting") return { kind: "collect", seen: model.signupsSeen, needed: model.signupsNeeded };
  if (students.length === 1) return { kind: "single" };
  const size = (c: (typeof changes)[number]) => Math.abs(c.toKurus - c.arm.dailyBudgetKurus);
  for (const verdict of ["raise", "lower"] as const) {
    const biggest = changes.filter((c) => c.verdict === verdict).sort((a, b) => size(b) - size(a))[0];
    if (biggest) return advise(biggest);
  }
  const best = students
    .map((a) => ({ armId: a.id, probabilityBest: results.get(a.id)?.probabilityBest ?? 0 }))
    .sort((a, b) => b.probabilityBest - a.probabilityBest)[0];
  return { kind: "keep", ...best };
}

/** GET /api/individual/growth/board. */
export interface GrowthBoard {
  today: string;
  windowDays: number;
  totalCapKurus: number;
  /** Etkin bütün reklamların (öğrenci + kurum) günlük bütçesi. */
  activeBudgetKurus: number;
  phase: GrowthModelResult["phase"];
  advice: GrowthAdvice;
  ads: GrowthAdRow[];
  decisions: GrowthDecision[];
  /** Otomatik okumanın durumu; null = henüz kurulmadı (sayılar elle girilir). */
  sync: AdSyncSummary | null;
}

/** `crm_growth_snapshots.payload`: o günün model çıktısı + o anki bütçeler. */
export interface GrowthSnapshot {
  version: 1;
  studentCapKurus: number;
  model: GrowthModelResult;
  arms: Pick<GrowthArmRecord, "id" | "tag" | "name" | "channel" | "active" | "dailyBudgetKurus">[];
  advice: GrowthAdvice;
}

export function buildGrowthSnapshot(arms: readonly GrowthArmRecord[], model: GrowthModelResult): GrowthSnapshot {
  return {
    version: 1,
    studentCapKurus: studentCapKurus(arms),
    model,
    arms: arms.map(({ id, tag, name, channel, active, dailyBudgetKurus }) => ({ id, tag, name, channel, active, dailyBudgetKurus })),
    advice: growthAdvice(model, arms),
  };
}
