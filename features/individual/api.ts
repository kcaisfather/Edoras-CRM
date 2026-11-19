import { apiRequest } from "@/lib/api/client";
import type { CampaignCodeCreateInput } from "@/lib/domain/individual/schemas";
import type { CampaignCode, ChannelReport } from "@/lib/domain/individual/types";

/**
 * Bireysel (B2C) uçları — hepsi yalnız ADMIN. Veri Edoras'ta (panel migration 418).
 *   GET  /api/individual/campaign-codes          → CampaignCode[] (en yeni üstte, kod başına kayıt sayısı)
 *   POST /api/individual/campaign-codes          → CampaignCode (409 CAMPAIGN_CODE_TAKEN)
 *   PATCH /api/individual/campaign-codes/{id}    → CampaignCode ({ disabled } = Kapat / Yeniden aç)
 *   GET  /api/individual/channel-report?from&to  → ChannelReport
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
};
