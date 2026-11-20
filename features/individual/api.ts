import { ApiError, apiRequest } from "@/lib/api/client";
import { isApiErrorCode } from "@/lib/api/error-codes";
import type { CampaignCodeCreateInput } from "@/lib/domain/individual/schemas";
import type { StoreSubscriptionQuery } from "@/lib/domain/individual/store-subscriptions";
import type { CampaignCode, ChannelReport, StoreSubscriptionList, WebPaymentList } from "@/lib/domain/individual/types";
import type { RefundResult, WebPaymentFilter } from "@/lib/domain/individual/web-payments";

/**
 * Bireysel (B2C) uçları — hepsi yalnız ADMIN. Veri Edoras'ta (panel migration 418 / 420 / 421).
 *   GET  /api/individual/campaign-codes          → CampaignCode[] (en yeni üstte, kod başına kayıt sayısı)
 *   POST /api/individual/campaign-codes          → CampaignCode (409 CAMPAIGN_CODE_TAKEN)
 *   PATCH /api/individual/campaign-codes/{id}    → CampaignCode ({ disabled } = Kapat / Yeniden aç)
 *   GET  /api/individual/channel-report?from&to  → ChannelReport
 *   GET  /api/individual/web-payments?month      → WebPaymentList (AI Koç web ödemeleri, en yeni üstte)
 *   GET  /api/individual/web-payments/export?month&state → CSV (muhasebe dosyası)
 *   POST /api/individual/web-payments/{orderId}/refund   → RefundResult ("İade edildi" işareti)
 *   GET  /api/individual/store-subscriptions?group&platform&sandbox&page → StoreSubscriptionList (salt okunur)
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
  markWebPaymentRefunded: (orderId: string) =>
    apiRequest<RefundResult>(`/api/individual/web-payments/${encodeURIComponent(orderId)}/refund`, { method: "POST" }),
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
};
