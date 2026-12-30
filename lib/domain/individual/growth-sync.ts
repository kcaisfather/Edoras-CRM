/**
 * Büyüme → reklam sayılarının otomatik okunması (30.12). Panelin bireysel sunucusu Meta ve Google'dan okur, CRM saklar.
 * Burada yalnız plan yapılır: hangi reklam hangi kayda bağlanır, ne açılır, ne güncellenir, hangi gün yazılır. Yazan:
 * lib/server/individual-growth-sync.ts. Aynı veriyle ikinci çalışma hiçbir değişiklik üretmez.
 *
 * - Okunamayan ağın kayıtlarına dokunulmaz. Okunan ağın listesinde olmayan BAĞLI kayıt kapanır; elle eklenen kapanmaz.
 * - Kullanıcının yazdığı ad, kitle, not ve etiket (`tag`) hiçbir zaman değiştirilmez.
 */
import { z } from "zod";
import { addDays, isIsoDate } from "@/lib/domain/institutions/rules";
import type { DayRange } from "./channel-report";
import { normalizeGrowthTag, type GrowthArmRecord, type GrowthAudience, type GrowthChannel, type GrowthDayRecord } from "./growth";
import { GROWTH_NAME_MAX, GROWTH_SPEND_MAX_KURUS } from "./growth-schemas";

export const AD_STATS_PATH = "/api/public/crm-individual/ad-stats";
export const AD_STATS_TIMEOUT_MS = 40_000;
/** Meta sayıları 28 güne kadar düzeltir. */
const SYNC_DAYS = 28;
/** Uygulamanın çıkışı; öncesindeki reklamlar bekleme listesine gidiyordu, kayıt oranını yanıltır. */
const SYNC_START = "2026-12-28";
/** Bir reklamda saklanan bağlantı etiketi (migration'daki sınırla aynı). */
const LINK_TAGS_MAX = 50;
/** Bu kadar saattir okunamayan "ok" durumu da uyarıdır (zamanlayıcı durmuş olabilir). */
const STALE_MS = 24 * 3_600_000;

export const AD_NETWORKS = ["meta", "google"] as const;
export type AdNetwork = (typeof AD_NETWORKS)[number];

const stateSchema = z.enum(["ok", "not_configured", "unauthorized", "unavailable"]);
export type AdNetworkState = z.infer<typeof stateSchema>;

const count = z.number().int().min(0).max(2_147_483_647);
const adSchema = z
  .object({
    id: z.string().regex(/^(meta|google):[A-Za-z0-9_-]{1,72}$/),
    network: z.enum(AD_NETWORKS),
    name: z.string(),
    campaign: z.string(),
    active: z.boolean(),
    dailyBudgetKurus: z.number().int().min(0).max(GROWTH_SPEND_MAX_KURUS).nullable(),
    tags: z.array(z.string()),
    days: z.array(
      z.object({
        day: z.string().refine(isIsoDate),
        spendKurus: z.number().int().min(0).max(GROWTH_SPEND_MAX_KURUS),
        impressions: count,
        clicks: count,
      })
    ),
  })
  .refine((ad) => ad.id.startsWith(`${ad.network}:`));
const statsSchema = z.object({ meta: stateSchema, google: stateSchema, ads: z.array(adSchema) });

export type AdStats = z.infer<typeof statsSchema>;
type Ad = AdStats["ads"][number];

