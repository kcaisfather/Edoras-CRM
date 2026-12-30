import "server-only";

import { dbError, HttpError, type StaffContext } from "@/lib/api/server";
import { channelRangeBounds, type DayRange } from "@/lib/domain/individual/channel-report";
import {
  buildAdRows,
  buildFunnel,
  buildGrowthPeople,
  buildGrowthSnapshot,
  buildModelInput,
  buildSourceRows,
  buildWeekRows,
  growthAdvice,
  GROWTH_TOTAL_CAP_KURUS,
  GROWTH_WINDOW_DAYS,
  sourceResolver,
  type GrowthArmRecord,
  type GrowthBoard,
  type GrowthDayRecord,
  type GrowthDecision,
  type GrowthPerson,
  type GrowthReport,
} from "@/lib/domain/individual/growth";
import { summarizeAdSync, type AdSyncState } from "@/lib/domain/individual/growth-sync";
import { runGrowthModel, type GrowthModelResult } from "@/lib/domain/individual/growth-model";
import type {
  GrowthArmInput,
  GrowthDaysInput,
  GrowthDecisionCloseInput,
  GrowthDecisionInput,
} from "@/lib/domain/individual/growth-schemas";
import { addDays, todayIso } from "@/lib/domain/institutions/rules";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { recordAudit, recordSystemAudit } from "./audit";
import {
  fetchAll,
  getEdorasSignupOrigins,
  isMissingColumn,
  listEdorasCoachSubscriptionsBetween,
  listEdorasPersonEventsBetween,
} from "./edoras";
import { excludedUsers } from "./individual-daily";
import { staffNameMap } from "./staff";

/**
 * Bireysel → Büyüme (yalnız ADMIN — uçlar denetler). Kayıt ve huni Edoras'tan SALT okunur; reklamlar, günlük harcama,
 * kararlar ve modelin günlük fotoğrafı CRM'in kendi tablolarındadır (20261230120000_crm_growth). Kurallar
 * lib/domain/individual/growth.ts, öneri growth-model.ts. Hiçbir reklam hesabına yazılmaz.
 */

const ARM_COLUMNS = "id, tag, name, channel, audience, active, daily_budget_kurus, started_on, note";
/** 20261230150000 ile gelen iki sütun; uygulanmadıysa bütün reklamlar elle eklenmiş sayılır. */
const ARM_COLUMNS_AUTO = `${ARM_COLUMNS}, external_id, link_tags`;
const DECISION_COLUMNS = "id, created_at, created_by, arm_id, title, expectation, model_snapshot, status, outcome, closed_at";
/** Ekrandaki karar sayısı; eskiler tabloda durur. */
const DECISION_LIMIT = 100;

interface ArmRow {
  id: string;
  tag: string | null;
  name: string;
  channel: GrowthArmRecord["channel"];
  audience: GrowthArmRecord["audience"];
  active: boolean;
  daily_budget_kurus: number;
  started_on: string | null;
  note: string | null;
  external_id?: string | null;
  link_tags?: string[];
}

const toArm = (r: ArmRow): GrowthArmRecord => ({
  id: r.id,
  tag: r.tag,
  name: r.name,
  channel: r.channel,
  audience: r.audience,
  active: r.active,
  dailyBudgetKurus: r.daily_budget_kurus,
  startedOn: r.started_on,
  note: r.note,
  externalId: r.external_id ?? null,
  linkTags: r.link_tags ?? [],
});

const armFields = (input: GrowthArmInput) => ({
  tag: input.tag,
  name: input.name,
  channel: input.channel,
  audience: input.audience,
  active: input.active,
  daily_budget_kurus: input.dailyBudgetKurus,
  started_on: input.startedOn,
  note: input.note,
});

interface DecisionRow {
  id: string;
  created_at: string;
  created_by: string | null;
  arm_id: string | null;
  title: string;
  expectation: string | null;
  model_snapshot: object | null;
  status: GrowthDecision["status"];
  outcome: string | null;
  closed_at: string | null;
}

const toDecision = (r: DecisionRow, names: ReadonlyMap<string, string>): GrowthDecision => ({
  id: r.id,
  createdAt: r.created_at,
  createdByName: r.created_by ? (names.get(r.created_by) ?? null) : null,
  armId: r.arm_id,
  title: r.title,
  expectation: r.expectation,
  fromModel: r.model_snapshot !== null,
  status: r.status,
  outcome: r.outcome,
  closedAt: r.closed_at,
});

// --- Okuma ---------------------------------------------------------------------------------------------------------------

