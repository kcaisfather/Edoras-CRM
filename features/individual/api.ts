import { ApiError, apiRequest } from "@/lib/api/client";
import { isApiErrorCode } from "@/lib/api/error-codes";
import type { StoreResyncResult } from "@/lib/domain/individual/panel-actions";
import type { GiftGrantResult, GiftRevokeResult } from "@/lib/domain/individual/gifts";
import type {
  CampaignCodeCreateInput,
  IndividualGiftGrantInput,
  IndividualGiftRevokeInput,
  IndividualUserDeleteInput,
} from "@/lib/domain/individual/schemas";
import type { StoreSubscriptionQuery } from "@/lib/domain/individual/store-subscriptions";
import type { CampaignCode, ChannelReport, StoreSubscriptionList, WebPaymentList } from "@/lib/domain/individual/types";
import type { DailyReport, DailySignup } from "@/lib/domain/individual/daily-report";
import type { GrowthArmRecord, GrowthBoard, GrowthDayRecord, GrowthReport } from "@/lib/domain/individual/growth";
import type {
  GrowthArmInput,
  GrowthDaysInput,
  GrowthDecisionCloseInput,
  GrowthDecisionInput,
} from "@/lib/domain/individual/growth-schemas";
import type { StoreDownloads } from "@/lib/domain/individual/store-downloads";
import type { AiCostReport } from "@/lib/domain/individual/ai-cost";
import type { SchoolAiCoachReport } from "@/lib/domain/individual/school-ai-coach";
import type { SchoolMergeInput, SchoolReportList } from "@/lib/domain/individual/school-reports";
import type { UserLookupResult } from "@/lib/domain/individual/user-lookup";
import type { RefundInput, RefundResult, WebPaymentFilter } from "@/lib/domain/individual/web-payments";

/**
 * Bireysel (B2C) uçları — hepsi yalnız ADMIN. Veri Edoras'ta (panel migration 418 / 420 / 421).
 *   GET  /api/individual/campaign-codes          → CampaignCode[] (en yeni üstte, kod başına kayıt sayısı)
 *   POST /api/individual/campaign-codes          → CampaignCode (409 CAMPAIGN_CODE_TAKEN)
 *   PATCH /api/individual/campaign-codes/{id}    → CampaignCode ({ disabled } = Kapat / Yeniden aç)
 *   GET  /api/individual/channel-report?from&to  → ChannelReport
 *   GET  /api/individual/daily-report?from&to    → DailyReport (gün gün sayılar)
 *   GET  /api/individual/daily-report/{day}      → DailySignup[] (o gün kayıt olanlar)
 *   GET  /api/individual/growth?from&to          → GrowthReport (huni, kaynak, hafta)
 *   GET  /api/individual/growth/board            → GrowthBoard (öneri, reklamlar, kararlar; 503 = tablolar kurulmadı)
 *   POST /api/individual/growth/arms · PATCH …/arms/{id} → GrowthArmRecord (409 GROWTH_TAG_TAKEN; silme yok)
 *   GET  /api/individual/growth/days?armId · PUT …/days  → GrowthDayRecord[] · { saved }
 *   POST /api/individual/growth/decisions · PATCH …/decisions/{id} → { id }
 *   GET  /api/individual/store-downloads?from&to → StoreDownloads (App Store + Google Play)
 *   GET  /api/individual/web-payments?month      → WebPaymentList (AI Koç web ödemeleri, en yeni üstte)
 *   GET  /api/individual/web-payments/export?month&state → CSV (muhasebe dosyası)
 *   POST /api/individual/web-payments/{orderId}/refund   → RefundResult (RefundInput; tam ya da kısmi iade işareti)
 *   GET  /api/individual/store-subscriptions?group&platform&sandbox&page → StoreSubscriptionList (salt okunur)
 *   POST /api/individual/users { q }                → UserLookupResult (Kullanıcı ara; arama değeri gövdede — L11)
 *   GET  /api/individual/users?userId               → UserLookupResult (kart / seçim / bulunamadı)
 *   POST /api/individual/users/{userId}/subscriptions/{subscriptionId}/resync → StoreResyncResult ("Mağazadan yeniden çek")
 *   POST /api/individual/users/{userId}/delete      → { deleted: true } ("Hesabı sil"; 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION)
 *   POST /api/individual/users/{userId}/gift { days, note } → GiftGrantResult ("Hediye ver", 440)
 *   POST /api/individual/users/{userId}/subscriptions/{subscriptionId}/revoke-gift { note } → GiftRevokeResult ("Geri al")
 *   GET  /api/individual/school-reports             → SchoolReportList (Türkiye geneli deneme okul raporları, görev 127)
 *   POST /api/individual/school-reports/merge       → { done: true } (okul adı birleştir / geri al)
 *   POST /api/individual/school-reports/pdf         → PDF (Blob)
 *   GET  /api/individual/ai-cost?month=YYYY-MM      → AiCostReport (kişi başı yapay zekâ maliyeti, görev 96)
 *   GET  /api/individual/school-ai-coach?month=YYYY-MM → SchoolAiCoachReport ("Kurum öder" AI Koç, görev 92, 448)
 */