export function parseAdStats(body: unknown): AdStats | null {
  const parsed = statsSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

/** Okunacak günler: bugün dahil son 28 gün, uygulamanın çıkışından öncesi hariç. */
export function adSyncRange(today: string): DayRange {
  const from = addDays(today, -(SYNC_DAYS - 1));
  return { from: from > SYNC_START ? from : SYNC_START, to: today };
}

/** Kaydın bağlı olduğu ağ; elle eklenen kayıtta null. */
export function armNetwork(arm: Pick<GrowthArmRecord, "externalId">): AdNetwork | null {
  return AD_NETWORKS.find((n) => arm.externalId?.startsWith(`${n}:`)) ?? null;
}

// --- Plan ---------------------------------------------------------------------------------------------------------------

export interface NewSyncedArm {
  externalId: string;
  name: string;
  channel: GrowthChannel;
  audience: GrowthAudience;
  active: boolean;
  dailyBudgetKurus: number;
  startedOn: string;
  linkTags: string[];
}

export interface SyncedArmUpdate {
  id: string;
  /** Yalnız değişen alanlar. */
  patch: Partial<Pick<GrowthArmRecord, "externalId" | "active" | "dailyBudgetKurus" | "linkTags">>;
}

export interface AdSyncPlan {
  create: NewSyncedArm[];
  update: SyncedArmUpdate[];
  /** Yalnız yeni ya da değişen günler. Yeni kaydın kimliği yazılınca belli olur, o yüzden `externalId` ile. */
  days: (Omit<GrowthDayRecord, "armId"> & { externalId: string })[];
}

const CHANNEL: Record<AdNetwork, GrowthChannel> = { meta: "instagram", google: "google" };

const adAudience = (ad: Ad): GrowthAudience => (ad.campaign.toLocaleLowerCase("tr").includes("kurum") ? "institution" : "student");
const adSpend = (ad: Ad): number => ad.days.reduce((sum, d) => sum + d.spendKurus, 0);
/** Aynı kayda aday reklamların sırası: yayındaki, sonra çok harcayan, sonra kimlik. Her turda aynı sonuç. */
const adOrder = (a: Ad, b: Ad): number =>
  Number(b.active) - Number(a.active) || adSpend(b) - adSpend(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const adTags = (ad: Ad): string[] => [...new Set(ad.tags.flatMap((t) => normalizeGrowthTag(t) ?? []))].sort();

/**
 * Şimdiki etiketler önce, eskiler sonra. Eskiler atılmaz: bağlantı değişse (ya da o tur okunamasa) da eski kayıtların
 * kaynağı bilinmeye devam eder.
 */
function mergeLinkTags(current: readonly string[], known: readonly string[]): string[] {
  return [...current, ...known.filter((t) => !current.includes(t))].slice(0, LINK_TAGS_MAX);
}

/** Reklam kimliği → kayıt. `arms` hep aynı sırayla (oluşturulma) gelmelidir. Bir kayıt en çok bir reklama bağlanır. */
function matchAds(ads: readonly Ad[], arms: readonly GrowthArmRecord[]): Map<string, GrowthArmRecord> {
  const matched = new Map<string, GrowthArmRecord>();
  const byExternalId = new Map(arms.flatMap((a) => (a.externalId ? [[a.externalId, a] as const] : [])));
  for (const ad of ads) {
    const arm = byExternalId.get(ad.id);
    if (arm) matched.set(ad.id, arm);
  }
  const manual = arms.filter((a) => a.externalId === null);
  const taken = new Set<string>();
  const link = (arm: GrowthArmRecord, candidates: (ad: Ad) => boolean) => {
    const ad = ads.find((x) => !matched.has(x.id) && candidates(x));
    if (!ad) return;
    matched.set(ad.id, arm);
    taken.add(arm.id);
  };
  for (const arm of manual) {
    if (arm.tag) link(arm, (ad) => adTags(ad).includes(arm.tag as string));
  }
  // Etiketle bağlanamayan: aynı kanal ve kitlede yayında tek elle eklenen kayıt varsa odur ("Google · Kurum araması").
  // İki tarafın da etiketi varsa ve tutmuyorsa farklı reklamlardır, bağlanmaz.
  for (const network of AD_NETWORKS) {
    for (const audience of ["student", "institution"] as const) {
      const free = manual.filter((a) => !taken.has(a.id) && a.active && a.channel === CHANNEL[network] && a.audience === audience);
      if (free.length !== 1) continue;
      const [arm] = free;
      link(arm, (ad) => ad.network === network && adAudience(ad) === audience && (arm.tag === null || adTags(ad).length === 0));
    }
  }
  return matched;
}

const dayKey = (armId: string, day: string): string => `${armId}|${day}`;

export function planAdSync(input: {
  stats: AdStats;
  arms: readonly GrowthArmRecord[];
  /** `range` içindeki kayıtlı günler. */
  days: readonly GrowthDayRecord[];
  range: DayRange;
}): AdSyncPlan {
  const { stats, arms, range } = input;
  const ads = [...new Map(stats.ads.filter((ad) => stats[ad.network] === "ok").map((ad) => [ad.id, ad])).values()].sort(adOrder);
  const matched = matchAds(ads, arms);
  const recorded = new Map(input.days.map((d) => [dayKey(d.armId, d.day), d]));
  const yesterday = addDays(range.to, -1);
  const plan: AdSyncPlan = { create: [], update: [], days: [] };

  for (const ad of ads) {
    const arm = matched.get(ad.id);
    const tags = adTags(ad);
    const read = new Map(ad.days.filter((d) => d.day >= range.from && d.day <= range.to).map((d) => [d.day, d]));
    const firstDay = [...read.keys()].sort()[0];

    if (!arm) {
      plan.create.push({
        externalId: ad.id,
        // Karakter karakter kesilir: emoji ortasından bölünürse veritabanı satırı reddeder.
        name: [...(ad.name.trim() || ad.campaign.trim() || ad.id)].slice(0, GROWTH_NAME_MAX).join(""),
        channel: CHANNEL[ad.network],
        audience: adAudience(ad),
        active: ad.active,
        dailyBudgetKurus: ad.dailyBudgetKurus ?? 0,
        startedOn: firstDay ?? range.to,
        linkTags: tags.slice(0, LINK_TAGS_MAX),
      });
    } else {
      const patch: SyncedArmUpdate["patch"] = {};
      if (arm.externalId !== ad.id) patch.externalId = ad.id;
      if (arm.active !== ad.active) patch.active = ad.active;
      if (ad.dailyBudgetKurus !== null && ad.dailyBudgetKurus !== arm.dailyBudgetKurus) patch.dailyBudgetKurus = ad.dailyBudgetKurus;
      const linkTags = mergeLinkTags(tags, arm.linkTags);
      if (linkTags.join() !== arm.linkTags.join()) patch.linkTags = linkTags;
      if (Object.keys(patch).length > 0) plan.update.push({ id: arm.id, patch });
    }

    for (const d of read.values()) {
      const old = arm ? recorded.get(dayKey(arm.id, d.day)) : undefined;
      if (old && old.spendKurus === d.spendKurus && old.impressions === d.impressions && old.clicks === d.clicks) continue;
      plan.days.push({ externalId: ad.id, day: d.day, spendKurus: d.spendKurus, impressions: d.impressions, clicks: d.clicks });
    }
    // Reklam hesabı gösterimsiz günü yazmaz: ilk günden düne kadar eksik gün 0'dır. Kayıtlı bir sayı 0'a çevrilmez.
    const started = arm?.startedOn ?? firstDay ?? range.to;
    for (let day = started > range.from ? started : range.from; day <= yesterday; day = addDays(day, 1)) {
      if (read.has(day) || (arm && recorded.has(dayKey(arm.id, day)))) continue;
      plan.days.push({ externalId: ad.id, day, spendKurus: 0, impressions: 0, clicks: 0 });
    }
  }

  // Okunan ağın listesinde olmayan bağlı reklam: ne yayında ne de son günlerde harcaması var.
  const listed = new Set(ads.map((ad) => ad.id));
  for (const arm of arms) {
    const network = armNetwork(arm);
    if (!network || stats[network] !== "ok" || listed.has(arm.externalId as string) || !arm.active) continue;
    plan.update.push({ id: arm.id, patch: { active: false } });
  }
  return plan;
}

// --- Tazelik ------------------------------------------------------------------------------------------------------------

export interface AdSyncState {
  network: AdNetwork;
  state: AdNetworkState;
  checkedAt: string;
  okAt: string | null;
}

export interface AdSyncIssue {
  network: AdNetwork;
  /** `stale`: son durum "ok" ama uzun süredir okuma yok. */
  kind: Exclude<AdNetworkState, "ok"> | "stale";
  okAt: string | null;
}

export interface AdSyncSummary {
  /** Sorunsuz ağların son okunma anı (en eskisi); hiç okuma yoksa null. */
  readAt: string | null;
  issues: AdSyncIssue[];
}

export function summarizeAdSync(states: readonly AdSyncState[], now: number): AdSyncSummary {
  const issues = states.flatMap((s): AdSyncIssue[] => {
    if (s.state !== "ok") return [{ network: s.network, kind: s.state, okAt: s.okAt }];
    return s.okAt !== null && now - Date.parse(s.okAt) <= STALE_MS ? [] : [{ network: s.network, kind: "stale", okAt: s.okAt }];
  });
  const failing = new Set(issues.map((i) => i.network));
  const read = states.flatMap((s) => (s.okAt && !failing.has(s.network) ? [s.okAt] : []));
  return { readAt: read.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null, issues };
}

/** Günlük sayıyı kullanıcının girmesi gereken kayıt: elle eklenen ya da ağı şu an okunamayan. */
export function needsManualDays(arm: Pick<GrowthArmRecord, "externalId">, sync: AdSyncSummary | null): boolean {
  const network = armNetwork(arm);
  return network === null || sync === null || sync.issues.some((i) => i.network === network);
}