/** Bütün reklamlar, oluşturulma sırasıyla. `autoReady`: otomatik okuma migration'ı uygulanmış mı. */
export async function listGrowthArms(): Promise<{ arms: GrowthArmRecord[]; autoReady: boolean }> {
  const db = getSupabaseAdminClient();
  const read = async (columns: string) =>
    (
      await fetchAll<ArmRow>((a, b) =>
        db.from("crm_growth_arms").select(columns).order("created_at").order("id").range(a, b).overrideTypes<ArmRow[], { merge: false }>()
      )
    ).map(toArm);
  try {
    return { arms: await read(ARM_COLUMNS_AUTO), autoReady: true };
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    return { arms: await read(ARM_COLUMNS), autoReady: false };
  }
}

type DayRow = { arm_id: string; day: string; spend_kurus: number; impressions: number; clicks: number };

const toDay = (r: DayRow): GrowthDayRecord => ({
  armId: r.arm_id,
  day: r.day,
  spendKurus: r.spend_kurus,
  impressions: r.impressions,
  clicks: r.clicks,
});

export async function listGrowthDays(from: string, to: string): Promise<GrowthDayRecord[]> {
  const db = getSupabaseAdminClient();
  const rows = await fetchAll<DayRow>((a, b) =>
    db
      .from("crm_growth_arm_days")
      .select("arm_id, day, spend_kurus, impressions, clicks")
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .order("arm_id")
      .range(a, b)
  );
  return rows.map(toDay);
}

export const isNotInstalled = (err: unknown): boolean => err instanceof HttpError && err.code === "CONFIG_MISSING";

interface Ads {
  arms: GrowthArmRecord[];
  days: GrowthDayRecord[];
}

/** Aralıktaki kayıtları bağlamaya yeten reklam verisi: olası reklam kuralı kayıttan 3 gün geriye bakar. */
async function loadAds(range: DayRange): Promise<Ads> {
  const [{ arms }, days] = await Promise.all([listGrowthArms(), listGrowthDays(addDays(range.from, -3), range.to)]);
  return { arms, days };
}

async function loadPeople(range: DayRange, today: string, { arms, days }: Ads): Promise<{ people: GrowthPerson[]; installSourcesReady: boolean }> {
  // Kaydın ikinci haftası aralığın dışına taşar; AI Koç'a başlamanın son günü yoktur (bugüne kadar okunur).
  const lastEventDay = [addDays(range.to, 13), today].sort()[0];
  const [events, subscriptions] = await Promise.all([
    listEdorasPersonEventsBetween(range.from, lastEventDay),
    listEdorasCoachSubscriptionsBetween(channelRangeBounds(range).start, channelRangeBounds({ from: today, to: today }).end),
  ]);
  const signupIds = [...new Set(events.filter((e) => e.event === "signup" && e.day <= range.to).map((e) => e.user_id))];
  const [excluded, { origins, installSourcesReady }] = await Promise.all([excludedUsers(signupIds), getEdorasSignupOrigins(signupIds)]);
  const people = buildGrowthPeople({ range, events, subscriptions, origins, excluded, resolve: sourceResolver(arms, days) });
  return { people, installSourcesReady };
}

/** Huni + kaynaklar + haftalar. Reklam tabloları kurulmamışsa da çalışır (kaynaklar reklam adı olmadan görünür). */
export async function getGrowthReport(range: DayRange): Promise<GrowthReport> {
  const today = todayIso();
  const ads = await loadAds(range).catch((err: unknown): Ads => {
    if (isNotInstalled(err)) return { arms: [], days: [] };
    throw err;
  });
  const { people, installSourcesReady } = await loadPeople(range, today, ads);
  return {
    range,
    funnel: buildFunnel(people, today),
    sources: buildSourceRows(people, ads.arms, today),
    weeks: buildWeekRows(people, today),
    installSourcesReady,
  };
}

async function runModel(today: string): Promise<Ads & { people: GrowthPerson[]; model: GrowthModelResult }> {
  const range = { from: addDays(today, -GROWTH_WINDOW_DAYS), to: today };
  // Önce CRM tabloları: kurulmamışsa Edoras'a hiç gidilmeden 503 döner.
  const loaded = await loadAds(range);
  const { people } = await loadPeople(range, today, loaded);
  const days = loaded.days.filter((d) => d.day >= range.from);
  return { arms: loaded.arms, days, people, model: runGrowthModel(buildModelInput({ arms: loaded.arms, days, people, today })) };
}

