"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { institutionStatus } from "@/lib/domain/institutions/status";
import { todayIso } from "@/lib/domain/institutions/rules";
import { institutionsApi } from "./api";

export const institutionKeys = {
  all: ["institutions"] as const,
  list: () => [...institutionKeys.all, "list"] as const,
  detail: (id: string) => [...institutionKeys.all, "detail", id] as const,
  licensePricing: () => [...institutionKeys.all, "license-pricing"] as const,
  panelModules: (id: string) => [...institutionKeys.all, "panel-modules", id] as const,
  schoolAiCoachSeats: (id: string) => [...institutionKeys.all, "ai-coach-seats", id] as const,
  messaging: (id: string) => [...institutionKeys.all, "messaging", id] as const,
  privateLessonCounting: (id: string) => [...institutionKeys.all, "private-lesson-counting", id] as const,
};

export function useInstitutions() {
  return useQuery({
    queryKey: institutionKeys.list(),
    queryFn: ({ signal }) => institutionsApi.list(signal),
  });
}

export function useInstitution(id: string) {
  return useQuery({
    queryKey: institutionKeys.detail(id),
    queryFn: ({ signal }) => institutionsApi.get(id, signal),
    enabled: !!id,
  });
}

/** Kurumun Edoras panel modülleri (ör. Muhasebe) — kurum ayrıntısı kartı. */
export function useInstitutionPanelModules(id: string, enabled = true) {
  return useQuery({
    queryKey: institutionKeys.panelModules(id),
    queryFn: ({ signal }) => institutionsApi.panelModules(id, signal),
    enabled: !!id && enabled,
  });
}

/** "Kurum öder" AI Koç koltukları (Edoras 465) — modül kartında, anahtar satırının altında. */
export function useSchoolAiCoachSeats(id: string, enabled = true) {
  return useQuery({
    queryKey: institutionKeys.schoolAiCoachSeats(id),
    queryFn: ({ signal }) => institutionsApi.schoolAiCoachSeats(id, signal),
    enabled: !!id && enabled,
  });
}

/** Kurumun mesajlaşma anahtarları + öğretmen yetkileri — yalnız Mesajlaşma modülü açıkken istenir. */
export function useInstitutionMessaging(id: string, enabled = true) {
  return useQuery({
    queryKey: institutionKeys.messaging(id),
    queryFn: ({ signal }) => institutionsApi.messaging(id, signal),
    enabled: !!id && enabled,
  });
}

/** Kurumun birebir sayım modu (hours | records) — "Modüller ve yetkiler" sekmesi. */
export function useInstitutionPrivateLessonCounting(id: string, enabled = true) {
  return useQuery({
    queryKey: institutionKeys.privateLessonCounting(id),
    queryFn: ({ signal }) => institutionsApi.privateLessonCounting(id, signal),
    enabled: !!id && enabled,
  });
}

/** Lisans liste fiyatı (Ayarlar). Yalnız ADMIN çağırır; satış formları indirim önizlemesi için kullanır. */
export function useLicensePricing(enabled = true) {
  return useQuery({
    queryKey: institutionKeys.licensePricing(),
    queryFn: ({ signal }) => institutionsApi.licensePricing(signal),
    enabled,
    staleTime: 60_000,
  });
}

/** Aksiyon bekleyen kurum sayısı (menü rozeti): süresi dolmuş demo + bitmiş lisans. */
export function useInstitutionAlerts(): number {
  const { data } = useInstitutions();
  return useMemo(() => {
    const today = todayIso();
    return (data ?? []).filter((item) => {
      const { state } = institutionStatus(item, today);
      return state === "DEMO_BITTI" || state === "LISANS_BITTI";
    }).length;
  }, [data]);
}
