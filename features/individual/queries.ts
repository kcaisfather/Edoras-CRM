"use client";

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { usePermissions } from "@/features/auth";
import { ApiError } from "@/lib/api/client";
import type { StoreSubscriptionQuery } from "@/lib/domain/individual/store-subscriptions";
import { parsePeriodParam, periodToRange } from "@/lib/utils/date";
import { individualApi } from "./api";

export const individualKeys = {
  all: ["individual"] as const,
  campaignCodes: () => [...individualKeys.all, "campaign-codes"] as const,
  channelReport: (from: string, to: string) => [...individualKeys.all, "channel-report", from, to] as const,
  dailyReport: (from: string, to: string) => [...individualKeys.all, "daily-report", from, to] as const,
  dailySignups: (day: string) => [...individualKeys.all, "daily-signups", day] as const,
  growthReport: (from: string, to: string) => [...individualKeys.all, "growth", "report", from, to] as const,
  growthBoard: () => [...individualKeys.all, "growth", "board"] as const,
  growthDays: (armId: string) => [...individualKeys.all, "growth", "days", armId] as const,
  storeDownloads: (from: string, to: string) => [...individualKeys.all, "store-downloads", from, to] as const,
  webPayments: (month: string) => [...individualKeys.all, "web-payments", month] as const,
  storeSubscriptions: (q: StoreSubscriptionQuery) =>
    [...individualKeys.all, "store-subscriptions", q.group, q.platform, q.includeSandbox, q.page] as const,
  users: () => [...individualKeys.all, "users"] as const,
  schoolReports: () => [...individualKeys.all, "school-reports"] as const,
  aiCost: (month: string) => [...individualKeys.all, "ai-cost", month] as const,
  schoolAiCoach: (month: string) => [...individualKeys.all, "school-ai-coach", month] as const,
  userLookup: (target: UserLookupTarget) => [...individualKeys.users(), target.kind, target.value] as const,
};

/** Kullanıcı ara: kutudaki yazı (`query`) ya da seçim listesinden hesap (`user`). */
export type UserLookupTarget = { kind: "query"; value: string } | { kind: "user"; value: string };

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

/** Günlük rapor; dönem seçici kanal raporuyla aynı (varsayılan son 30 gün). */
export function useDailyReport() {
  const enabled = useAdminEnabled();
  const { from, to } = useChannelReportRange();
  return useQuery({
    queryKey: individualKeys.dailyReport(from, to),
    queryFn: ({ signal }) => individualApi.dailyReport(from, to, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** Büyüme hunisi; dönem seçici günlük raporla aynı (varsayılan son 30 gün). */
export function useGrowthReport() {
  const enabled = useAdminEnabled();
  const { from, to } = useChannelReportRange();
  return useQuery({
    queryKey: individualKeys.growthReport(from, to),
    queryFn: ({ signal }) => individualApi.growthReport(from, to, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** Öneri + reklamlar + kararlar. Tablolar kurulmadıysa 503; tekrar denemek anlamsız. */
export function useGrowthBoard() {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.growthBoard(),
    queryFn: ({ signal }) => individualApi.growthBoard(signal),
    enabled,
    staleTime: 60 * 1000,
    retry: false,
  });
}

/** Bir reklamın girilmiş günleri (gün girişi penceresi). */
export function useGrowthDays(armId: string) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.growthDays(armId),
    queryFn: ({ signal }) => individualApi.growthDays(armId, signal),
    enabled: enabled && armId !== "",
    staleTime: 60 * 1000,
  });
}

/** İndirme sayıları ayrı istek: mağaza yavaş ya da kapalıyken raporun kalanı beklemez. */
export function useStoreDownloads() {
  const enabled = useAdminEnabled();
  const { from, to } = useChannelReportRange();
  return useQuery({
    queryKey: individualKeys.storeDownloads(from, to),
    queryFn: ({ signal }) => individualApi.storeDownloads(from, to, signal),
    enabled,
    retry: false,
    staleTime: 30 * 60 * 1000,
  });
}

export function useDailySignups(day: string) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.dailySignups(day),
    queryFn: ({ signal }) => individualApi.dailySignups(day, signal),
    enabled,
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

/** 4xx (bozuk girdi, kapsam / yetki) tekrar denenmez; ağ / 5xx bir kez. */
function retryServerErrors(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

/**
 * Kullanıcı ara (G9): hedef yokken istek atılmaz. Sonuç kişisel veri taşır → önbellekte kısa kalır ve sayfadan çıkınca
 * atılır (gcTime 0). Arama URL'ye yazılmaz (telefon / e-posta tarayıcı geçmişine düşmesin).
 */
export function useUserLookup(target: UserLookupTarget | null) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: target ? individualKeys.userLookup(target) : [...individualKeys.users(), "idle"],
    queryFn: ({ signal }) => {
      const t = target as UserLookupTarget;
      return t.kind === "query" ? individualApi.findUser(t.value, signal) : individualApi.userCard(t.value, signal);
    },
    enabled: enabled && target !== null,
    staleTime: 0,
    gcTime: 0,
    retry: retryServerErrors,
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

/** Okul raporları (görev 127): sıralar yayınlanmadıysa 409 — tekrar denemek anlamsız, retry yok. */
/** Yapay zekâ maliyeti (görev 96): seçili ayın raporu. */
export function useAiCost(month: string) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.aiCost(month),
    queryFn: ({ signal }) => individualApi.aiCost(month, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    retry: false,
  });
}

/** "Kurum öder" AI Koç (görev 92): seçili ayın kurum başı sayımı. 448 yoksa 503 — tekrar denemek anlamsız. */
export function useSchoolAiCoach(month: string) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.schoolAiCoach(month),
    queryFn: ({ signal }) => individualApi.schoolAiCoach(month, signal),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    retry: false,
  });
}

export function useSchoolReports() {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: individualKeys.schoolReports(),
    queryFn: ({ signal }) => individualApi.schoolReports(signal),
    enabled,
    staleTime: 60 * 1000,
    retry: false,
  });
}