async function listDecisions(): Promise<GrowthDecision[]> {
  const [{ data, error }, names] = await Promise.all([
    getSupabaseAdminClient()
      .from("crm_growth_decisions")
      .select(DECISION_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(DECISION_LIMIT),
    staffNameMap(),
  ]);
  if (error) throw dbError(error);
  return ((data ?? []) as DecisionRow[]).map((r) => toDecision(r, names));
}

/** Ağların son okunma durumu; otomatik okuma kurulmadıysa null. */
async function listSyncStates(): Promise<AdSyncState[] | null> {
  const { data, error } = await getSupabaseAdminClient().from("crm_growth_sync").select("network, state, checked_at, ok_at").order("network");
  if (error) {
    const err = dbError(error);
    if (isNotInstalled(err)) return null;
    throw err;
  }
  const rows = (data ?? []) as { network: AdSyncState["network"]; state: AdSyncState["state"]; checked_at: string; ok_at: string | null }[];
  return rows.map((r) => ({ network: r.network, state: r.state, checkedAt: r.checked_at, okAt: r.ok_at }));
}

/** Öneri, reklam tablosu ve karar günlüğü. `crm_growth_*` yoksa 503 CONFIG_MISSING. */
export async function getGrowthBoard(): Promise<GrowthBoard> {
  const today = todayIso();
  const [{ arms, days, people, model }, decisions, syncStates] = await Promise.all([runModel(today), listDecisions(), listSyncStates()]);
  return {
    today,
    windowDays: GROWTH_WINDOW_DAYS,
    totalCapKurus: GROWTH_TOTAL_CAP_KURUS,
    activeBudgetKurus: arms.filter((a) => a.active).reduce((sum, a) => sum + a.dailyBudgetKurus, 0),
    phase: model.phase,
    advice: growthAdvice(model, arms),
    ads: buildAdRows({ arms, days, people, model }),
    decisions,
    sync: syncStates && summarizeAdSync(syncStates, Date.now()),
  };
}

/** Bir reklamın girilmiş günleri (en yeni üstte), gün girişi penceresi için. */
export async function listGrowthArmDays(armId: string): Promise<GrowthDayRecord[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_growth_arm_days")
    .select("arm_id, day, spend_kurus, impressions, clicks")
    .eq("arm_id", armId)
    .order("day", { ascending: false })
    .limit(GROWTH_WINDOW_DAYS);
  if (error) throw dbError(error);
  return ((data ?? []) as DayRow[]).map(toDay);
}

// --- Yazma ---------------------------------------------------------------------------------------------------------------

const armDetails = (arm: GrowthArmRecord) => ({
  tag: arm.tag,
  channel: arm.channel,
  audience: arm.audience,
  active: arm.active,
  dailyBudgetKurus: arm.dailyBudgetKurus,
});

export async function createGrowthArm(input: GrowthArmInput, staff: StaffContext): Promise<{ id: string }> {
  const { data, error } = await getSupabaseAdminClient().from("crm_growth_arms").insert(armFields(input)).select(ARM_COLUMNS).single();
  if (error) throw dbError(error);
  const arm = toArm(data as ArmRow);
  await recordAudit(staff, { action: "GROWTH_ARM_CREATED", entityType: "growth_arm", entityId: arm.id, entityLabel: arm.name, details: armDetails(arm) });
  return { id: arm.id };
}

/** Reklamın tamamı yazılır; "kapat" = `active: false`. Silme yoktur (harcama geçmişi kalır). */
export async function updateGrowthArm(id: string, input: GrowthArmInput, staff: StaffContext): Promise<{ id: string }> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_growth_arms")
    .update(armFields(input))
    .eq("id", id)
    .select(ARM_COLUMNS)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");
  const arm = toArm(data as ArmRow);
  await recordAudit(staff, { action: "GROWTH_ARM_UPDATED", entityType: "growth_arm", entityId: arm.id, entityLabel: arm.name, details: armDetails(arm) });
  return { id };
}

/** Günlük sayılar; var olan günün üzerine yazılır. Tek istekte hepsi ya da hiçbiri. */
export async function saveGrowthDays(input: GrowthDaysInput, staff: StaffContext): Promise<{ saved: number }> {
  const { error } = await getSupabaseAdminClient()
    .from("crm_growth_arm_days")
    .upsert(
      input.rows.map((r) => ({
        arm_id: input.armId,
        day: r.day,
        spend_kurus: r.spendKurus,
        impressions: r.impressions,
        clicks: r.clicks,
        updated_by: staff.userId,
      })),
      { onConflict: "arm_id,day" }
    );
  if (error) throw dbError(error);
  const sorted = input.rows.map((r) => r.day).sort();
  await recordAudit(staff, {
    action: "GROWTH_DAYS_SAVED",
    entityType: "growth_arm",
    entityId: input.armId,
    details: {
      days: sorted.length,
      from: sorted[0],
      to: sorted[sorted.length - 1],
      spendKurus: input.rows.reduce((sum, r) => sum + r.spendKurus, 0),
    },
  });
  return { saved: sorted.length };
}

