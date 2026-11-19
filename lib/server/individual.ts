import "server-only";

import { HttpError, type StaffContext } from "@/lib/api/server";
import { campaignCodeStatus, campaignExpiresAt, campaignLastValidDay, isCampaignOwnerType } from "@/lib/domain/individual/campaign-codes";
import {
  buildHeardFromBreakdown,
  buildReferralBreakdown,
  channelRangeBounds,
  countReferralsByCampaign,
  referralLookupIds,
  referralSourceTotals,
  type CampaignCodeRef,
  type DayRange,
} from "@/lib/domain/individual/channel-report";
import type { CampaignCodeCreateInput } from "@/lib/domain/individual/schemas";
import type { CampaignCode, ChannelReport } from "@/lib/domain/individual/types";
import { recordAudit } from "./audit";
import {
  getEdorasCampaignCode,
  getEdorasCampaignCodesByIds,
  getEdorasInstitutionNames,
  insertEdorasCampaignCode,
  listEdorasCampaignCodes,
  listEdorasCampaignReferralCodeIds,
  listEdorasReferralsBetween,
  listEdorasSignupSourcesBetween,
  setEdorasCampaignCodeDisabled,
  type EdorasCampaignCodeRow,
} from "./edoras";

/**
 * Bireysel (B2C) — Kampanya kodları + Kanal raporu (görev 93, 19.11 grill KA4/KA8/KA12). Veri Edoras'ta (panel migration
 * 418): kod `campaign_codes`'a yazılır, getiren `student_referrals`'tan okunur. Yalnız ADMIN (uçlar `requireStaff({ role:
 * "ADMIN" })`). Gelir payı hesaplanmaz; öğrenci adı / telefonu okunmaz.
 */

function toCampaignCode(row: EdorasCampaignCodeRow, signups: number, now: Date): CampaignCode {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    ownerName: row.owner_name,
    // 418 kısıtı yalnız bu beş değeri kabul eder; yine de bilinmeyen değer "Diğer" görünür.
    ownerType: isCampaignOwnerType(row.owner_type) ? row.owner_type : "other",
    expiresAt: row.expires_at,
    lastValidDay: campaignLastValidDay(row.expires_at),
    disabledAt: row.disabled_at,
    createdAt: row.created_at,
    status: campaignCodeStatus({ disabledAt: row.disabled_at, expiresAt: row.expires_at }, now),
    signups,
  };
}

/** Kod listesi (en yeni üstte) + kod başına kayıt sayısı (tüm zamanlar). */
export async function listCampaignCodes(): Promise<CampaignCode[]> {
  const rows = await listEdorasCampaignCodes();
  if (rows.length === 0) return [];
  const counts = countReferralsByCampaign(await listEdorasCampaignReferralCodeIds());
  const now = new Date();
  return rows.map((row) => toCampaignCode(row, counts[row.id] ?? 0, now));
}

export async function createCampaignCode(input: CampaignCodeCreateInput, staff: StaffContext): Promise<CampaignCode> {
  const row = await insertEdorasCampaignCode({
    code: input.code,
    name: input.name,
    owner_name: input.ownerName,
    owner_type: input.ownerType,
    expires_at: input.lastValidDay ? campaignExpiresAt(input.lastValidDay) : null,
    created_by: staff.email,
  });
  await recordAudit(staff, {
    action: "CAMPAIGN_CODE_CREATED",
    entityType: "campaign_code",
    entityId: row.id,
    entityLabel: row.code,
    // Sahibin adı yazılmaz (kişi olabilir); tür ve son gün yeter.
    details: { ownerType: input.ownerType, lastValidDay: input.lastValidDay },
  });
  return toCampaignCode(row, 0, new Date());
}

/**
 * Kapat / yeniden aç. Kod silinmez (getiren satırları ona `restrict` ile bağlı). Durum zaten istenen gibiyse yazmadan
 * mevcut hali döner (çift tıklama); kod yoksa 404.
 */
export async function setCampaignCodeDisabled(id: string, disabled: boolean, staff: StaffContext): Promise<CampaignCode> {
  const updated = await setEdorasCampaignCodeDisabled(id, disabled);
  const row = updated ?? (await getEdorasCampaignCode(id));
  if (!row) throw new HttpError(404, "NOT_FOUND");
  if (updated) {
    await recordAudit(staff, {
      action: disabled ? "CAMPAIGN_CODE_DISABLED" : "CAMPAIGN_CODE_ENABLED",
      entityType: "campaign_code",
      entityId: row.id,
      entityLabel: row.code,
    });
  }
  const counts = countReferralsByCampaign(await listEdorasCampaignReferralCodeIds());
  return toCampaignCode(row, counts[row.id] ?? 0, new Date());
}

/** Kanal raporu: getiren dağılımı + "Nereden duydun?" dağılımı (yalnız sayılar). */
export async function getChannelReport(range: DayRange): Promise<ChannelReport> {
  const { start, end } = channelRangeBounds(range);
  // Önce 418'in yeni tablosu: uygulanmadıysa anlaşılır 503 (CONFIG_MISSING) gelsin, eski tablodaki eksik sütunun 500'ü değil.
  const heardRows = await listEdorasSignupSourcesBetween(start, end);
  const referralRows = await listEdorasReferralsBetween(start, end);

  const { institutionIds, campaignIds } = referralLookupIds(referralRows);
  const [institutionNames, campaignRows] = await Promise.all([
    getEdorasInstitutionNames(institutionIds),
    getEdorasCampaignCodesByIds(campaignIds),
  ]);
  const campaigns = new Map<string, CampaignCodeRef>(campaignRows.map((c) => [c.id, c]));

  const referrals = buildReferralBreakdown(referralRows, institutionNames, campaigns);
  const heardFrom = buildHeardFromBreakdown(heardRows);
  return {
    range,
    referrals,
    sourceTotals: referralSourceTotals(referrals),
    referralTotal: referrals.reduce((sum, item) => sum + item.count, 0),
    heardFrom,
    heardFromTotal: heardFrom.reduce((sum, item) => sum + item.count, 0),
  };
}
