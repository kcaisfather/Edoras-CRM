"use client";

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { usePermissions } from "@/features/auth";
import type { StoreSubscriptionQuery } from "@/lib/domain/individual/store-subscriptions";
import { parsePeriodParam, periodToRange } from "@/lib/utils/date";
import { individualApi } from "./api";

export const individualKeys = {
  all: ["individual"] as const,
  campaignCodes: () => [...individualKeys.all, "campaign-codes"] as const,
  channelReport: (from: string, to: string) => [...individualKeys.all, "channel-report", from, to] as const,
  webPayments: (month: string) => [...individualKeys.all, "web-payments", month] as const,
  storeSubscriptions: (q: StoreSubscriptionQuery) =>
    [...individualKeys.all, "store-subscriptions", q.group, q.platform, q.includeSandbox, q.page] as const,
};

/** Bireysel ekranları yalnız ADMIN: yetkisiz kullanıcı için istek atılmaz (uçlar da CRM_AGENT'a 403 döner). */
function useAdminEnabled() {
  const { isAdmin } = usePermissions();
  return isAdmin;
}

export function useCampaignCodes() {
  const enabled = useAdminEnabled();
  return useQuery({ queryKey: individualKeys.campaignCodes(), queryFn: ({ signal }) => individualApi.campaignCodes(signal), enabled, staleTime: 30 * 1000 });
}

/** Tarayıcının yerel takvim günü (YYYY-MM-DD) — dönem seçicisi (periodToRange) yerel gün sınırlarıyla çalışır. */
function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Dönem seçicisinden (?period=&startDate=&endDate=) gün aralığı. Varsayılan: son 30 gün ("month"); "Tümü" yok. */
export function useChannelReportRange(): { from: string; to: string } {
  const searchParams = useSearchParams();
  const period = parsePeriodParam(searchParams.get("period"), "month");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  return useMemo(() => {
    const r = periodToRange(period === "all" ? "month" : period, startDate, endDate) ?? periodToRange("month", null, null);
    // periodToRange("month") her zaman bir aralık döner.
    return { from: localDay((r as { from: number }).from), to: localDay((r as { to: number }).to) };
  }, [period, startDate, endDate]);
}

export function useChannelReport() {
  const enabled = useAdminEnabled();
  const { from, to } = useChannelReportRange();
  return useQuery({
    queryKey: individualKeys.channelReport(from, to),
    queryFn: ({ signal }) => individualApi.channelReport(from, to, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** AI Koç web ödemeleri: seçili ayın bütün satırları (durum süzgeci istemcide). */
export function useWebPayments(month: string) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.webPayments(month),
    queryFn: ({ signal }) => individualApi.webPayments(month, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
}

/** AI Koç mağaza abonelikleri: süzgeç + sayfa sunucuda (MC2); sayfa değişirken eski sayfa ekranda kalır. */
export function useStoreSubscriptions(query: StoreSubscriptionQuery) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.storeSubscriptions(query),
    queryFn: ({ signal }) => individualApi.storeSubscriptions(query, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
}