/** Modelin o anki görüşü (karar satırına yazılır). İstemciden alınmaz; sunucu yeniden hesaplar. */
async function decisionSnapshot(armId: string | null) {
  const today = todayIso();
  const { arms, model } = await runModel(today);
  const arm = arms.find((a) => a.id === armId);
  return {
    day: today,
    phase: model.phase,
    signupsSeen: model.signupsSeen,
    signupsNeeded: model.signupsNeeded,
    dailyBudgetKurus: arm?.dailyBudgetKurus ?? null,
    arm: model.arms.find((a) => a.id === armId) ?? null,
  };
}

export async function createGrowthDecision(input: GrowthDecisionInput, staff: StaffContext): Promise<{ id: string }> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_growth_decisions")
    .insert({
      arm_id: input.armId,
      title: input.title,
      expectation: input.expectation,
      model_snapshot: input.fromModel ? await decisionSnapshot(input.armId) : null,
      created_by: staff.userId,
    })
    .select("id")
    .single();
  if (error) throw dbError(error);
  const { id } = data as { id: string };
  await recordAudit(staff, {
    action: "GROWTH_DECISION_CREATED",
    entityType: "growth_decision",
    entityId: id,
    details: { armId: input.armId, fromModel: input.fromModel },
  });
  return { id };
}

/** Uygulandı / vazgeçildi + sonuç. Kapanmış kararda sonuç sonradan yazılabilir; ilk kapanış anı korunur. */
export async function closeGrowthDecision(id: string, input: GrowthDecisionCloseInput, staff: StaffContext): Promise<{ id: string }> {
  const table = () => getSupabaseAdminClient().from("crm_growth_decisions");
  const current = await table().select("closed_at").eq("id", id).maybeSingle();
  if (current.error) throw dbError(current.error);
  if (!current.data) throw new HttpError(404, "NOT_FOUND");
  const closedAt = (current.data as { closed_at: string | null }).closed_at ?? new Date().toISOString();
  const { error } = await table().update({ status: input.status, outcome: input.outcome, closed_at: closedAt }).eq("id", id);
  if (error) throw dbError(error);
  await recordAudit(staff, {
    action: "GROWTH_DECISION_CLOSED",
    entityType: "growth_decision",
    entityId: id,
    details: { status: input.status, hasOutcome: input.outcome !== null },
  });
  return { id };
}

// --- Günlük fotoğraf -----------------------------------------------------------------------------------------------------

/**
 * Modelin günlük çıktısını saklar (İstanbul günü başına bir satır; ikinci çağrı hiçbir şey yazmaz). Rapor dağıtıcısının
 * yanıtından ve reklam sayılarının okunmasından SONRA çalışır (app/api/cron/reports) ve asla hata fırlatmaz: rapor gönderimini geciktiremez, bozamaz.
 */
export async function saveGrowthSnapshotQuietly(): Promise<void> {
  try {
    const day = todayIso();
    const table = () => getSupabaseAdminClient().from("crm_growth_snapshots");
    const existing = await table().select("day").eq("day", day).maybeSingle();
    if (existing.error) throw dbError(existing.error);
    if (existing.data) return;
    const { arms, model } = await runModel(day);
    if (arms.length === 0) return;
    const { data, error } = await table()
      .upsert({ day, payload: buildGrowthSnapshot(arms, model) }, { onConflict: "day", ignoreDuplicates: true })
      .select("day");
    if (error) throw dbError(error);
    if (!data?.length) return;
    await recordSystemAudit({
      action: "GROWTH_SNAPSHOT_SAVED",
      entityType: "growth_snapshot",
      entityId: day,
      details: { phase: model.phase, arms: arms.length, signupsSeen: model.signupsSeen },
    });
  } catch (err) {
    // Tablolar henüz kurulmadıysa beklenen durum; her turda günlüğe yazılmaz.
    if (!isNotInstalled(err)) console.error("[growth] günlük fotoğraf yazılamadı", err instanceof HttpError ? err.reason : "hata");
  }
}
