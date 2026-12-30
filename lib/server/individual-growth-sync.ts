import "server-only";

import { dbError, HttpError } from "@/lib/api/server";
import {
  AD_NETWORKS,
  adSyncRange,
  planAdSync,
  type AdNetwork,
  type AdNetworkState,
  type AdStats,
  type AdSyncPlan,
} from "@/lib/domain/individual/growth-sync";
import { todayIso } from "@/lib/domain/institutions/rules";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { recordSystemAudit } from "./audit";
import { isNotInstalled, listGrowthArms, listGrowthDays } from "./individual-growth";
import { requestPanelAdStats } from "./individual-panel";

/**
 * Bireysel → Büyüme: reklam sayılarını reklam hesaplarından okur (panelin bireysel sunucusu üzerinden) ve CRM'e yazar.
 * Kurallar lib/domain/individual/growth-sync.ts. Reklam hesabına hiçbir şey yazmaz.
 */

/** Panel çağrısı başarısızsa iki ağ da okunamamış sayılır: hiçbir reklama dokunulmaz, durum ekranda görünür. */
async function readStats(range: { from: string; to: string }): Promise<AdStats> {
  try {
    return await requestPanelAdStats(range);
  } catch (err) {
    console.error("[growth] reklam sayıları okunamadı", err instanceof HttpError ? err.reason : "hata");
    const state: AdNetworkState = isNotInstalled(err) ? "not_configured" : "unavailable";
    return { meta: state, google: state, ads: [] };
  }
}

async function writePlan(plan: AdSyncPlan): Promise<void> {
  const db = getSupabaseAdminClient();
  if (plan.create.length > 0) {
    // Aynı anda çalışan ikinci tur aynı reklamı açmış olabilir: çakışan satır atlanır, kimliği aşağıda okunur.
    const { error } = await db.from("crm_growth_arms").upsert(
      plan.create.map((a) => ({
        external_id: a.externalId,
        name: a.name,
        channel: a.channel,
        audience: a.audience,
        active: a.active,
        daily_budget_kurus: a.dailyBudgetKurus,
        started_on: a.startedOn,
        link_tags: a.linkTags,
      })),
      { onConflict: "external_id", ignoreDuplicates: true }
    );
    if (error) throw dbError(error);
  }
  for (const { id, patch } of plan.update) {
    const { error } = await db
      .from("crm_growth_arms")
      .update({
        ...(patch.externalId === undefined ? {} : { external_id: patch.externalId }),
        ...(patch.active === undefined ? {} : { active: patch.active }),
        ...(patch.dailyBudgetKurus === undefined ? {} : { daily_budget_kurus: patch.dailyBudgetKurus }),
        ...(patch.linkTags === undefined ? {} : { link_tags: patch.linkTags }),
      })
      .eq("id", id);
    if (error) throw dbError(error);
  }
  if (plan.days.length === 0) return;
  const { arms } = await listGrowthArms();
  const armIds = new Map(arms.flatMap((a) => (a.externalId ? [[a.externalId, a.id] as const] : [])));
  const rows = plan.days.flatMap((d) => {
    const armId = armIds.get(d.externalId);
    return armId
      ? [{ arm_id: armId, day: d.day, spend_kurus: d.spendKurus, impressions: d.impressions, clicks: d.clicks, updated_by: null }]
      : [];
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("crm_growth_arm_days").upsert(rows.slice(i, i + 500), { onConflict: "arm_id,day" });
    if (error) throw dbError(error);
  }
}

/** Başarısız okumada `ok_at` yazılmaz: son başarılı okuma anı korunur. */
async function saveStates(stats: AdStats): Promise<void> {
  const at = new Date().toISOString();
  const table = () => getSupabaseAdminClient().from("crm_growth_sync");
  const row = (network: AdNetwork) => ({ network, state: stats[network], checked_at: at });
  const good = AD_NETWORKS.filter((n) => stats[n] === "ok").map((n) => ({ ...row(n), ok_at: at }));
  const bad = AD_NETWORKS.filter((n) => stats[n] !== "ok").map(row);
  for (const rows of [good, bad]) {
    if (rows.length === 0) continue;
    const { error } = await table().upsert(rows, { onConflict: "network" });
    if (error) throw dbError(error);
  }
}

/**
 * Rapor dağıtıcısının yanıtından SONRA, günlük fotoğraftan önce çalışır (app/api/cron/reports) ve asla hata fırlatmaz.
 * Migration uygulanmadıysa sessizce çıkar, panele gitmez. Durum satırı en son yazılır: kayıt yarıda kalırsa ekrandaki
 * "son okuma" ilerlemez, sonraki tur kaldığı yerden tamamlar.
 */
export async function syncGrowthAdsQuietly(): Promise<void> {
  try {
    const range = adSyncRange(todayIso());
    const { arms, autoReady } = await listGrowthArms();
    if (!autoReady) return;
    const [days, stats] = await Promise.all([listGrowthDays(range.from, range.to), readStats(range)]);
    const plan = planAdSync({ stats, arms, days, range });
    await writePlan(plan);
    if (plan.create.length > 0 || plan.update.length > 0) {
      const linked = plan.update.filter((u) => u.patch.externalId !== undefined).length;
      await recordSystemAudit({
        action: "GROWTH_ARMS_SYNCED",
        entityType: "growth_arm",
        details: { created: plan.create.length, linked, updated: plan.update.length - linked },
      });
    }
    await saveStates(stats);
  } catch (err) {
    if (!isNotInstalled(err)) console.error("[growth] reklam sayıları yazılamadı", err instanceof HttpError ? err.reason : "hata");
  }
}
