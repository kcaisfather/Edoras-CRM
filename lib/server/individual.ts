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
import {
  buildSchoolAiCoachReport,
  schoolAiCoachInstitutionIds,
  schoolAiCoachMonthDate,
  type SchoolAiCoachReport,
} from "@/lib/domain/individual/school-ai-coach";
import {
  STORE_PAGE_SIZE,
  buildStoreSubscriptions,
  storeGroupCounts,
  storeOwnerIds,
  type StoreSubscriptionQuery,
} from "@/lib/domain/individual/store-subscriptions";
import type { CampaignCode, ChannelReport, StoreSubscriptionList, WebPaymentList } from "@/lib/domain/individual/types";
import {
  WEB_PAYMENT_EXCEL_HEADER,
  buildWebPayments,
  countWebPaymentStates,
  filterWebPayments,
  parseRefundResult,
  studentNameByUser,
  kurusToExcel,
  webPaymentExcelRow,
  webPaymentExportFilename,
  webPaymentMonthBounds,
  type RefundInput,
  type RefundResult,
  type WebPaymentFilter,
} from "@/lib/domain/individual/web-payments";
import type { CsvCell } from "@/lib/utils/csv";
import { recordAudit } from "./audit";
import {
  countEdorasStoreSubscriptionGroups,
  getEdorasCampaignCode,
  getEdorasCampaignCodesByIds,
  getEdorasInstitutionNames,
  getEdorasSchoolAiCoachModuleStates,
  getEdorasStudentNamesByUserIds,
  insertEdorasCampaignCode,
  listEdorasCampaignCodes,
  listEdorasCampaignReferralCodeIds,
  listEdorasPaidWebPaymentChains,
  listEdorasReferralsBetween,
  listEdorasSchoolAiCoachMonthRows,
  listEdorasSignupSourcesBetween,
  listEdorasStoreSubscriptionsPage,
  listEdorasWebPaymentsPaidBetween,
  refundEdorasWebPayment,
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

// --- AI Koç web ödemeleri (panel migration 420; OD4 muhasebe listesi, V5 iade işareti) ---

/**
 * Ayın (İstanbul, ödenme anı) ödenmiş + iade satırları, en yeni üstte. Sorgu sayısı sayfadaki satırdan bağımsız: ödemeler
 * (1) + öğrenci adları (200'erli) + aynı döneme bağlı ödemeler (200'erli). Durum süzgeci istemcide (sayılar birlikte gelir).
 */
export async function listWebPayments(month: string): Promise<WebPaymentList> {
  const { start, end } = webPaymentMonthBounds(month);
  const rows = await listEdorasWebPaymentsPaidBetween(start, end);
  const userIds = [...new Set(rows.map((r) => r.user_id).filter((id): id is string => id !== null))];
  const periodUserIds = [
    ...new Set(rows.filter((r) => r.status === "paid" && r.subscription_id && r.user_id).map((r) => r.user_id as string)),
  ];
  const [studentRows, chain] = await Promise.all([
    userIds.length > 0 ? getEdorasStudentNamesByUserIds(userIds) : Promise.resolve([]),
    periodUserIds.length > 0 ? listEdorasPaidWebPaymentChains(periodUserIds) : Promise.resolve([]),
  ]);
  const items = buildWebPayments(rows, studentNameByUser(studentRows), chain);
  return { month, items, counts: countWebPaymentStates(items) };
}

/** Muhasebe dosyası (Excel TR CSV): süzülmüş liste, bir ödeme bir satır. */
export async function buildWebPaymentExport(
  month: string,
  filter: WebPaymentFilter
): Promise<{ filename: string; header: string[]; rows: CsvCell[][] }> {
  const { items } = await listWebPayments(month);
  return {
    filename: webPaymentExportFilename(month, filter),
    header: [...WEB_PAYMENT_EXCEL_HEADER],
    rows: filterWebPayments(items, filter).map(webPaymentExcelRow),
  };
}

/**
 * "İade edildi olarak işaretle" (V5). İadenin kendisi PayTR panelinden ELLE yapılır; bu işaret panel fonksiyonuyla ödemeyi
 * `refunded` yapar ve bağlı AI Koç dönemini HEMEN kapatır. İşlem kaydı yalnız gerçekten işaretlendiyse yazılır; ödeyenin
 * ve öğrencinin kişisel verisi yazılmaz (yalnız sipariş numarası + erişim kapandı mı).
 */
export async function markWebPaymentRefunded(orderId: string, input: RefundInput, staff: StaffContext): Promise<RefundResult> {
  const actor = staff.email ?? staff.fullName ?? staff.userId;
  const result = parseRefundResult(await refundEdorasWebPayment(orderId, actor, input));
  if (!result) throw new HttpError(500, "INTERNAL", undefined, "refund:unexpected_result");
  if (result.outcome === "refunded" || result.outcome === "partially_refunded") {
    await recordAudit(staff, {
      action: "WEB_PAYMENT_REFUND_MARKED",
      entityType: "web_payment",
      entityId: orderId,
      entityLabel: orderId,
      details: { accessClosed: result.accessClosed, refundedTl: kurusToExcel(input.amountKurus) },
    });
  }
  return result;
}

// --- AI Koç mağaza abonelikleri (panel 403 + 421; MS8 "Mağaza" sekmesi, SALT OKUMA) ---

/**
 * Bir sayfa mağaza aboneliği + grup sayıları (MC2: süzgeç sunucuda). Sorgu sayısı satırdan bağımsız: bir sayfa, sonra
 * dört sayım + öğrenci adları (200'erli) paralel. 421 yoksa 503 CONFIG_MISSING (lib/server/edoras.ts).
 *
 * SIRA BİLEREK (M4 20.11): sayımlar `head: true` — PostgREST HEAD yanıtında hata gövdesi yok, supabase-js hatayı KODSUZ
 * verir → 421 yokken 42703 tanınmaz, ekran "henüz kurulmadı" yerine 500 olurdu. Önce gövdeli sayfa sorgusu: sütun yoksa
 * 42703 oradan gelir. Tur sayısı değişmez (adlar zaten sayfayı bekliyordu).
 */
export async function listStoreSubscriptions(query: StoreSubscriptionQuery): Promise<StoreSubscriptionList> {
  const rows = await listEdorasStoreSubscriptionsPage(query, STORE_PAGE_SIZE);
  const ownerIds = storeOwnerIds(rows);
  const [groupCounts, studentRows] = await Promise.all([
    countEdorasStoreSubscriptionGroups(query),
    ownerIds.length > 0 ? getEdorasStudentNamesByUserIds(ownerIds) : Promise.resolve([]),
  ]);
  return {
    query,
    items: buildStoreSubscriptions(rows, studentNameByUser(studentRows)),
    counts: storeGroupCounts(groupCounts),
    pageSize: STORE_PAGE_SIZE,
  };
}

// --- "Kurum öder" AI Koç (panel migration 448; B2C görev 92, DO3/DO5 — SALT OKUMA, fatura ELLE) ---

/**
 * Seçili İstanbul ayının kurum başı sayımı: o ay en az bir gün hakkı açık olan öğrenci ayın tamamı sayılır, faturalanan
 * en az 50, tutar × 200 TL. Sorgu sayısı satırdan bağımsız: defter (sayfa sayfa) + kurum adları ve modül durumu (200'erli,
 * paralel). Önce defter: 448 yoksa 503 CONFIG_MISSING oradan gelir.
 */
export async function getSchoolAiCoachReport(month: string): Promise<SchoolAiCoachReport> {
  const rows = await listEdorasSchoolAiCoachMonthRows(schoolAiCoachMonthDate(month));
  const ids = schoolAiCoachInstitutionIds(rows);
  if (ids.length === 0) return buildSchoolAiCoachReport(month, [], new Map(), [], false);
  const [names, modules] = await Promise.all([getEdorasInstitutionNames(ids), getEdorasSchoolAiCoachModuleStates(ids)]);
  return buildSchoolAiCoachReport(month, rows, names, modules.rows, modules.defaultEnabled);
}