export const individualApi = {
  campaignCodes: (signal?: AbortSignal) => apiRequest<CampaignCode[]>("/api/individual/campaign-codes", { signal }),
  createCampaignCode: (input: CampaignCodeCreateInput) =>
    apiRequest<CampaignCode>("/api/individual/campaign-codes", { method: "POST", body: input }),
  setCampaignCodeDisabled: (id: string, disabled: boolean) =>
    apiRequest<CampaignCode>(`/api/individual/campaign-codes/${encodeURIComponent(id)}`, { method: "PATCH", body: { disabled } }),
  channelReport: (from: string, to: string, signal?: AbortSignal) =>
    apiRequest<ChannelReport>(`/api/individual/channel-report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      signal,
    }),
  dailyReport: (from: string, to: string, signal?: AbortSignal) =>
    apiRequest<DailyReport>(`/api/individual/daily-report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal }),
  dailySignups: (day: string, signal?: AbortSignal) =>
    apiRequest<DailySignup[]>(`/api/individual/daily-report/${encodeURIComponent(day)}`, { signal }),
  growthReport: (from: string, to: string, signal?: AbortSignal) =>
    apiRequest<GrowthReport>(`/api/individual/growth?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal }),
  growthBoard: (signal?: AbortSignal) => apiRequest<GrowthBoard>("/api/individual/growth/board", { signal }),
  growthDays: (armId: string, signal?: AbortSignal) =>
    apiRequest<GrowthDayRecord[]>(`/api/individual/growth/days?armId=${encodeURIComponent(armId)}`, { signal }),
  saveGrowthArm: (id: string | null, input: GrowthArmInput) =>
    id === null
      ? apiRequest<GrowthArmRecord>("/api/individual/growth/arms", { method: "POST", body: input })
      : apiRequest<GrowthArmRecord>(`/api/individual/growth/arms/${encodeURIComponent(id)}`, { method: "PATCH", body: input }),
  saveGrowthDays: (input: GrowthDaysInput) =>
    apiRequest<{ saved: number }>("/api/individual/growth/days", { method: "PUT", body: input }),
  createGrowthDecision: (input: GrowthDecisionInput) =>
    apiRequest<{ id: string }>("/api/individual/growth/decisions", { method: "POST", body: input }),
  closeGrowthDecision: (id: string, input: GrowthDecisionCloseInput) =>
    apiRequest<{ id: string }>(`/api/individual/growth/decisions/${encodeURIComponent(id)}`, { method: "PATCH", body: input }),
  storeDownloads: (from: string, to: string, signal?: AbortSignal) =>
    apiRequest<StoreDownloads>(`/api/individual/store-downloads?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal }),
  webPayments: (month: string, signal?: AbortSignal) =>
    apiRequest<WebPaymentList>(`/api/individual/web-payments?month=${encodeURIComponent(month)}`, { signal }),
  storeSubscriptions: (q: StoreSubscriptionQuery, signal?: AbortSignal) => {
    const params = new URLSearchParams({
      group: q.group,
      platform: q.platform,
      sandbox: q.includeSandbox ? "1" : "0",
      page: String(q.page),
    });
    return apiRequest<StoreSubscriptionList>(`/api/individual/store-subscriptions?${params.toString()}`, { signal });
  },
  /** Kullanıcı ara: telefon ya da e-posta (TAM eşleşme). Değer gövdede — adres satırına / günlüğe düşmesin (L11). */
  findUser: (q: string, signal?: AbortSignal) =>
    apiRequest<UserLookupResult>("/api/individual/users", { method: "POST", body: { q }, signal }),
  /** Kullanıcı kartı kimlikle (seçim listesi). */
  userCard: (userId: string, signal?: AbortSignal) =>
    apiRequest<UserLookupResult>(`/api/individual/users?userId=${encodeURIComponent(userId)}`, { signal }),
  resyncStoreSubscription: (userId: string, subscriptionId: string) =>
    apiRequest<StoreResyncResult>(
      `/api/individual/users/${encodeURIComponent(userId)}/subscriptions/${encodeURIComponent(subscriptionId)}/resync`,
      { method: "POST" }
    ),
  deleteUser: (userId: string, input: IndividualUserDeleteInput) =>
    apiRequest<{ deleted: true }>(`/api/individual/users/${encodeURIComponent(userId)}/delete`, { method: "POST", body: input }),
  grantGift: (userId: string, input: IndividualGiftGrantInput) =>
    apiRequest<GiftGrantResult>(`/api/individual/users/${encodeURIComponent(userId)}/gift`, { method: "POST", body: input }),
  revokeGift: (userId: string, subscriptionId: string, input: IndividualGiftRevokeInput) =>
    apiRequest<GiftRevokeResult>(
      `/api/individual/users/${encodeURIComponent(userId)}/subscriptions/${encodeURIComponent(subscriptionId)}/revoke-gift`,
      { method: "POST", body: input }
    ),
  markWebPaymentRefunded: (orderId: string, input: RefundInput) =>
    apiRequest<RefundResult>(`/api/individual/web-payments/${encodeURIComponent(orderId)}/refund`, { method: "POST", body: input }),
  /** Muhasebe dosyası (Blob, Excel TR CSV). Hata gövdesi { error: { code } } ise ApiError olarak atılır. */
  exportWebPayments: async (month: string, state: WebPaymentFilter): Promise<Blob> => {
    const res = await fetch(
      `/api/individual/web-payments/export?month=${encodeURIComponent(month)}&state=${encodeURIComponent(state)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => null);
      const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
      throw new ApiError("Export failed", res.status, isApiErrorCode(code) ? code : null);
    }
    return res.blob();
  },
  aiCost: (month: string, signal?: AbortSignal) =>
    apiRequest<AiCostReport>(`/api/individual/ai-cost?month=${encodeURIComponent(month)}`, { signal }),
  schoolAiCoach: (month: string, signal?: AbortSignal) =>
    apiRequest<SchoolAiCoachReport>(`/api/individual/school-ai-coach?month=${encodeURIComponent(month)}`, { signal }),
  schoolReports: (signal?: AbortSignal) => apiRequest<SchoolReportList>("/api/individual/school-reports", { signal }),
  mergeSchools: (input: SchoolMergeInput) =>
    apiRequest<{ done: true }>("/api/individual/school-reports/merge", { method: "POST", body: input }),
  /** Okul raporu PDF'i (Blob). Hata gövdesi { error: { code, fields } } ise ApiError (panel metni `fields.message`). */
  schoolReportPdf: async (groupKey: string, examId: string): Promise<Blob> => {
    const res = await fetch("/api/individual/school-reports/pdf", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupKey, examId }),
    });
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => null);
      const error = (body as { error?: { code?: unknown; fields?: Record<string, string> } } | null)?.error;
      throw new ApiError("School report failed", res.status, isApiErrorCode(error?.code) ? error.code : null, error?.fields);
    }
    return res.blob();
  },
};
